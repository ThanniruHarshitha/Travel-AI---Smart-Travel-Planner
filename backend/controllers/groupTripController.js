const crypto = require('crypto');
const mongoose = require('mongoose');
const GroupTrip = require('../models/GroupTrip');
const Trip = require('../models/Trip');
const { DIETARY_NEEDS } = require('../models/GroupTrip');
const { generateGroupProposals, mediateGroupPreferences } = require('../services/groupTripService');
const { generatePackingChecklist } = require('../services/packingService');
const { emitGroupUpdate } = require('../sockets/groupTripSocket');
const {
  validateLiveLocationPayload,
  applySosLocationUpdate,
  transitionSosAlert,
  isAlertExpired,
  redactExpiredCoordinatesIfNeeded
} = require('../services/sosLocationService');
const {
  VALID_REQUEST_TYPES,
  formDeterministicSubgroups,
  generateSubgroupItineraryContent,
  reconcileSubgroupBudgets
} = require('../services/subgroupService');
const {
  createGroupAdaptiveProposal,
  approveGroupAdaptiveProposal
} = require('../services/groupAdaptiveService');
const { createNotification } = require('../services/notificationService');

function generateInviteCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function isMemberOf(group, userId) {
  return group.members.some((m) => String(m.user) === String(userId));
}

function isOrganizerOf(group, userId) {
  return group.members.some((m) => String(m.user) === String(userId) && m.role === 'organizer');
}

const listGroupTrips = async (req, res) => {
  try {
    const groups = await GroupTrip.find({ 'members.user': req.user._id }).sort({ updatedAt: -1 });
    return res.status(200).json({ success: true, count: groups.length, data: groups });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load group trips', error: error.message });
  }
};

const createGroupTrip = async (req, res) => {
  try {
    const {
      name,
      source = null,
      destination,
      country = 'India',
      dateMode = 'undecided',
      startDate = null,
      endDate = null,
      travelMonth = null,
      duration = 3,
      budget = 'moderate',
      currency = 'INR',
      transportPreference = 'recommend',
      journeyType = 'round_trip',
      includeIntercityInBudget = false,
      memberLimit = 12
    } = req.body || {};

    if (!destination || typeof destination !== 'string' || !destination.trim()) {
      return res.status(400).json({ message: 'Destination is required.' });
    }
    const parsedDuration = parseInt(duration, 10);
    if (!Number.isFinite(parsedDuration) || parsedDuration < 1 || parsedDuration > 14) {
      return res.status(400).json({ message: 'Duration must be between 1 and 14 days.' });
    }
    const parsedLimit = parseInt(memberLimit, 10);
    if (!Number.isFinite(parsedLimit) || parsedLimit < 2 || parsedLimit > 12) {
      return res.status(400).json({ message: 'Group size limit must be between 2 and 12 members.' });
    }

    let inviteCode = generateInviteCode();
    while (await GroupTrip.exists({ inviteCode })) {
      inviteCode = generateInviteCode();
    }

    const group = await GroupTrip.create({
      name: (typeof name === 'string' && name.trim()) ? name.trim().slice(0, 120) : `${destination.trim()} Group Trip`,
      creator: req.user._id,
      inviteCode,
      source: source && typeof source === 'string' && source.trim() ? source.trim() : null,
      destination: destination.trim(),
      country: typeof country === 'string' && country.trim() ? country.trim() : 'India',
      dateMode: ['exact', 'month', 'undecided'].includes(dateMode) ? dateMode : 'undecided',
      startDate: startDate || null,
      endDate: endDate || null,
      travelMonth: travelMonth || null,
      duration: parsedDuration,
      budget: ['budget', 'moderate', 'luxury'].includes(budget) ? budget : 'moderate',
      currency: currency === 'USD' ? 'USD' : 'INR',
      transportPreference: ['recommend', 'flight', 'train', 'bus', 'car', 'self_arranged'].includes(transportPreference) ? transportPreference : 'recommend',
      journeyType: journeyType === 'one_way' ? 'one_way' : 'round_trip',
      includeIntercityInBudget: Boolean(includeIntercityInBudget),
      memberLimit: parsedLimit,
      members: [
        {
          user: req.user._id,
          name: req.user.name,
          role: 'organizer',
          preferences: { budgetCap: null, pace: 'balanced', dietaryNeeds: [], mustVisit: [], interests: [] }
        }
      ]
    });

    return res.status(201).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create group trip', error: error.message });
  }
};

const joinGroupTrip = async (req, res) => {
  try {
    const code = String(req.body?.inviteCode || '').trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ message: 'Invite code is required.' });
    }
    const group = await GroupTrip.findOne({ inviteCode: code });
    if (!group) {
      return res.status(404).json({ message: 'No group trip found for that invite code.' });
    }
    if (isMemberOf(group, req.user._id)) {
      return res.status(200).json({ success: true, data: group, alreadyMember: true });
    }
    if (group.members.length >= group.memberLimit) {
      return res.status(400).json({ message: `This group is already full (limit ${group.memberLimit} members).` });
    }

    group.members.push({
      user: req.user._id,
      name: req.user.name,
      role: 'member',
      preferences: { budgetCap: null, pace: 'balanced', dietaryNeeds: [], mustVisit: [], interests: [] }
    });
    if (group.proposalVersion > 0) group.isProposalStale = true;
    await group.save();

    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to join group trip', error: error.message });
  }
};

const getGroupTrip = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Not authorized to access this group trip.' });
    }
    let safetyDirty = false;
    const nowMs = Date.now();
    for (const alert of group.safetyAlerts || []) {
      if (alert.type === 'sos' && alert.status === 'active' && isAlertExpired(alert, nowMs)) {
        alert.status = 'expired';
        alert.isLive = false;
        safetyDirty = true;
      }
      if (redactExpiredCoordinatesIfNeeded(alert, nowMs)) {
        safetyDirty = true;
      }
    }
    if (safetyDirty) {
      group.markModified('safetyAlerts');
      await group.save();
    }
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load group trip', error: error.message });
  }
};

const updateGroupSettings = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isOrganizerOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Only the group organizer can update group settings.' });
    }

    const { name, source, destination, duration, budget, currency, transportPreference, journeyType, includeIntercityInBudget, memberLimit, dateMode, startDate, endDate, travelMonth } = req.body || {};
    if (typeof name === 'string' && name.trim()) group.name = name.trim().slice(0, 120);
    if (source !== undefined) group.source = source && String(source).trim() ? String(source).trim() : null;
    if (typeof destination === 'string' && destination.trim()) group.destination = destination.trim().slice(0, 120);
    if (duration !== undefined) {
      const d = parseInt(duration, 10);
      if (!Number.isFinite(d) || d < 1 || d > 14) return res.status(400).json({ message: 'Duration must be 1-14 days.' });
      group.duration = d;
    }
    if (['budget', 'moderate', 'luxury'].includes(budget)) group.budget = budget;
    if (['INR', 'USD'].includes(currency)) group.currency = currency;
    if (['recommend', 'flight', 'train', 'bus', 'car', 'self_arranged'].includes(transportPreference)) group.transportPreference = transportPreference;
    if (['round_trip', 'one_way'].includes(journeyType)) group.journeyType = journeyType;
    if (includeIntercityInBudget !== undefined) group.includeIntercityInBudget = Boolean(includeIntercityInBudget);
    if (memberLimit !== undefined) {
      const l = parseInt(memberLimit, 10);
      if (!Number.isFinite(l) || l < Math.max(2, group.members.length) || l > 12) {
        return res.status(400).json({ message: 'Member limit must be between current member count (min 2) and 12.' });
      }
      group.memberLimit = l;
    }
    if (['exact', 'month', 'undecided'].includes(dateMode)) group.dateMode = dateMode;
    if (startDate !== undefined) group.startDate = startDate;
    if (endDate !== undefined) group.endDate = endDate;
    if (travelMonth !== undefined) group.travelMonth = travelMonth;

    if (group.proposalVersion > 0) group.isProposalStale = true;
    await group.save();

    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update group settings', error: error.message });
  }
};

const updatePreferences = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });

    const member = group.members.find((m) => String(m.user) === String(req.user._id));
    if (!member) return res.status(403).json({ message: 'Not a member of this group trip.' });

    const { budgetCap, mustVisit, interests, pace, dietaryNeeds, optionalActivities, transportPreference, accommodationPreference } = req.body || {};

    if (budgetCap !== undefined) {
      if (budgetCap === null || budgetCap === '') {
        member.preferences.budgetCap = null;
      } else {
        const capNum = Number(budgetCap);
        if (!Number.isFinite(capNum) || capNum <= 0) {
          return res.status(400).json({ message: 'Budget cap must be a positive number or blank.' });
        }
        member.preferences.budgetCap = Math.round(capNum);
      }
    }
    if (Array.isArray(mustVisit)) {
      member.preferences.mustVisit = [...new Set(mustVisit.map((s) => String(s).trim()).filter(Boolean))].slice(0, 10);
    }
    if (Array.isArray(interests)) {
      member.preferences.interests = [...new Set(interests.map((s) => String(s).trim()).filter(Boolean))].slice(0, 10);
    }
    if (pace !== undefined) {
      if (!['relaxed', 'balanced', 'active'].includes(pace)) {
        return res.status(400).json({ message: 'Pace must be relaxed, balanced, or active.' });
      }
      member.preferences.pace = pace;
    }
    if (Array.isArray(dietaryNeeds)) {
      member.preferences.dietaryNeeds = [...new Set(dietaryNeeds.filter((d) => DIETARY_NEEDS.includes(d)))];
    }
    if (Array.isArray(optionalActivities)) {
      member.preferences.optionalActivities = optionalActivities.map((s) => String(s).trim()).filter(Boolean).slice(0, 8);
    }
    if (['recommend', 'flight', 'train', 'bus', 'car', 'self_arranged'].includes(transportPreference)) {
      member.preferences.transportPreference = transportPreference;
    }
    if (['budget', 'moderate', 'luxury', 'no_preference'].includes(accommodationPreference)) {
      member.preferences.accommodationPreference = accommodationPreference;
    }

    if (group.proposalVersion > 0) group.isProposalStale = true;
    await group.save();

    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update preferences', error: error.message });
  }
};

const leaveGroupTrip = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) {
      return res.status(403).json({ message: 'You are not a member of this group.' });
    }
    if (isOrganizerOf(group, req.user._id)) {
      return res.status(400).json({ message: 'Organizer cannot leave the group; delete the group instead.' });
    }

    group.members = group.members.filter((m) => String(m.user) !== String(req.user._id));
    group.votes.recommended = group.votes.recommended.filter((v) => String(v.user) !== String(req.user._id));
    group.votes.compromise = group.votes.compromise.filter((v) => String(v.user) !== String(req.user._id));
    if (group.proposalVersion > 0) group.isProposalStale = true;
    await group.save();

    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, message: 'Left group trip.' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to leave group trip', error: error.message });
  }
};

const removeMember = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id) || !mongoose.Types.ObjectId.isValid(req.params.memberId)) {
      return res.status(400).json({ message: 'Invalid group trip or member ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isOrganizerOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Only the group organizer can remove members.' });
    }

    const targetId = String(req.params.memberId);
    const targetMember = group.members.find((m) => String(m.user) === targetId);
    if (!targetMember) {
      return res.status(404).json({ message: 'Member not found in this group.' });
    }
    if (targetMember.role === 'organizer' || targetId === String(group.creator)) {
      return res.status(400).json({ message: 'Organizer cannot be removed from the group.' });
    }

    group.members = group.members.filter((m) => String(m.user) !== targetId);
    group.votes.recommended = group.votes.recommended.filter((v) => String(v.user) !== targetId);
    group.votes.compromise = group.votes.compromise.filter((v) => String(v.user) !== targetId);
    if (group.proposalVersion > 0) group.isProposalStale = true;
    await group.save();

    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to remove member', error: error.message });
  }
};

const generateItinerary = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Not authorized for this group trip.' });
    }
    if (!isOrganizerOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Only the group organizer can generate group proposals.' });
    }

    const result = await generateGroupProposals(group);
    group.weatherSnapshot = result.weatherSnapshot;
    group.proposals = {
      recommended: result.recommended,
      compromise: result.compromise
    };
    group.votes = { recommended: [], compromise: [] };
    group.proposalVersion = (group.proposalVersion || 0) + 1;
    group.isProposalStale = false;
    await group.save();

    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to generate group proposals', error: error.message });
  }
};

const voteOnProposal = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const { proposalKey = 'recommended', vote } = req.body || {};
    if (!['recommended', 'compromise'].includes(proposalKey) || !['upvote', 'downvote'].includes(vote)) {
      return res.status(400).json({ message: 'Valid proposalKey (recommended|compromise) and vote (upvote|downvote) are required.' });
    }

    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Not authorized to vote in this group.' });
    }
    if (!group.proposals?.[proposalKey]) {
      return res.status(400).json({ message: 'No proposal exists to vote on yet.' });
    }

    const existingList = Array.isArray(group.votes[proposalKey]) ? group.votes[proposalKey] : [];
    const filtered = existingList.filter((v) => String(v.user) !== String(req.user._id));
    filtered.push({
      user: req.user._id,
      userName: req.user.name,
      vote,
      votedAt: new Date()
    });
    group.votes[proposalKey] = filtered;
    await group.save();

    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to record vote', error: error.message });
  }
};

const mediatePreferences = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Not authorized for this group.' });
    }

    const activeKey = req.body?.proposalKey === 'compromise' ? 'compromise' : (group.activeProposalKey || 'recommended');
    const activeProposal = group.proposals?.[activeKey];
    if (!activeProposal) {
      return res.status(400).json({ message: 'Generate group proposals before running mediation.' });
    }

    const mediation = await mediateGroupPreferences({ groupTrip: group, activeProposal });
    group.mediationSummary = mediation;
    await group.save();

    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to mediate group preferences', error: error.message });
  }
};

const finalizeGroupTrip = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isOrganizerOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Only the group organizer can finalize the group trip.' });
    }

    const selectedKey = req.body?.proposalKey === 'compromise' ? 'compromise' : 'recommended';
    const proposal = group.proposals?.[selectedKey];
    if (!proposal) {
      return res.status(400).json({ message: 'Generate a proposal before finalizing.' });
    }
    if (proposal.budgetAllocation && !proposal.budgetAllocation.isGroupFeasible) {
      return res.status(400).json({ message: 'Cannot finalize a financially infeasible group proposal. Adjust budget caps or settings first.' });
    }

    const packingChecklist = generatePackingChecklist({
      destination: group.destination,
      country: group.country || 'India',
      duration: group.duration,
      travelers: 'group',
      travelerCount: group.members.length,
      weather: group.weatherSnapshot || null,
      itinerary: proposal.itinerary
    });

    const savedTrip = await Trip.create({
      user: req.user._id,
      source: group.source || null,
      destination: group.destination,
      country: group.country || 'India',
      transportPreference: group.transportPreference || 'recommend',
      journeyType: group.journeyType || 'round_trip',
      includeIntercityInBudget: Boolean(group.includeIntercityInBudget),
      duration: group.duration,
      budget: group.budget || 'moderate',
      planType: 'strict',
      travelers: 'group',
      travelerCount: group.members.length,
      summary: proposal.summary,
      estimatedCost: proposal.estimatedCost,
      itinerary: proposal.itinerary,
      startDate: group.startDate,
      endDate: group.endDate,
      dateMode: group.dateMode,
      travelMonth: group.travelMonth,
      generationSource: proposal.generationSource || 'procedural-fallback',
      weatherSnapshot: group.weatherSnapshot || null,
      accommodationRecommendations: proposal.accommodationRecommendations || null,
      packingChecklist,
      groupSnapshot: {
        groupName: group.name,
        itineraryVersion: group.itineraryVersion || 1,
        budgetAllocation: proposal.budgetAllocation || null,
        fairness: proposal.fairness || null,
        subgroupPlans: (group.subgroupPlans || [])
          .filter((sp) => sp.status === 'approved')
          .map((sp) => ({
            day: sp.day,
            intervalLabel: sp.intervalLabel,
            regroupLocation: sp.regroupLocation,
            regroupTime: sp.regroupTime,
            subgroups: (sp.subgroups || []).map((sg) => ({
              label: sg.label,
              memberNames: sg.memberNames,
              activities: sg.activities,
              perMemberShare: sg.perMemberShare
            })),
            reconciliation: sp.reconciliation || null
          }))
      }
    });

    group.activeProposalKey = selectedKey;
    group.status = 'finalized';
    group.finalizedTripId = savedTrip._id;
    await group.save();

    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, data: group, savedTripId: savedTrip._id });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to finalize group trip', error: error.message });
  }
};

const acknowledgeSafetyAlert = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Not authorized for this group.' });
    }
    const alert = group.safetyAlerts.find((a) => a.id === req.params.alertId);
    if (!alert) return res.status(404).json({ message: 'Safety alert not found.' });

    if (!alert.acknowledgedBy.some((id) => String(id) === String(req.user._id))) {
      alert.acknowledgedBy.push(req.user._id);
      await group.save();
      emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
      if (String(alert.user) !== String(req.user._id)) {
        createNotification({
          userId: alert.user,
          category: 'sos_acknowledgement',
          severity: 'info',
          title: 'Safety Alert Acknowledged',
          body: `${req.user.name} acknowledged your ${alert.type.toUpperCase()} alert.`,
          groupTripId: group._id,
          alertId: alert.id,
          linkPath: `/group-trips?id=${group._id}`,
          dedupeKey: `ack:${alert.id}:${req.user._id}`
        }).catch(() => {});
      }
    }
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to acknowledge alert', error: error.message });
  }
};

const updateSosLocation = async (req, res) => {
  try {
    const validLoc = validateLiveLocationPayload({
      ...(req.body || {}),
      groupTripId: req.params.id,
      alertId: req.params.alertId
    });
    if (validLoc.error) {
      return res.status(400).json({ message: validLoc.error });
    }
    const group = await GroupTrip.findById(req.params.id);
    const result = applySosLocationUpdate({
      groupTrip: group,
      alertId: req.params.alertId,
      userId: req.user._id,
      validLoc
    });
    if (result.error) {
      if (result.expiredNow) {
        group.markModified('safetyAlerts');
        await group.save();
        emitGroupUpdate(String(group._id), 'group-trip:sos-status', {
          groupTripId: String(group._id),
          alertId: req.params.alertId,
          status: 'expired',
          isLive: false
        });
      }
      return res.status(result.statusCode || 400).json({ message: result.error });
    }
    if (!result.unchanged) {
      group.markModified('safetyAlerts');
      await group.save();
      emitGroupUpdate(String(group._id), 'group-trip:sos-location', {
        groupTripId: String(group._id),
        alertId: req.params.alertId,
        coordinates: result.alert.coordinates,
        accuracy: result.alert.accuracy,
        lastUpdatedAt: result.alert.lastUpdatedAt,
        status: result.alert.status
      });
    }
    return res.status(200).json({ success: true, unchanged: Boolean(result.unchanged), alert: result.alert, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update SOS location', error: error.message });
  }
};

const manageSosAlert = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const action = req.params.action;
    if (!['stop', 'resolve', 'renew'].includes(action)) {
      return res.status(400).json({ message: 'Unsupported SOS action.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    const result = transitionSosAlert({
      groupTrip: group,
      alertId: req.params.alertId,
      userId: req.user._id,
      action,
      expiryMinutes: req.body?.expiryMinutes
    });
    if (result.error) {
      return res.status(result.statusCode || 400).json({ message: result.error });
    }
    group.markModified('safetyAlerts');
    await group.save();
    emitGroupUpdate(String(group._id), 'group-trip:sos-status', {
      groupTripId: String(group._id),
      alertId: req.params.alertId,
      status: result.alert.status,
      isLive: result.alert.isLive,
      expiresAt: result.alert.expiresAt,
      stoppedAt: result.alert.stoppedAt,
      resolvedAt: result.alert.resolvedAt
    });
    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    if (action === 'resolve') {
      for (const m of group.members || []) {
        if (String(m.user) !== String(req.user._id)) {
          createNotification({
            userId: m.user,
            category: 'sos_resolution',
            severity: 'info',
            title: 'Group SOS Resolved',
            body: `${req.user.name} marked the SOS alert as resolved.`,
            groupTripId: group._id,
            alertId: req.params.alertId,
            linkPath: `/group-trips?id=${group._id}`,
            dedupeKey: `sosres:${req.params.alertId}:${m.user}`
          }).catch(() => {});
        }
      }
    }
    return res.status(200).json({ success: true, alert: result.alert, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update SOS alert status', error: error.message });
  }
};

const deleteGroupTrip = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isOrganizerOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Only the group organizer can delete this group.' });
    }
    await GroupTrip.deleteOne({ _id: group._id });
    return res.status(200).json({ success: true, message: 'Group trip deleted.' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete group trip', error: error.message });
  }
};

const submitChangeRequest = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid group trip ID.' });
    }
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Not authorized for this group.' });
    }
    const targetDay = parseInt(req.body?.targetDay, 10);
    if (!Number.isFinite(targetDay) || targetDay < 1 || targetDay > group.duration) {
      return res.status(400).json({ message: 'Valid targetDay is required.' });
    }
    if ((group.completedDays || []).map(Number).includes(targetDay)) {
      return res.status(400).json({ message: `Day ${targetDay} is completed and immutable.` });
    }
    const requestType = req.body?.requestType;
    if (!VALID_REQUEST_TYPES.includes(requestType)) {
      return res.status(400).json({ message: 'Invalid change request type.' });
    }

    const member = group.members.find((m) => String(m.user) === String(req.user._id));
    const cap = Number(member?.preferences?.budgetCap);
    const maxAdd = Math.max(Number(req.body?.maxAdditionalExpense) || 0, 0);
    if (Number.isFinite(cap) && cap > 0 && maxAdd > cap) {
      return res.status(400).json({ message: 'Additional expense limit cannot exceed your budget cap.' });
    }

    const item = {
      id: require('crypto').randomUUID(),
      user: req.user._id,
      userName: req.user.name,
      targetDay,
      targetActivityId: req.body?.targetActivityId || null,
      targetActivityTitle: String(req.body?.targetActivityTitle || '').slice(0, 160),
      requestType,
      preferredInterests: Array.isArray(req.body?.preferredInterests) ? req.body.preferredInterests.slice(0, 8) : [],
      mustVisit: Array.isArray(req.body?.mustVisit) ? req.body.mustVisit.slice(0, 5) : [],
      preferredPace: ['relaxed', 'balanced', 'active'].includes(req.body?.preferredPace) ? req.body.preferredPace : null,
      reason: String(req.body?.reason || '').slice(0, 400),
      maxAdditionalExpense: maxAdd,
      status: 'pending',
      itineraryVersion: group.itineraryVersion || 1,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    group.changeRequests.unshift(item);
    await group.save();
    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    for (const m of group.members || []) {
      if (String(m.user) !== String(req.user._id)) {
        createNotification({
          userId: m.user,
          category: 'group_change_request',
          severity: 'info',
          title: `Change Request for Day ${targetDay}`,
          body: `${req.user.name} submitted a ${requestType.replace(/_/g, ' ')} request.`,
          groupTripId: group._id,
          linkPath: `/group-trips?id=${group._id}`
        }).catch(() => {});
      }
    }
    return res.status(201).json({ success: true, request: item, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to submit change request', error: error.message });
  }
};

const updateChangeRequest = async (req, res) => {
  try {
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    const reqItem = (group.changeRequests || []).find((r) => r.id === req.params.requestId);
    if (!reqItem) return res.status(404).json({ message: 'Change request not found.' });
    if (String(reqItem.user) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the request author can edit this request.' });
    }
    if (reqItem.status !== 'pending') {
      return res.status(409).json({ message: 'Only pending change requests can be edited.' });
    }
    if (req.body?.requestType && VALID_REQUEST_TYPES.includes(req.body.requestType)) {
      reqItem.requestType = req.body.requestType;
    }
    if (req.body?.reason !== undefined) reqItem.reason = String(req.body.reason).slice(0, 400);
    if (Array.isArray(req.body?.preferredInterests)) reqItem.preferredInterests = req.body.preferredInterests.slice(0, 8);
    if (req.body?.preferredPace !== undefined) reqItem.preferredPace = req.body.preferredPace;
    reqItem.updatedAt = new Date();
    await group.save();
    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, request: reqItem, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update change request', error: error.message });
  }
};

const withdrawChangeRequest = async (req, res) => {
  try {
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    const reqItem = (group.changeRequests || []).find((r) => r.id === req.params.requestId);
    if (!reqItem) return res.status(404).json({ message: 'Change request not found.' });
    if (String(reqItem.user) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the request author can withdraw this request.' });
    }
    reqItem.status = 'withdrawn';
    reqItem.updatedAt = new Date();
    await group.save();
    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to withdraw change request', error: error.message });
  }
};

const suggestDaySubgroups = async (req, res) => {
  try {
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) return res.status(403).json({ message: 'Not authorized.' });
    const day = parseInt(req.body?.day, 10) || 2;
    if ((group.completedDays || []).map(Number).includes(day)) {
      return res.status(400).json({ message: `Day ${day} is completed and immutable.` });
    }
    const activeKey = group.activeProposalKey || 'recommended';
    const proposal = group.proposals?.[activeKey];
    if (!proposal || !Array.isArray(proposal.itinerary)) {
      return res.status(409).json({ message: 'Generate a group itinerary before forming subgroups.' });
    }
    const dayPlan = proposal.itinerary.find((d) => Number(d.day) === day) || proposal.itinerary[0];
    const subgroups = formDeterministicSubgroups({
      members: group.members,
      changeRequests: group.changeRequests || [],
      targetDay: day
    });
    const content = await generateSubgroupItineraryContent({
      destination: group.destination,
      dayPlan,
      subgroups,
      currency: group.currency || 'INR',
      tier: group.budget || 'moderate'
    });
    const reconciliation = reconcileSubgroupBudgets({
      groupTrip: group,
      proposal,
      subgroups: content.subgroups,
      commonBefore: content.commonBefore,
      commonAfter: content.commonAfter
    });

    const plan = {
      id: require('crypto').randomUUID(),
      day,
      intervalLabel: 'Afternoon Split',
      status: 'suggested',
      itineraryVersion: group.itineraryVersion || 1,
      commonBefore: content.commonBefore,
      subgroups: content.subgroups,
      regroupLocation: content.regroupLocation,
      regroupTime: content.regroupTime,
      commonAfter: content.commonAfter,
      reconciliation,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    group.subgroupPlans = [
      plan,
      ...(group.subgroupPlans || []).filter((p) => Number(p.day) !== day)
    ];
    group.markModified('subgroupPlans');
    await group.save();
    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    for (const m of group.members || []) {
      createNotification({
        userId: m.user,
        category: 'subgroup_assignment',
        severity: 'info',
        title: `Day ${day} Subgroup Suggestion Ready`,
        body: `Review your Day ${day} subgroup assignment and budget reconciliation.`,
        groupTripId: group._id,
        linkPath: `/group-trips?id=${group._id}`
      }).catch(() => {});
    }
    return res.status(201).json({ success: true, subgroupPlan: plan, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to generate subgroups', error: error.message });
  }
};

const respondToSubgroupPlan = async (req, res) => {
  try {
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) return res.status(403).json({ message: 'Not authorized.' });
    const responseStatus = req.body?.status;
    if (!['accepted', 'declined', 'solo'].includes(responseStatus)) {
      return res.status(400).json({ message: 'Response must be accepted, declined, or solo.' });
    }
    const plan = (group.subgroupPlans || []).find((p) => p.id === req.params.subgroupPlanId);
    if (!plan) return res.status(404).json({ message: 'Subgroup plan not found.' });

    const uid = String(req.user._id);
    let updated = false;
    for (const sg of plan.subgroups || []) {
      for (const mr of sg.memberResponses || []) {
        if (String(mr.user) === uid) {
          mr.status = responseStatus;
          updated = true;
        }
      }
    }
    if (!updated) return res.status(404).json({ message: 'Member assignment not found in this subgroup plan.' });
    plan.updatedAt = new Date();
    group.markModified('subgroupPlans');
    await group.save();
    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, subgroupPlan: plan, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to respond to subgroup plan', error: error.message });
  }
};

const approveSubgroupPlan = async (req, res) => {
  try {
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isOrganizerOf(group, req.user._id)) {
      return res.status(403).json({ message: 'Only the group organizer can approve subgroup plans.' });
    }
    const plan = (group.subgroupPlans || []).find((p) => p.id === req.params.subgroupPlanId);
    if (!plan) return res.status(404).json({ message: 'Subgroup plan not found.' });
    if (plan.reconciliation && plan.reconciliation.allWithinCap === false) {
      return res.status(400).json({ message: 'Cannot approve subgroup plan: one or more members exceed their budget cap.' });
    }
    plan.status = 'approved';
    plan.updatedAt = new Date();
    group.markModified('subgroupPlans');
    await group.save();
    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, subgroupPlan: plan, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to approve subgroup plan', error: error.message });
  }
};

const proposeGroupAdaptiveRevision = async (req, res) => {
  try {
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) return res.status(403).json({ message: 'Not authorized.' });
    const affectedDays = Array.isArray(req.body?.affectedDays) ? req.body.affectedDays.map(Number) : [2];
    const proposal = createGroupAdaptiveProposal({
      groupTrip: group,
      affectedDays,
      disruptionSummary: String(req.body?.disruptionSummary || 'User-reported disruption or preference adjustment').slice(0, 300),
      disruptionSource: String(req.body?.disruptionSource || 'user-reported'),
      revisedDays: req.body?.revisedDays || null
    });
    if (!proposal) {
      return res.status(400).json({ message: 'No upcoming mutable days available for adaptive revision.' });
    }
    group.adaptiveProposals = [proposal, ...(group.adaptiveProposals || [])].slice(0, 15);
    group.markModified('adaptiveProposals');
    await group.save();
    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    for (const m of group.members || []) {
      createNotification({
        userId: m.user,
        category: 'group_revision',
        severity: 'warning',
        title: `Group Revision Proposed (${group.destination})`,
        body: proposal.disruptionSummary,
        groupTripId: group._id,
        proposalId: proposal.proposalId,
        linkPath: `/group-trips?id=${group._id}`
      }).catch(() => {});
    }
    return res.status(201).json({ success: true, proposal, data: group });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
};

const approveGroupAdaptiveRevision = async (req, res) => {
  try {
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isMemberOf(group, req.user._id)) return res.status(403).json({ message: 'Not authorized.' });
    const result = approveGroupAdaptiveProposal({
      groupTrip: group,
      proposalId: req.params.proposalId,
      userId: req.user._id,
      isOrganizer: isOrganizerOf(group, req.user._id)
    });
    group.markModified('proposals');
    group.markModified('subgroupPlans');
    group.markModified('adaptiveProposals');
    group.markModified('adaptiveRevisionHistory');
    await group.save();
    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, ...result, data: group });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
};

const rejectGroupAdaptiveRevision = async (req, res) => {
  try {
    const group = await GroupTrip.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group trip not found.' });
    if (!isOrganizerOf(group, req.user._id)) return res.status(403).json({ message: 'Only the organizer can reject group revisions.' });
    const proposal = (group.adaptiveProposals || []).find((p) => p.proposalId === req.params.proposalId);
    if (!proposal) return res.status(404).json({ message: 'Proposal not found.' });
    if (proposal.status !== 'pending') return res.status(409).json({ message: `Proposal already ${proposal.status}.` });
    proposal.status = 'rejected';
    proposal.rejectedAt = new Date().toISOString();
    group.markModified('adaptiveProposals');
    await group.save();
    emitGroupUpdate(String(group._id), 'group-trip:updated', { group });
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = {
  listGroupTrips,
  createGroupTrip,
  joinGroupTrip,
  getGroupTrip,
  updateGroupSettings,
  updatePreferences,
  leaveGroupTrip,
  removeMember,
  generateItinerary,
  voteOnProposal,
  mediatePreferences,
  finalizeGroupTrip,
  acknowledgeSafetyAlert,
  updateSosLocation,
  manageSosAlert,
  submitChangeRequest,
  updateChangeRequest,
  withdrawChangeRequest,
  suggestDaySubgroups,
  respondToSubgroupPlan,
  approveSubgroupPlan,
  proposeGroupAdaptiveRevision,
  approveGroupAdaptiveRevision,
  rejectGroupAdaptiveRevision,
  deleteGroupTrip
};

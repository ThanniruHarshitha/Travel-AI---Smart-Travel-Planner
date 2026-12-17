const crypto = require('crypto');
const mongoose = require('mongoose');
const GroupTrip = require('../models/GroupTrip');
const Trip = require('../models/Trip');
const { DIETARY_NEEDS } = require('../models/GroupTrip');
const { generateGroupProposals, mediateGroupPreferences } = require('../services/groupTripService');
const { generatePackingChecklist } = require('../services/packingService');
const { emitGroupUpdate } = require('../sockets/groupTripSocket');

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
      packingChecklist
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
    }
    return res.status(200).json({ success: true, data: group });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to acknowledge alert', error: error.message });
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

module.exports = {
  listGroupTrips,
  createGroupTrip,
  joinGroupTrip,
  getGroupTrip,
  updateGroupSettings,
  updatePreferences,
  leaveGroupTrip,
  generateItinerary,
  voteOnProposal,
  mediatePreferences,
  finalizeGroupTrip,
  acknowledgeSafetyAlert,
  deleteGroupTrip
};

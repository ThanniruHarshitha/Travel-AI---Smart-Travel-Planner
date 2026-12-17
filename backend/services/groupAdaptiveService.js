const crypto = require('crypto');
const { calculateGroupFairness } = require('./groupTripService');
const { reconcileSubgroupBudgets } = require('./subgroupService');

function isMateriallySameActivity(prevAct, nextAct) {
  if (!prevAct || !nextAct) return false;
  return (
    String(prevAct.title || '').trim().toLowerCase() === String(nextAct.title || '').trim().toLowerCase() &&
    String(prevAct.time || '').trim().toLowerCase() === String(nextAct.time || '').trim().toLowerCase() &&
    String(prevAct.location || '').trim().toLowerCase() === String(nextAct.location || '').trim().toLowerCase()
  );
}

/**
 * Merges a revised group itinerary while preserving:
 * - Completed days (throws 400 if altered)
 * - Stable activity IDs for unchanged activities
 * - Existing votes on genuinely unchanged activities (invalidating only materially changed ones)
 */
function mergeAdaptiveGroupItinerary(existingItinerary = [], revisedDays = [], completedDays = []) {
  if (!Array.isArray(revisedDays) || revisedDays.length < 1 || revisedDays.length > 14) {
    const err = new Error('Revised group itinerary must cover between 1 and 14 days.');
    err.statusCode = 400;
    throw err;
  }

  const completedSet = new Set((completedDays || []).map(Number));
  const origByDay = new Map();
  const existingById = new Map();
  const existingByKey = new Map();

  for (const dayPlan of existingItinerary) {
    origByDay.set(Number(dayPlan.day), dayPlan);
    for (const act of dayPlan.activities || []) {
      if (act?.id) existingById.set(act.id, act);
      const key = `${Number(dayPlan.day)}|${String(act?.title || '').trim().toLowerCase()}|${String(act?.time || '').trim().toLowerCase()}`;
      existingByKey.set(key, act);
    }
  }

  for (const cDay of completedSet) {
    const orig = origByDay.get(cDay);
    const rev = revisedDays.find((d) => Number(d.day) === cDay);
    if (orig && JSON.stringify(orig.activities || []) !== JSON.stringify(rev?.activities || [])) {
      const err = new Error(`Completed Day ${cDay} cannot be modified.`);
      err.statusCode = 400;
      throw err;
    }
  }

  const votesInvalidatedActivityIds = [];
  const mergedDays = revisedDays.map((dayPlan, idx) => {
    const dayNum = Number(dayPlan.day || idx + 1);
    if (completedSet.has(dayNum) && origByDay.has(dayNum)) {
      return origByDay.get(dayNum);
    }
    const rawActs = Array.isArray(dayPlan.activities) ? dayPlan.activities : [];
    const mergedActs = rawActs.map((act) => {
      const key = `${dayNum}|${String(act?.title || '').trim().toLowerCase()}|${String(act?.time || '').trim().toLowerCase()}`;
      const prev = (act?.id && existingById.get(act.id)) || existingByKey.get(key) || null;
      const unchanged = isMateriallySameActivity(prev, act);
      if (prev && !unchanged && Array.isArray(prev.votes) && prev.votes.length > 0) {
        votesInvalidatedActivityIds.push(prev.id);
      }
      return {
        ...act,
        id: unchanged && prev?.id ? prev.id : (act?.id || crypto.randomUUID()),
        votes: unchanged && Array.isArray(prev?.votes) ? prev.votes : []
      };
    });
    const retainedIds = new Set(mergedActs.map((a) => a.id));
    const origDay = origByDay.get(dayNum);
    for (const origAct of origDay?.activities || []) {
      if (origAct?.id && !retainedIds.has(origAct.id) && Array.isArray(origAct.votes) && origAct.votes.length > 0) {
        if (!votesInvalidatedActivityIds.includes(origAct.id)) {
          votesInvalidatedActivityIds.push(origAct.id);
        }
      }
    }
    return {
      ...dayPlan,
      day: dayNum,
      activities: mergedActs
    };
  });

  return { mergedDays, votesInvalidatedActivityIds };
}

function createGroupAdaptiveProposal({
  groupTrip,
  affectedDays = [],
  disruptionSummary = '',
  disruptionSource = 'weather-monitor',
  affectedSubgroupIds = [],
  revisedDays = null
}) {
  const activeKey = groupTrip.activeProposalKey || 'recommended';
  const activeProposal = groupTrip.proposals?.[activeKey];
  if (!activeProposal || !Array.isArray(activeProposal.itinerary)) {
    const err = new Error('Group trip must have an active itinerary before creating adaptive proposals.');
    err.statusCode = 409;
    throw err;
  }

  const completedSet = new Set((groupTrip.completedDays || []).map(Number));
  const targetDays = affectedDays.filter((d) => !completedSet.has(Number(d)));
  if (targetDays.length === 0) {
    return null;
  }

  const baseItinerary = activeProposal.itinerary;
  const draftDays = revisedDays || baseItinerary.map((dayPlan) => {
    if (!targetDays.includes(Number(dayPlan.day))) return dayPlan;
    return {
      ...dayPlan,
      activities: (dayPlan.activities || []).map((act) => {
        const text = `${act.title || ''} ${act.description || ''}`.toLowerCase();
        const isOutdoor = /\b(trek|hike|beach|park|waterfall|viewpoint|boating|paragliding|outdoor|fort)\b/i.test(text);
        if (!isOutdoor) return act;
        return {
          ...act,
          id: crypto.randomUUID(),
          title: `${groupTrip.destination} Indoor Cultural & Museum Alternative`,
          description: `Adaptive weather/disruption replacement for ${act.title}.`,
          location: `${groupTrip.destination} Indoor Heritage Center`,
          estimatedCost: act.estimatedCost || 'Free'
        };
      })
    };
  });

  const { mergedDays, votesInvalidatedActivityIds } = mergeAdaptiveGroupItinerary(
    baseItinerary,
    draftDays,
    groupTrip.completedDays || []
  );

  const proposal = {
    proposalId: crypto.randomUUID(),
    baseItineraryVersion: groupTrip.itineraryVersion || 1,
    status: 'pending',
    disruptionSource,
    disruptionSummary,
    affectedDays: targetDays,
    affectedSubgroupIds,
    revisedItinerary: mergedDays,
    votesInvalidatedActivityIds,
    memberApprovals: [],
    createdAt: new Date().toISOString()
  };

  return proposal;
}

function approveGroupAdaptiveProposal({ groupTrip, proposalId, userId, isOrganizer }) {
  if (!isOrganizer) {
    const err = new Error('Only the group organizer can finalize group adaptive revisions.');
    err.statusCode = 403;
    throw err;
  }
  const proposals = Array.isArray(groupTrip.adaptiveProposals) ? groupTrip.adaptiveProposals : [];
  const proposal = proposals.find((p) => p.proposalId === proposalId);
  if (!proposal) {
    const err = new Error('Group adaptive proposal not found.');
    err.statusCode = 404;
    throw err;
  }
  if (proposal.status !== 'pending') {
    const err = new Error(`Proposal already ${proposal.status}; replay rejected.`);
    err.statusCode = 409;
    throw err;
  }
  if (Number(proposal.baseItineraryVersion) !== Number(groupTrip.itineraryVersion || 1)) {
    const err = new Error('Stale proposal: group itinerary version has changed.');
    err.statusCode = 409;
    throw err;
  }

  const activeKey = groupTrip.activeProposalKey || 'recommended';
  const activeProp = groupTrip.proposals?.[activeKey];
  if (!activeProp) {
    const err = new Error('Active group proposal not found.');
    err.statusCode = 409;
    throw err;
  }

  const { mergedDays, votesInvalidatedActivityIds } = mergeAdaptiveGroupItinerary(
    activeProp.itinerary || [],
    proposal.revisedItinerary || [],
    groupTrip.completedDays || []
  );

  // Reconcile affected subgroup plans & validate individual budget caps
  const affectedDaySet = new Set((proposal.affectedDays || []).map(Number));
  const updatedSubgroups = (groupTrip.subgroupPlans || []).map((sgPlan) => {
    if (!affectedDaySet.has(Number(sgPlan.day))) return sgPlan;
    const reconciliation = reconcileSubgroupBudgets({
      groupTrip,
      proposal: { ...activeProp, itinerary: mergedDays },
      subgroups: sgPlan.subgroups || [],
      commonBefore: sgPlan.commonBefore || [],
      commonAfter: sgPlan.commonAfter || []
    });
    if (!reconciliation.allWithinCap) {
      const err = new Error(`Revised plan exceeds member budget cap on Day ${sgPlan.day}.`);
      err.statusCode = 400;
      throw err;
    }
    return { ...sgPlan, reconciliation, updatedAt: new Date() };
  });

  const fairness = calculateGroupFairness({
    members: groupTrip.members || [],
    itinerary: mergedDays,
    estimatedTotalPerPerson: activeProp.estimatedCost?.perPerson || activeProp.estimatedCost?.max || 0
  });

  activeProp.itinerary = mergedDays;
  activeProp.fairness = fairness;
  groupTrip.subgroupPlans = updatedSubgroups;
  proposal.status = 'approved';
  proposal.approvedBy = String(userId);
  proposal.approvedAt = new Date().toISOString();
  groupTrip.itineraryVersion = (groupTrip.itineraryVersion || 1) + 1;

  groupTrip.adaptiveRevisionHistory = [
    {
      revisionId: crypto.randomUUID(),
      proposalId,
      fromVersion: proposal.baseItineraryVersion,
      toVersion: groupTrip.itineraryVersion,
      disruptionSummary: proposal.disruptionSummary,
      affectedDays: proposal.affectedDays,
      votesInvalidatedCount: votesInvalidatedActivityIds.length,
      appliedBy: String(userId),
      appliedAt: new Date().toISOString()
    },
    ...(groupTrip.adaptiveRevisionHistory || [])
  ].slice(0, 30);

  return { proposal, mergedDays, fairness, votesInvalidatedActivityIds };
}

module.exports = {
  isMateriallySameActivity,
  mergeAdaptiveGroupItinerary,
  createGroupAdaptiveProposal,
  approveGroupAdaptiveProposal
};

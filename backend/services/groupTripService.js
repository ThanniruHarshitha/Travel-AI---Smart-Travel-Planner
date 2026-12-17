const { callGroqChat, synthesizeItinerary, resolvePlanTiers } = require('./aiService');
const {
  validateAndOptimizeBudget,
  allocateAdaptiveBudget,
  resolveJourneyBudgetContextAsync,
  parseCostString,
  formatCost
} = require('./budgetService');
const { getDestinationWeather } = require('./weatherService');
const { finalizeItinerary } = require('./itineraryFinalizer');
const { buildAccommodationRecommendations } = require('./accommodationService');
const { normalizeDestination } = require('../utils/geoUtils');

const FAIRNESS_WEIGHTS = {
  budget: 0.35,
  mustVisit: 0.30,
  pace: 0.20,
  dietary: 0.15
};

const PACE_ACTIVITY_TARGETS = {
  relaxed: 2,
  balanced: 3,
  active: 4
};

/**
 * Reconciles common + optional member-specific expenses deterministically against
 * the authoritative group total from budgetService.js.
 */
function calculateGroupMemberAllocations({
  members = [],
  estimatedCost = null,
  optionalActivities = [],
  currency = 'INR'
}) {
  const safeMembers = Array.isArray(members) ? members : [];
  const count = Math.max(safeMembers.length, 1);
  const currCode = currency === 'USD' ? 'USD' : 'INR';
  const authoritativeTotal = Number.isFinite(Number(estimatedCost?.max))
    ? Math.round(Number(estimatedCost.max))
    : 0;

  // Optional activities charged only to participating members
  const optionalExtrasByUser = new Map();
  let totalOptionalExtras = 0;
  (Array.isArray(optionalActivities) ? optionalActivities : []).forEach((opt) => {
    const participants = Array.isArray(opt?.participantIds) ? opt.participantIds.map(String) : [];
    const costPerParticipant = Number(opt?.costPerParticipant || 0);
    if (participants.length === 0 || !Number.isFinite(costPerParticipant) || costPerParticipant <= 0) return;
    const roundedPer = Math.round(costPerParticipant);
    participants.forEach((uid) => {
      optionalExtrasByUser.set(uid, (optionalExtrasByUser.get(uid) || 0) + roundedPer);
      totalOptionalExtras += roundedPer;
    });
  });

  const sharedGroupPool = Math.max(authoritativeTotal, 0);
  const baseShare = Math.floor(sharedGroupPool / count);
  const remainder = sharedGroupPool - baseShare * count;

  const memberShares = safeMembers.map((m, idx) => {
    const uid = String(m.user);
    const sharedPortion = baseShare + (idx < remainder ? 1 : 0);
    const optionalPortion = optionalExtrasByUser.get(uid) || 0;
    const allocatedShare = sharedPortion + optionalPortion;
    const rawCap = m.preferences?.budgetCap;
    const budgetCap = Number.isFinite(Number(rawCap)) && Number(rawCap) > 0 ? Math.round(Number(rawCap)) : null;
    const shortfall = budgetCap !== null && allocatedShare > budgetCap ? allocatedShare - budgetCap : 0;
    return {
      user: uid,
      name: m.name,
      role: m.role,
      sharedPortion,
      optionalPortion,
      allocatedShare,
      budgetCap,
      withinBudgetCap: shortfall === 0,
      shortfall
    };
  });

  const reconciledGroupTotal = memberShares.reduce((sum, s) => sum + s.allocatedShare, 0);
  const infeasibleMembers = memberShares.filter((s) => !s.withinBudgetCap);
  const isGroupFeasible = infeasibleMembers.length === 0 && estimatedCost?.isBudgetFeasible !== false;

  const actionableAlternatives = [];
  if (!isGroupFeasible) {
    if (infeasibleMembers.length > 0) {
      const lowestCap = Math.min(...infeasibleMembers.map((m) => m.budgetCap));
      actionableAlternatives.push(
        `Adjust budget tier to Budget or reduce trip duration so per-member share fits within the lowest member cap (${formatCost(lowestCap, currCode)}).`
      );
      actionableAlternatives.push(
        'Increase individual budget caps for constrained members or use optional split-up paid activities only for opting-in members.'
      );
    } else if (estimatedCost?.optimizationNotes?.length) {
      actionableAlternatives.push(...estimatedCost.optimizationNotes);
    }
  }

  return {
    currency: currCode,
    allocationPolicy: 'Equal sharing of common stay, food, local transport, shared activities, and intercity expenses; optional activities billed only to participating members.',
    authoritativeSharedTotal: sharedGroupPool,
    totalOptionalExtras,
    reconciledGroupTotal,
    isGroupFeasible,
    infeasibleMembers,
    actionableAlternatives,
    memberShares
  };
}

/**
 * Deterministic Group Fairness Scoring:
 * FairnessScore = 0.35 * BudgetScore + 0.30 * MustVisitScore + 0.20 * PaceScore + 0.15 * DietaryScore
 * (Weights are heuristic design choices, normalized 0-100; missing preferences score neutral 100.)
 */
function calculateGroupFairness({
  members = [],
  itinerary = [],
  allocationResult
}) {
  const safeMembers = Array.isArray(members) ? members : [];
  const safeDays = Array.isArray(itinerary) ? itinerary : [];
  const allActivities = safeDays.flatMap((d) => (Array.isArray(d?.activities) ? d.activities : []));
  const itineraryText = allActivities
    .map((a) => `${a.title || ''} ${a.description || ''} ${a.location || ''}`)
    .join(' ')
    .toLowerCase();

  const avgActsPerDay = safeDays.length > 0 ? allActivities.length / safeDays.length : 3;
  const shareByUser = new Map(
    (allocationResult?.memberShares || []).map((s) => [String(s.user), s])
  );

  const memberScores = safeMembers.map((m) => {
    const uid = String(m.user);
    const prefs = m.preferences || {};
    const shareInfo = shareByUser.get(uid);
    const reasons = [];

    // 1. BudgetScore (0-100)
    let budgetScore = 100;
    let hardConstraintViolated = false;
    if (shareInfo && shareInfo.budgetCap !== null) {
      if (shareInfo.allocatedShare <= shareInfo.budgetCap) {
        const headroomRatio = (shareInfo.budgetCap - shareInfo.allocatedShare) / shareInfo.budgetCap;
        budgetScore = Math.min(100, Math.round(80 + headroomRatio * 20));
        reasons.push(`Share fits within personal cap (${shareInfo.allocatedShare} <= ${shareInfo.budgetCap}).`);
      } else {
        hardConstraintViolated = true;
        const overRatio = (shareInfo.allocatedShare - shareInfo.budgetCap) / shareInfo.budgetCap;
        budgetScore = Math.max(0, Math.round(100 - overRatio * 120));
        reasons.push(`Hard budget cap exceeded by ${shareInfo.shortfall}.`);
      }
    } else {
      reasons.push('No personal budget cap set (neutral 100).');
    }

    // 2. MustVisitScore (0-100)
    const mustVisit = Array.isArray(prefs.mustVisit)
      ? prefs.mustVisit.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    let mustVisitScore = 100;
    if (mustVisit.length > 0) {
      const matched = mustVisit.filter((place) => {
        const tokens = place.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
        return itineraryText.includes(place.toLowerCase()) ||
          (tokens.length > 0 && tokens.some((t) => itineraryText.includes(t)));
      });
      mustVisitScore = Math.round((matched.length / mustVisit.length) * 100);
      reasons.push(`Matched ${matched.length}/${mustVisit.length} must-visit preferences.`);
    } else {
      reasons.push('Must-visit preferences: Unspecified (neutral baseline 100).');
    }

    // 3. PaceScore (0-100)
    const pace = ['relaxed', 'balanced', 'active'].includes(prefs.pace) ? prefs.pace : 'balanced';
    const target = PACE_ACTIVITY_TARGETS[pace] || 3;
    const paceDiff = Math.abs(avgActsPerDay - target);
    const paceScore = Math.max(20, Math.round(100 - paceDiff * 30));
    if (paceDiff > 0.5) {
      reasons.push(`Pace (${pace}) partially compromised vs ${avgActsPerDay.toFixed(1)} activities/day.`);
    }

    // 4. DietaryScore (0-100) - checks actual meal entries; never treats unverified restaurant availability as guaranteed
    const dietaryNeeds = Array.isArray(prefs.dietaryNeeds) ? prefs.dietaryNeeds.filter(Boolean) : [];
    const mealActivities = allActivities.filter((a) =>
      a.type === 'meal' || /\b(breakfast|lunch|dinner|cafe|restaurant|food|thali|dining)\b/i.test(`${a.title || ''} ${a.description || ''}`)
    );
    let dietaryScore = 100;
    if (dietaryNeeds.length > 0) {
      if (mealActivities.length === 0) {
        dietaryScore = 70;
        reasons.push(`Dietary notes (${dietaryNeeds.join(', ')}): No explicit meal slots in itinerary; verify restaurant availability locally.`);
      } else {
        const matchedMeals = mealActivities.filter((m) => {
          const opts = Array.isArray(m.dietaryOptions) ? m.dietaryOptions.map((o) => String(o).toLowerCase()) : [];
          const mText = `${m.title || ''} ${m.description || ''}`.toLowerCase();
          return dietaryNeeds.every((need) => opts.includes(need.toLowerCase()) || mText.includes(need.toLowerCase()));
        });
        dietaryScore = Math.max(40, Math.round((matchedMeals.length / mealActivities.length) * 100));
        reasons.push(`Dietary notes (${dietaryNeeds.join(', ')}) matched ${matchedMeals.length}/${mealActivities.length} meal entries (advisory; verify locally).`);
      }
    } else {
      reasons.push('Dietary preferences: Unspecified (neutral baseline 100).');
    }

    const fairnessScore = Math.round(
      FAIRNESS_WEIGHTS.budget * budgetScore +
      FAIRNESS_WEIGHTS.mustVisit * mustVisitScore +
      FAIRNESS_WEIGHTS.pace * paceScore +
      FAIRNESS_WEIGHTS.dietary * dietaryScore
    );

    return {
      user: uid,
      name: m.name,
      fairnessScore,
      hardConstraintViolated,
      feasible: !hardConstraintViolated,
      components: {
        budgetScore,
        mustVisitScore,
        paceScore,
        dietaryScore
      },
      reasons
    };
  });

  const avgSatisfaction = memberScores.length > 0
    ? Math.round(memberScores.reduce((s, m) => s + m.fairnessScore, 0) / memberScores.length)
    : 100;
  const minSatisfaction = memberScores.length > 0
    ? Math.min(...memberScores.map((m) => m.fairnessScore))
    : 100;
  const underrepresentedMembers = memberScores
    .filter((m) => m.fairnessScore < 70 || m.hardConstraintViolated)
    .map((m) => m.name);

  return {
    formula: 'FairnessScore = 0.35 * BudgetScore + 0.30 * MustVisitScore + 0.20 * PaceScore + 0.15 * DietaryScore',
    weightsNote: 'Heuristic design weights normalized on a 0-100 scale; missing preferences receive neutral 100. High fairness never overrides a hard budget cap.',
    dietaryDisclaimer: 'Dietary accommodations in AI suggestions are advisory; verify ingredients and preparation independently at venues.',
    averageSatisfaction: avgSatisfaction,
    minimumSatisfaction: minSatisfaction,
    underrepresentedMembers,
    hasHardConstraintViolation: memberScores.some((m) => m.hardConstraintViolated),
    memberScores
  };
}

/**
 * Generates Recommended & Compromise Group Proposals using Groq (with deterministic procedural fallback),
 * validated strictly by budgetService.js.
 */
async function generateGroupProposals(groupTrip) {
  const members = Array.isArray(groupTrip.members) ? groupTrip.members : [];
  const memberCount = Math.max(members.length, 1);
  const currCode = groupTrip.currency === 'USD' ? 'USD' : 'INR';
  const currSym = currCode === 'USD' ? '$' : '₹';
  const geo = normalizeDestination(groupTrip.destination);

  const caps = members
    .map((m) => Number(m.preferences?.budgetCap))
    .filter((c) => Number.isFinite(c) && c > 0);
  const tightestCap = caps.length > 0 ? Math.min(...caps) : null;
  const groupMaxBudget = tightestCap ? tightestCap * memberCount : null;

  const aggregatedInterests = [
    ...new Set(members.flatMap((m) => (Array.isArray(m.preferences?.interests) ? m.preferences.interests : [])))
  ];
  const allMustVisit = [
    ...new Set(members.flatMap((m) => (Array.isArray(m.preferences?.mustVisit) ? m.preferences.mustVisit : [])))
  ];
  const allDietary = [
    ...new Set(members.flatMap((m) => (Array.isArray(m.preferences?.dietaryNeeds) ? m.preferences.dietaryNeeds : [])))
  ];
  const paces = [...new Set(members.map((m) => m.preferences?.pace || 'balanced'))];

  const weatherSnapshot = await getDestinationWeather(geo.normalized, {
    dateMode: groupTrip.dateMode || 'undecided',
    startDate: groupTrip.startDate,
    endDate: groupTrip.endDate,
    travelMonth: groupTrip.travelMonth,
    duration: groupTrip.duration
  });

  const journeyRes = await resolveJourneyBudgetContextAsync({
    source: groupTrip.source || null,
    destination: geo.normalized,
    travelerCount: memberCount,
    duration: groupTrip.duration,
    preferredTier: groupTrip.budget || 'moderate',
    currency: currCode,
    maxBudget: groupMaxBudget,
    transportPreference: groupTrip.transportPreference || 'recommend',
    journeyType: groupTrip.journeyType || 'round_trip',
    includeIntercityInBudget: Boolean(groupTrip.includeIntercityInBudget)
  });

  const allocation = journeyRes.availableDestinationBudget
    ? allocateAdaptiveBudget({
        preferredTier: groupTrip.budget || 'moderate',
        maxBudget: journeyRes.availableDestinationBudget,
        travelerCount: memberCount,
        duration: groupTrip.duration,
        currency: currCode
      })
    : null;

  // Deterministic baseline synthesis for guaranteed fallback
  const synth = synthesizeItinerary({
    source: groupTrip.source || null,
    destination: geo.normalized,
    duration: groupTrip.duration,
    budget: groupTrip.budget || 'moderate',
    travelers: 'friends',
    travelerCount: memberCount,
    interests: aggregatedInterests.length > 0 ? aggregatedInterests : ['Sightseeing', 'Culture'],
    currency: currCode,
    maxBudget: groupMaxBudget,
    transportPreference: groupTrip.transportPreference || 'recommend',
    journeyType: groupTrip.journeyType || 'round_trip',
    includeIntercityInBudget: Boolean(groupTrip.includeIntercityInBudget),
    weatherSnapshot,
    adaptiveAllocation: allocation,
    journeyContext: journeyRes.journeyContext,
    dateMode: groupTrip.dateMode,
    startDate: groupTrip.startDate,
    endDate: groupTrip.endDate
  });

  let recommendedRaw = synth.strictPlan;
  let compromiseRaw = null;
  let splitUpOptions = [];
  let meetingPoints = ['Central city square or hotel lobby for morning & evening group regrouping.'];
  let generationSource = 'procedural-fallback';

  if (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim() !== '') {
    try {
      const prompt = `You are a collaborative group travel planner. Create TWO ${groupTrip.duration}-day group itinerary proposals ("recommended" and "compromise") for:
- Destination: ${geo.normalized} (${geo.country})
- Group size: ${memberCount} members
- Shared Interests: ${aggregatedInterests.join(', ') || 'General Sightseeing'}
- Individual Must-Visit Requests: ${allMustVisit.join(', ') || 'None specified'}
- Dietary Restrictions: ${allDietary.join(', ') || 'None'}
- Pace Preferences: ${paces.join(', ')}
- Currency: ${currCode} (${currSym})
${groupMaxBudget ? `- Authoritative Group Budget Ceiling: ${currSym}${groupMaxBudget}` : ''}

Output raw JSON only:
{
  "recommended": {
    "summary": "2 sentence group overview",
    "itinerary": [{ "day": 1, "title": "Highlight", "activities": [{ "time": "Morning", "title": "Name", "description": "Short desc", "location": "Area", "estimatedCost": "${currSym}100", "tips": "Tip" }] }]
  },
  "compromise": {
    "summary": "2 sentence alternative balancing pace/must-visit conflicts",
    "itinerary": [{ "day": 1, "title": "Highlight", "activities": [{ "time": "Morning", "title": "Name", "description": "Short desc", "location": "Area", "estimatedCost": "${currSym}0", "tips": "Tip" }] }]
  },
  "splitUpOptions": [{ "day": 1, "slot": "Afternoon", "optionA": "Relaxed option", "optionB": "Active option", "regroupPoint": "Central public landmark" }],
  "meetingPoints": ["Shared morning departure point in main district"]
}`;
      const groqRes = await callGroqChat({
        messages: [
          { role: 'system', content: 'Output strictly valid JSON. Do not invent precise transit times or guarantee attraction availability.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.3,
        maxTokens: 3200
      });
      if (Array.isArray(groqRes.parsed?.recommended?.itinerary) && groqRes.parsed.recommended.itinerary.length === groupTrip.duration) {
        recommendedRaw = {
          ...recommendedRaw,
          summary: groqRes.parsed.recommended.summary || recommendedRaw.summary,
          itinerary: groqRes.parsed.recommended.itinerary
        };
        if (Array.isArray(groqRes.parsed?.compromise?.itinerary) && groqRes.parsed.compromise.itinerary.length === groupTrip.duration) {
          compromiseRaw = {
            ...recommendedRaw,
            summary: groqRes.parsed.compromise.summary || 'Balanced compromise itinerary.',
            itinerary: groqRes.parsed.compromise.itinerary
          };
        }
        if (Array.isArray(groqRes.parsed?.splitUpOptions)) {
          splitUpOptions = groqRes.parsed.splitUpOptions.slice(0, 4);
        }
        if (Array.isArray(groqRes.parsed?.meetingPoints) && groqRes.parsed.meetingPoints.length > 0) {
          meetingPoints = groqRes.parsed.meetingPoints.slice(0, 4);
        }
        generationSource = 'groq-standard';
      }
    } catch {
      // Fall back cleanly to deterministic synthesis
    }
  }

  if (!compromiseRaw) {
    // Deterministic compromise: lighter pace (keep Morning & Evening core sights, afternoon leisure)
    compromiseRaw = {
      ...recommendedRaw,
      summary: `A balanced compromise itinerary for ${memberCount} travelers in ${geo.normalized}, pairing shared highlights with flexible afternoon regrouping.`,
      itinerary: recommendedRaw.itinerary.map((d) => ({
        ...d,
        activities: d.activities.map((a) =>
          a.time === 'Afternoon'
            ? {
                ...a,
                title: `Flexible Group Split-Up / Leisure (${geo.normalized})`,
                description: 'Relaxed members can rest or enjoy cafes while active members explore nearby sights before evening regrouping.',
                estimatedCost: 'Free',
                tips: 'Regroup at a shared central landmark before evening.'
              }
            : a
        )
      }))
    };
  }

  const buildValidatedProposal = (rawProposal, key) => {
    const estCost = validateAndOptimizeBudget({
      plan: { itinerary: rawProposal.itinerary, destination: geo.normalized },
      tier: groupTrip.budget || 'moderate',
      maxBudget: journeyRes.availableDestinationBudget,
      travelerCount: memberCount,
      duration: groupTrip.duration,
      currency: currCode,
      allocation,
      journeyContext: journeyRes.journeyContext,
      destination: geo.normalized
    });
    const finalized = finalizeItinerary({
      itinerary: rawProposal.itinerary,
      summary: rawProposal.summary,
      destination: geo.normalized,
      duration: groupTrip.duration,
      travelers: 'friends',
      travelerCount: memberCount,
      preferredTier: groupTrip.budget || 'moderate',
      weatherSnapshot
    });
    const budgetAllocation = calculateGroupMemberAllocations({
      members,
      estimatedCost: estCost,
      currency: currCode
    });
    const fairness = calculateGroupFairness({
      members,
      itinerary: finalized.itinerary,
      allocationResult: budgetAllocation
    });
    const accommodationRecommendations = buildAccommodationRecommendations({
      destination: geo.normalized,
      country: geo.country,
      planType: 'strict',
      preferredTier: groupTrip.budget || 'moderate',
      estimatedCost: estCost,
      travelerCount: memberCount,
      travelers: 'friends',
      duration: groupTrip.duration,
      currency: currCode,
      dateMode: groupTrip.dateMode,
      startDate: groupTrip.startDate,
      endDate: groupTrip.endDate,
      itinerary: finalized.itinerary
    });
    return {
      key,
      generationSource,
      summary: finalized.summary,
      itinerary: finalized.itinerary,
      estimatedCost: estCost,
      budgetAllocation,
      fairness,
      accommodationRecommendations,
      splitUpOptions,
      meetingPoints
    };
  };

  return {
    weatherSnapshot,
    transportEstimate: journeyRes.transportEstimate,
    recommended: buildValidatedProposal(recommendedRaw, 'recommended'),
    compromise: buildValidatedProposal(compromiseRaw, 'compromise')
  };
}

/**
 * AI-Assisted Conflict Mediation explaining satisfied, compromised, and unresolved preferences
 * without silently changing hard budget constraints.
 */
async function mediateGroupPreferences({ groupTrip, activeProposal }) {
  const fairness = activeProposal?.fairness || calculateGroupFairness({
    members: groupTrip.members,
    itinerary: activeProposal?.itinerary || [],
    allocationResult: activeProposal?.budgetAllocation
  });

  const satisfied = fairness.memberScores
    .filter((m) => m.fairnessScore >= 80 && !m.hardConstraintViolated)
    .map((m) => `${m.name} (Score ${m.fairnessScore}/100)`);
  const compromised = fairness.memberScores
    .filter((m) => m.fairnessScore < 80 && !m.hardConstraintViolated)
    .map((m) => `${m.name} (Score ${m.fairnessScore}/100: ${m.reasons.join(' ')})`);
  const unresolved = fairness.memberScores
    .filter((m) => m.hardConstraintViolated)
    .map((m) => `${m.name} (Hard budget cap violated: ${m.reasons.join(' ')})`);

  let mediatorNote = unresolved.length > 0
    ? 'Hard budget cap conflicts remain unresolved; lower the trip tier, shorten duration, or adjust individual budget caps before finalizing.'
    : 'All hard budget constraints are satisfied; optional split-up afternoon windows help balance pace differences.';

  if (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim() !== '') {
    try {
      const res = await callGroqChat({
        messages: [
          { role: 'system', content: 'You are a fair group travel mediator. Output raw JSON: { "mediatorNote": "2 concise sentences" }. Never alter budget numbers.' },
          { role: 'user', content: `Summarize mediation for ${groupTrip.destination}: Satisfied=[${satisfied.join('; ')}], Compromised=[${compromised.join('; ')}], Unresolved=[${unresolved.join('; ')}]` }
        ],
        temperature: 0.2,
        maxTokens: 300
      });
      if (res.parsed?.mediatorNote) mediatorNote = String(res.parsed.mediatorNote).slice(0, 500);
    } catch {
      // Use deterministic mediatorNote
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    satisfied,
    compromised,
    unresolved,
    mediatorNote,
    hardConstraintsPreserved: true
  };
}

module.exports = {
  FAIRNESS_WEIGHTS,
  calculateGroupMemberAllocations,
  calculateGroupFairness,
  generateGroupProposals,
  mediateGroupPreferences
};

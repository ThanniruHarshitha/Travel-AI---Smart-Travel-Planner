const crypto = require('crypto');
const { TIER_RATES, parseAndValidateCost } = require('./budgetService');
const { calculateGroupFairness } = require('./groupTripService');
const { callGroqChat } = require('./aiService');

const CANONICAL_INTEREST_MAP = {
  beaches: 'beaches', beach: 'beaches', coast: 'beaches', coastal: 'beaches',
  adventure: 'adventure', trekking: 'adventure', trek: 'adventure', hiking: 'adventure', watersports: 'adventure',
  heritage: 'heritage', history: 'heritage', historical: 'heritage', architecture: 'heritage', forts: 'heritage', museums: 'heritage',
  culture: 'culture', local: 'culture', markets: 'culture', shopping: 'culture', art: 'culture',
  spiritual: 'spiritual', spirituality: 'spiritual', temple: 'spiritual', temples: 'spiritual', pilgrimage: 'spiritual',
  nature: 'nature', mountains: 'nature', waterfalls: 'nature', wildlife: 'nature', gardens: 'nature',
  photography: 'photography', scenic: 'photography', viewpoints: 'photography',
  food: 'food', culinary: 'food', cafes: 'food', streetfood: 'food',
  relaxation: 'relaxation', wellness: 'relaxation', spa: 'relaxation', leisure: 'relaxation', rest: 'relaxation'
};

const VALID_REQUEST_TYPES = [
  'interested',
  'not_interested',
  'request_alternative',
  'prefer_rest',
  'different_pace',
  'accessibility'
];

// Configurable heuristic compatibility weights
const COMPATIBILITY_WEIGHTS = {
  interest: 0.50,
  budget: 0.20,
  pace: 0.15,
  mustVisit: 0.15
};

const PAIRWISE_COMPATIBILITY_THRESHOLD = 0.45;

function normalizeInterestList(list = []) {
  if (!Array.isArray(list)) return [];
  const out = new Set();
  for (const item of list) {
    const raw = String(item || '').trim().toLowerCase();
    if (!raw) continue;
    out.add(CANONICAL_INTEREST_MAP[raw] || raw);
  }
  return Array.from(out).sort();
}

function jaccardSimilarity(arrA = [], arrB = []) {
  const setA = new Set(arrA);
  const setB = new Set(arrB);
  if (setA.size === 0 && setB.size === 0) return 0; // Empty preferences are NOT treated as strong compatibility
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const v of setA) {
    if (setB.has(v)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

function computePairwiseCompatibility(memberA, memberB, reqA = null, reqB = null) {
  const prefsA = memberA.preferences || {};
  const prefsB = memberB.preferences || {};

  // Hard constraint checks first
  const accA = reqA?.requestType === 'accessibility';
  const accB = reqB?.requestType === 'accessibility';
  if (accA !== accB && (reqA?.requestType === 'adventure' || reqB?.requestType === 'adventure')) {
    return { compatible: false, score: 0, reason: 'Accessibility constraint incompatible with high-exertion preference.' };
  }
  if ((reqA?.requestType === 'prefer_rest' && reqB?.preferredPace === 'active') || (reqB?.requestType === 'prefer_rest' && reqA?.preferredPace === 'active')) {
    return { compatible: false, score: 0, reason: 'Rest preference incompatible with active pace.' };
  }

  const intA = normalizeInterestList([...(prefsA.interests || []), ...(reqA?.preferredInterests || [])]);
  const intB = normalizeInterestList([...(prefsB.interests || []), ...(reqB?.preferredInterests || [])]);
  const interestSimilarity = jaccardSimilarity(intA, intB);

  // Budget compatibility
  const capA = Number(prefsA.budgetCap);
  const capB = Number(prefsB.budgetCap);
  let budgetCompat = 0.5; // neutral when unspecified
  if (Number.isFinite(capA) && capA > 0 && Number.isFinite(capB) && capB > 0) {
    const ratio = Math.min(capA, capB) / Math.max(capA, capB);
    budgetCompat = ratio;
  }

  // Pace compatibility
  const paceA = reqA?.preferredPace || prefsA.pace || 'balanced';
  const paceB = reqB?.preferredPace || prefsB.pace || 'balanced';
  const paceMap = { relaxed: 0, balanced: 1, active: 2 };
  const paceDiff = Math.abs((paceMap[paceA] ?? 1) - (paceMap[paceB] ?? 1));
  const paceCompat = paceDiff === 0 ? 1 : paceDiff === 1 ? 0.5 : 0;

  // Must-visit compatibility
  const mvA = (prefsA.mustVisit || []).concat(reqA?.mustVisit || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean);
  const mvB = (prefsB.mustVisit || []).concat(reqB?.mustVisit || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean);
  const mustVisitCompat = jaccardSimilarity(mvA, mvB);

  const score = Number((
    COMPATIBILITY_WEIGHTS.interest * interestSimilarity +
    COMPATIBILITY_WEIGHTS.budget * budgetCompat +
    COMPATIBILITY_WEIGHTS.pace * paceCompat +
    COMPATIBILITY_WEIGHTS.mustVisit * mustVisitCompat
  ).toFixed(4));

  return {
    compatible: score >= PAIRWISE_COMPATIBILITY_THRESHOLD,
    score,
    breakdown: { interestSimilarity, budgetCompat, paceCompat, mustVisitCompat }
  };
}

/**
 * Deterministic Constrained Complete-Linkage Subgroup Formation:
 * Prevents transitive chaining where A~B and B~C would merge incompatible A & C.
 * A member joins a subgroup only if pairwise-compatible with EVERY existing member in that subgroup.
 * Complexity: O(N^2) for N <= 12 group members.
 */
function formDeterministicSubgroups({ members = [], changeRequests = [], targetDay = 2 }) {
  const reqByUser = new Map();
  for (const r of changeRequests) {
    if (r.status === 'pending' && Number(r.targetDay) === Number(targetDay)) {
      reqByUser.set(String(r.user), r);
    }
  }

  // Sort deterministically by userId for reproducible tie-breaking
  const sortedMembers = [...members].sort((a, b) => String(a.user).localeCompare(String(b.user)));
  const groups = [];

  for (const member of sortedMembers) {
    const uid = String(member.user);
    const req = reqByUser.get(uid) || null;
    let bestGroup = null;
    let bestAvgScore = -1;

    for (const grp of groups) {
      let allCompatible = true;
      let totalScore = 0;
      for (const existing of grp.members) {
        const res = computePairwiseCompatibility(member, existing, req, reqByUser.get(String(existing.user)) || null);
        if (!res.compatible) {
          allCompatible = false;
          break;
        }
        totalScore += res.score;
      }
      if (allCompatible && grp.members.length > 0) {
        const avg = totalScore / grp.members.length;
        if (avg > bestAvgScore) {
          bestAvgScore = avg;
          bestGroup = grp;
        }
      }
    }

    if (bestGroup) {
      bestGroup.members.push(member);
    } else {
      groups.push({ members: [member] });
    }
  }

  return groups.map((grp, idx) => {
    const combinedInterests = normalizeInterestList(
      grp.members.flatMap((m) => [
        ...(m.preferences?.interests || []),
        ...(reqByUser.get(String(m.user))?.preferredInterests || [])
      ])
    );
    const hasRestOrAccess = grp.members.some((m) => {
      const r = reqByUser.get(String(m.user));
      return r && (r.requestType === 'prefer_rest' || r.requestType === 'accessibility');
    });
    const label = hasRestOrAccess
      ? `Subgroup ${String.fromCharCode(65 + idx)}: Relaxed & Accessible`
      : combinedInterests.length > 0
      ? `Subgroup ${String.fromCharCode(65 + idx)}: ${combinedInterests.slice(0, 2).map((s) => s[0].toUpperCase() + s.slice(1)).join(' & ')}`
      : `Subgroup ${String.fromCharCode(65 + idx)}: General Exploration`;

    return {
      subgroupId: `sg_${targetDay}_${idx + 1}`,
      label,
      memberIds: grp.members.map((m) => String(m.user)),
      memberNames: grp.members.map((m) => m.name),
      interests: combinedInterests,
      hasAccessibilityOrRest: hasRestOrAccess,
      memberResponses: grp.members.map((m) => ({
        user: String(m.user),
        name: m.name,
        status: 'pending'
      }))
    };
  });
}

function buildFallbackSubgroupActivities({ destination, subgroup, currency = 'INR', tier = 'moderate' }) {
  const currCode = currency === 'USD' ? 'USD' : 'INR';
  const defaultPaid = currCode === 'USD' ? 20 : 400;
  if (subgroup.hasAccessibilityOrRest) {
    return [
      {
        id: crypto.randomUUID(),
        time: 'Afternoon',
        title: `${destination} Heritage Cafe & Accessible Promenade`,
        description: 'Low-exertion cultural stop with step-free seating and relaxed pace.',
        location: `${destination} Central Quarter`,
        estimatedCost: 'Free',
        type: 'activity'
      }
    ];
  }
  const primaryInterest = subgroup.interests[0] || 'culture';
  const titleByInterest = {
    adventure: `${destination} Scenic Trail & Outdoor Excursion`,
    heritage: `${destination} Historic Fort & Museum Walk`,
    photography: `${destination} Golden-Hour Viewpoint & Old Quarter`,
    relaxation: `${destination} Botanical Garden & Riverside Lounge`,
    beaches: `${destination} Coastal Cove & Waterfront Walk`,
    nature: `${destination} Nature Reserve & Panoramic Overlook`,
    food: `${destination} Local Culinary Market Tasting`,
    spiritual: `${destination} Heritage Temple & Courtyard Visit`
  };
  return [
    {
      id: crypto.randomUUID(),
      time: 'Afternoon',
      title: titleByInterest[primaryInterest] || `${destination} Curated ${primaryInterest} Experience`,
      description: `Tailored ${primaryInterest} activity for ${subgroup.memberNames.join(', ')} (travel time is an estimate).`,
      location: `${destination} ${primaryInterest} district`,
      estimatedCost: currCode === 'USD' ? `$${defaultPaid}` : `₹${defaultPaid}`,
      type: 'activity'
    }
  ];
}

async function generateSubgroupItineraryContent({ destination, dayPlan, subgroups, currency = 'INR', tier = 'moderate' }) {
  const allDayActs = Array.isArray(dayPlan?.activities) ? dayPlan.activities : [];
  const commonBefore = allDayActs.filter((a) => String(a.time || '').toLowerCase() === 'morning');
  const commonAfter = allDayActs.filter((a) => String(a.time || '').toLowerCase() === 'evening');
  const regroupLocation = commonAfter[0]?.location || `${destination} Central Square`;
  const regroupTime = '17:30';

  const enrichedSubgroups = [];
  for (const sg of subgroups) {
    let activities = null;
    if (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim()) {
      try {
        const res = await callGroqChat({
          messages: [
            { role: 'system', content: 'Return strict JSON {"activities":[{"title":"...","description":"...","location":"...","estimatedCost":"₹400 or Free"}]}. Only 1-2 afternoon activities in the target destination.' },
            { role: 'user', content: `Destination: ${destination}. Subgroup interests: ${sg.interests.join(', ') || 'general'}. Accessibility/rest needed: ${sg.hasAccessibilityOrRest}. Currency: ${currency}. Tier: ${tier}.` }
          ],
          temperature: 0.3,
          maxTokens: 500
        });
        const raw = res.parsed?.activities;
        if (Array.isArray(raw) && raw.length > 0) {
          activities = raw.slice(0, 2).map((a) => ({
            id: crypto.randomUUID(),
            time: 'Afternoon',
            title: String(a.title || `${destination} Activity`).slice(0, 140),
            description: String(a.description || '').slice(0, 400),
            location: String(a.location || destination).slice(0, 140),
            estimatedCost: String(a.estimatedCost || 'Free'),
            type: 'activity'
          }));
        }
      } catch {
        activities = null;
      }
    }
    if (!activities) {
      activities = buildFallbackSubgroupActivities({ destination, subgroup: sg, currency, tier });
    }
    enrichedSubgroups.push({
      ...sg,
      activities,
      regroupLocation,
      regroupTime,
      transportMode: sg.hasAccessibilityOrRest ? 'Dedicated Cab' : 'Local Cab / Auto (estimated)',
      estimatedTravelNote: 'Inter-site travel times and route feasibility are estimates.'
    });
  }

  return {
    commonBefore,
    subgroups: enrichedSubgroups,
    regroupLocation,
    regroupTime,
    commonAfter
  };
}

/**
 * Deterministic Subgroup Budget Reconciliation using integer minor units (paise/cents).
 * Enforces: Sum(MemberTotals) === GroupTotal without double-counting shared stay/meals/intercity.
 */
function reconcileSubgroupBudgets({
  groupTrip,
  proposal,
  subgroups = [],
  commonBefore = [],
  commonAfter = []
}) {
  const members = Array.isArray(groupTrip?.members) ? groupTrip.members : [];
  const count = Math.max(members.length, 1);
  const currCode = groupTrip?.currency === 'USD' ? 'USD' : 'INR';
  const tier = groupTrip?.budget || 'moderate';
  const rates = TIER_RATES[currCode]?.[tier] || TIER_RATES[currCode].moderate;
  const duration = Math.max(parseInt(groupTrip?.duration, 10) || 3, 1);
  const nights = Math.max(duration - 1, 1);
  const roomsNeeded = Math.ceil(count / 2);

  // Shared expenses in minor units (100 minor units = 1 major currency unit)
  const sharedStay = Math.round(rates.stayPerRoomNight * roomsNeeded * nights * 100);
  const sharedFood = Math.round(rates.foodPerPersonDay * count * duration * 100);
  const sharedBaseLocalTransport = Math.round(rates.transportPerGroupDay * duration * 100);
  const sharedIntercity = Math.round((Number(proposal?.estimatedCost?.intercityCost || 0)) * 100);
  const commonActivityMajor = [...commonBefore, ...commonAfter].reduce((sum, act) => {
    const p = parseAndValidateCost(act?.estimatedCost, currCode);
    return sum + (p.valid ? p.amount : 0);
  }, 0);
  const sharedCommonActivities = Math.round(commonActivityMajor * count * 100);

  const totalSharedMinor = sharedStay + sharedFood + sharedBaseLocalTransport + sharedIntercity + sharedCommonActivities;

  // Distribute totalSharedMinor deterministically across members (remainder 1 minor unit to first R members)
  const baseSharedPerMember = Math.floor(totalSharedMinor / count);
  let sharedRemainder = totalSharedMinor - baseSharedPerMember * count;

  // Subgroup-specific transport & activities (additional split-vehicle allowance per extra subgroup)
  const extraSplitTransportMajor = Math.max(subgroups.length - 1, 0) * Math.round(rates.transportPerGroupDay * 0.5);
  const subgroupCostByMember = new Map();

  subgroups.forEach((sg, idx) => {
    const sgMembers = Array.isArray(sg.memberIds) ? sg.memberIds : [];
    const sgCount = Math.max(sgMembers.length, 1);
    const sgActPerPersonMajor = (sg.activities || []).reduce((sum, act) => {
      const p = parseAndValidateCost(act?.estimatedCost, currCode);
      return sum + (p.valid ? p.amount : 0);
    }, 0);
    const sgTransportMajor = idx > 0 ? Math.round(rates.transportPerGroupDay * 0.5) : 0;
    const sgTotalMinor = Math.round((sgActPerPersonMajor * sgCount + sgTransportMajor) * 100);
    sg.subgroupTransportCost = sgTransportMajor;
    sg.subgroupActivityCost = sgActPerPersonMajor * sgCount;
    sg.estimatedTotal = Math.round(sgTotalMinor / 100);
    sg.perMemberShare = Number((sgTotalMinor / 100 / sgCount).toFixed(2));

    const baseSg = Math.floor(sgTotalMinor / sgCount);
    let sgRem = sgTotalMinor - baseSg * sgCount;
    for (const uid of sgMembers) {
      const alloc = baseSg + (sgRem > 0 ? 1 : 0);
      if (sgRem > 0) sgRem -= 1;
      subgroupCostByMember.set(String(uid), (subgroupCostByMember.get(String(uid)) || 0) + alloc);
    }
  });

  const memberTotals = [];
  let sumMinor = 0;

  for (const m of members) {
    const uid = String(m.user);
    const sharedMinor = baseSharedPerMember + (sharedRemainder > 0 ? 1 : 0);
    if (sharedRemainder > 0) sharedRemainder -= 1;
    const sgMinor = subgroupCostByMember.get(uid) || 0;
    const subtotalMinor = sharedMinor + sgMinor;
    const miscMinor = Math.round(subtotalMinor * rates.miscBufferRatio);
    const totalMinor = subtotalMinor + miscMinor;
    sumMinor += totalMinor;

    const totalMajor = Number((totalMinor / 100).toFixed(2));
    const cap = Number(m.preferences?.budgetCap);
    const hasCap = Number.isFinite(cap) && cap > 0;
    const withinCap = !hasCap || totalMajor <= cap;

    memberTotals.push({
      userId: uid,
      name: m.name,
      sharedCost: Number((sharedMinor / 100).toFixed(2)),
      subgroupCost: Number((sgMinor / 100).toFixed(2)),
      miscCost: Number((miscMinor / 100).toFixed(2)),
      total: totalMajor,
      budgetCap: hasCap ? cap : null,
      remainingBudget: hasCap ? Number((cap - totalMajor).toFixed(2)) : null,
      withinCap
    });
  }

  const groupTotal = Number((sumMinor / 100).toFixed(2));
  const allWithinCap = memberTotals.every((m) => m.withinCap);

  // Recalculate fairness using actual validated member expenses
  const fairness = calculateGroupFairness({
    members,
    itinerary: proposal?.itinerary || [],
    estimatedTotalPerPerson: memberTotals.length > 0 ? Math.max(...memberTotals.map((m) => m.total)) : 0
  });

  return {
    currency: currCode,
    groupTotal,
    extraSplitTransportMajor,
    sharedBreakdown: {
      stay: Number((sharedStay / 100).toFixed(2)),
      food: Number((sharedFood / 100).toFixed(2)),
      baseLocalTransport: Number((sharedBaseLocalTransport / 100).toFixed(2)),
      intercity: Number((sharedIntercity / 100).toFixed(2)),
      commonActivities: Number((sharedCommonActivities / 100).toFixed(2))
    },
    memberTotals,
    allWithinCap,
    fairness
  };
}

module.exports = {
  VALID_REQUEST_TYPES,
  COMPATIBILITY_WEIGHTS,
  PAIRWISE_COMPATIBILITY_THRESHOLD,
  normalizeInterestList,
  jaccardSimilarity,
  computePairwiseCompatibility,
  formDeterministicSubgroups,
  buildFallbackSubgroupActivities,
  generateSubgroupItineraryContent,
  reconcileSubgroupBudgets
};

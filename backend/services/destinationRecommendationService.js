/**
 * Budget-Aware Destination Recommendation Service (Stage 7.3)
 *
 * Scoring Model (0-100):
 *   Score = 0.40 * BudgetFitScore + 0.30 * InterestMatchScore + 0.15 * SeasonalSuitabilityScore + 0.15 * DurationAccessibilityScore
 * Tie-breaker: lower estimatedTotal first, then alphabetical by destination name.
 * All financial feasibility checks use budgetService.js and intercityTransportService.js.
 */

const { allocateAdaptiveBudget, resolveJourneyBudgetContextAsync, formatCost } = require('./budgetService');
const { SEASONAL_CLIMATE } = require('./weatherService');

const CURATED_DESTINATIONS = [
  { name: 'Goa', region: 'West Coast, India', country: 'India', interests: ['Beaches', 'Nightlife', 'Culture', 'Food', 'Relaxation'], idealDays: [3, 6], climate: 'tropical', peakMonths: [10, 11, 12, 1, 2, 3], image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3c/Palolem_Beach%2C_Goa.jpg/640px-Palolem_Beach%2C_Goa.jpg', summary: 'Coastal forts, Portuguese heritage in Panaji, and North/South Goa beaches.' },
  { name: 'Jaipur', region: 'Rajasthan, India', country: 'India', interests: ['Heritage', 'Culture', 'Photography', 'Food', 'Shopping'], idealDays: [2, 5], climate: 'warm', peakMonths: [10, 11, 12, 1, 2, 3], image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/41/East_facade_Hawa_Mahal_Jaipur_from_ground_level_%28July_2022%29_-_img_01.jpg/640px-East_facade_Hawa_Mahal_Jaipur_from_ground_level_%28July_2022%29_-_img_01.jpg', summary: 'Pink City forts, royal palaces, stepwells, and vibrant traditional bazaars.' },
  { name: 'Manali', region: 'Himachal Pradesh, India', country: 'India', interests: ['Nature', 'Adventure', 'Mountains', 'Trekking', 'Relaxation'], idealDays: [3, 7], climate: 'cool', peakMonths: [3, 4, 5, 6, 10, 11, 12, 1], image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/03/Manali_City.jpg/640px-Manali_City.jpg', summary: 'Cedar forests, Himalayan valley views, Solang adventure sports, and hot springs.' },
  { name: 'Varanasi', region: 'Uttar Pradesh, India', country: 'India', interests: ['Culture', 'Spiritual', 'Heritage', 'Food', 'Photography'], idealDays: [2, 4], climate: 'warm', peakMonths: [10, 11, 12, 1, 2, 3], image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0e/Varanasi_ghats_at_dawn.jpg/640px-Varanasi_ghats_at_dawn.jpg', summary: 'Ancient riverfront ghats, evening Ganga Aarti, and Sarnath heritage.' },
  { name: 'Srisailam', region: 'Andhra Pradesh, India', country: 'India', interests: ['Spiritual', 'Nature', 'Culture'], idealDays: [1, 3], climate: 'moderate', peakMonths: [9, 10, 11, 12, 1, 2], image: null, summary: 'Nallamala forest hills, Mallikarjuna temple town, and Krishna river reservoir views.' },
  { name: 'Tirupati', region: 'Andhra Pradesh, India', country: 'India', interests: ['Spiritual', 'Culture', 'Heritage'], idealDays: [2, 4], climate: 'warm', peakMonths: [9, 10, 11, 12, 1, 2], image: null, summary: 'Renowned pilgrimage center nestled in the Tirumala hills with nearby waterfalls.' },
  { name: 'Kerala', region: 'South India', country: 'India', interests: ['Nature', 'Culture', 'Relaxation', 'Food'], idealDays: [4, 8], climate: 'tropical', peakMonths: [9, 10, 11, 12, 1, 2, 3], image: null, summary: 'Fort Kochi heritage, misty Munnar tea hills, and tranquil Alleppey backwaters.' },
  { name: 'Udaipur', region: 'Rajasthan, India', country: 'India', interests: ['Heritage', 'Culture', 'Romance', 'Photography'], idealDays: [2, 5], climate: 'warm', peakMonths: [10, 11, 12, 1, 2, 3], image: null, summary: 'City of Lakes with Aravalli hill vistas, lakeside ghats, and royal architecture.' },
  { name: 'Ladakh', region: 'Trans-Himalaya, India', country: 'India', interests: ['Adventure', 'Nature', 'Mountains', 'Photography'], idealDays: [5, 10], climate: 'cool', peakMonths: [5, 6, 7, 8, 9], image: null, summary: 'High-altitude passes, Buddhist monasteries, and alpine lakes.' },
  { name: 'Paris', region: 'Ile-de-France, France', country: 'France', interests: ['Culture', 'Heritage', 'Food', 'Art', 'Romance'], idealDays: [4, 8], climate: 'cool', peakMonths: [4, 5, 6, 9, 10], image: null, summary: 'World-class museums, Seine river walks, historic neighborhoods, and patisseries.' },
  { name: 'Singapore', region: 'Southeast Asia', country: 'Singapore', interests: ['Food', 'Culture', 'Urban', 'Family', 'Shopping'], idealDays: [3, 6], climate: 'tropical', peakMonths: [1, 2, 3, 6, 7, 8], image: null, summary: 'Futuristic gardens, multicultural hawker centers, and walkable transit.' }
];

function getMonthNumber(travelMonth, startDate) {
  if (typeof travelMonth === 'string' && /^\d{4}-\d{2}/.test(travelMonth)) {
    return parseInt(travelMonth.split('-')[1], 10);
  }
  if (typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(startDate)) {
    return parseInt(startDate.split('-')[1], 10);
  }
  return null;
}

async function recommendDestinations({
  source = null,
  maxBudget = null,
  currency = 'INR',
  duration = 3,
  travelerCount = 1,
  travelers = 'solo',
  interests = [],
  dateMode = 'undecided',
  startDate = null,
  travelMonth = null,
  preferredClimate = 'any',
  transportPreference = 'recommend',
  includeIntercityInBudget = false
} = {}) {
  const currCode = currency === 'USD' ? 'USD' : 'INR';
  const days = Math.min(Math.max(parseInt(duration, 10) || 3, 1), 14);
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const parsedMaxBudget = Number.isFinite(Number(maxBudget)) && Number(maxBudget) > 0 ? Number(maxBudget) : null;
  const userInterests = (Array.isArray(interests) ? interests : []).map((s) => String(s).trim().toLowerCase()).filter(Boolean);
  const targetMonth = getMonthNumber(travelMonth, startDate);

  const evaluated = [];

  for (const dest of CURATED_DESTINATIONS) {
    // Skip international destinations if user is doing domestic surface travel from India with tight budget? No, evaluate deterministically!
    const journeyRes = await resolveJourneyBudgetContextAsync({
      source: source && String(source).trim() ? String(source).trim() : null,
      destination: dest.name,
      travelerCount: count,
      duration: days,
      preferredTier: 'moderate',
      currency: currCode,
      maxBudget: parsedMaxBudget,
      transportPreference,
      journeyType: 'round_trip',
      includeIntercityInBudget: Boolean(includeIntercityInBudget)
    });

    if (Boolean(includeIntercityInBudget) && journeyRes.journeyValidationFailed) {
      evaluated.push({
        destination: dest.name,
        region: dest.region,
        country: dest.country,
        summary: dest.summary,
        interests: dest.interests,
        suggestedDuration: `${dest.idealDays[0]}–${dest.idealDays[1]} days`,
        image: dest.image,
        feasible: false,
        budgetCompatibility: 'exceeds_budget',
        estimatedMin: null,
        estimatedMax: null,
        estimatedJourneyCost: journeyRes.journeyContext?.reservedJourneyCost ?? null,
        currency: currCode,
        score: 0,
        reason: journeyRes.reason || 'Exceeds budget or route unsupported.',
        limitations: ['Curated destination set does not cover every city; financial check failed for this route/budget.']
      });
      continue;
    }

    const destBudgetCeiling = journeyRes.availableDestinationBudget ?? parsedMaxBudget;
    const alloc = allocateAdaptiveBudget({
      preferredTier: 'moderate',
      maxBudget: destBudgetCeiling,
      travelerCount: count,
      duration: days,
      currency: currCode
    });

    const reservedJourney = Boolean(includeIntercityInBudget) ? (journeyRes.journeyContext?.reservedJourneyCost || 0) : 0;
    const destEstimatedMax = alloc.feasible
      ? (alloc.estimatedMinimumTotal || alloc.minimumFeasibleCost)
      : alloc.minimumFeasibleCost;
    const totalEstimatedMax = reservedJourney + destEstimatedMax;
    const totalEstimatedMin = Math.round(totalEstimatedMax * 0.9);

    const isFeasible = parsedMaxBudget === null
      ? true
      : totalEstimatedMax <= parsedMaxBudget && alloc.feasible;

    // 1. BudgetFitScore (0-100)
    let budgetScore = 85;
    if (parsedMaxBudget !== null) {
      if (isFeasible) {
        const headroom = (parsedMaxBudget - totalEstimatedMax) / parsedMaxBudget;
        budgetScore = Math.min(100, Math.round(75 + headroom * 25));
      } else {
        budgetScore = Math.max(0, Math.round(40 - ((totalEstimatedMax - parsedMaxBudget) / parsedMaxBudget) * 50));
      }
    }

    // 2. InterestMatchScore (0-100)
    let interestScore = 75;
    if (userInterests.length > 0) {
      const destLower = dest.interests.map((x) => x.toLowerCase());
      const matched = userInterests.filter((ui) => destLower.some((di) => di.includes(ui) || ui.includes(di)));
      interestScore = Math.round((matched.length / userInterests.length) * 100);
    }

    // 3. SeasonalSuitabilityScore (0-100)
    let seasonalScore = 80;
    let seasonalNote = 'Suitable across most seasons; verify local weather closer to departure.';
    if (targetMonth) {
      if (dest.peakMonths.includes(targetMonth)) {
        seasonalScore = 100;
        seasonalNote = 'Peak/favorable travel season for your selected dates.';
      } else {
        seasonalScore = 55;
        seasonalNote = 'Off-peak or transitional season; check rainfall/temperature advisories.';
      }
    }
    if (preferredClimate && preferredClimate !== 'any' && dest.climate !== preferredClimate) {
      seasonalScore = Math.max(30, seasonalScore - 25);
    }

    // 4. DurationAccessibilityScore (0-100)
    const [minD, maxD] = dest.idealDays;
    const durationScore = days >= minD && days <= maxD ? 100 : Math.max(45, 100 - Math.min(Math.abs(days - minD), Math.abs(days - maxD)) * 20);

    const totalScore = Math.round(
      0.40 * budgetScore +
      0.30 * interestScore +
      0.15 * seasonalScore +
      0.15 * durationScore
    );

    const matchedInterests = userInterests.length > 0
      ? dest.interests.filter((di) => userInterests.some((ui) => di.toLowerCase().includes(ui) || ui.includes(di.toLowerCase())))
      : dest.interests.slice(0, 3);

    evaluated.push({
      destination: dest.name,
      region: dest.region,
      country: dest.country,
      summary: dest.summary,
      interests: dest.interests,
      matchedInterests,
      suggestedDuration: `${minD}–${maxD} days`,
      image: dest.image,
      feasible: isFeasible,
      budgetCompatibility: isFeasible ? 'within_budget' : 'exceeds_budget',
      estimatedMin: totalEstimatedMin,
      estimatedMax: totalEstimatedMax,
      estimatedJourneyCost: journeyRes.transportEstimate?.referenceEstimate ?? reservedJourney,
      currency: currCode,
      score: totalScore,
      scoreBreakdown: { budgetScore, interestScore, seasonalScore, durationScore },
      seasonalSuitability: seasonalNote,
      reason: isFeasible
        ? `${dest.summary} Fits ${formatCost(totalEstimatedMax, currCode)} estimated total.${matchedInterests.length ? ` Matches: ${matchedInterests.join(', ')}.` : ''}`
        : `Minimum estimated cost (${formatCost(totalEstimatedMax, currCode)}) exceeds your ${formatCost(parsedMaxBudget, currCode)} budget ceiling.`,
      limitations: [
        'Evaluated against TravelAI curated destinations; estimates are planning baselines, not confirmed bookings.'
      ]
    });
  }

  evaluated.sort((a, b) => {
    if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    const costA = a.estimatedMax ?? Number.MAX_SAFE_INTEGER;
    const costB = b.estimatedMax ?? Number.MAX_SAFE_INTEGER;
    if (costA !== costB) return costA - costB;
    return a.destination.localeCompare(b.destination);
  });

  return {
    scoringModel: 'Score = 0.40 * BudgetFit + 0.30 * InterestMatch + 0.15 * SeasonalSuitability + 0.15 * DurationAccessibility',
    disclaimer: 'Curated destination pool is representative and does not include every possible destination worldwide. All costs are planning estimates.',
    feasibleCount: evaluated.filter((d) => d.feasible).length,
    recommendations: evaluated
  };
}

module.exports = {
  CURATED_DESTINATIONS,
  recommendDestinations
};

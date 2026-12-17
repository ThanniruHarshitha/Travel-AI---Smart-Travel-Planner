/**
 * Budget-Aware Destination Recommendation Service (Stage 8.10.1)
 *
 * Scoring Model (0-100):
 *   Score = 0.40 * BudgetFitScore + 0.30 * InterestMatchScore + 0.15 * SeasonalSuitabilityScore + 0.15 * DurationAccessibilityScore
 * Tie-breaker: feasible first, higher score, lower estimatedMax, then alphabetical.
 *
 * Cost Profile Note:
 *   Uses budgetService.js authoritative base rates adjusted by documented destination cost-of-living
 *   multipliers (heuristic planning baselines, NOT live market prices).
 */

const { allocateAdaptiveBudget, resolveJourneyBudgetContextAsync, formatCost } = require('./budgetService');

const CURATED_DESTINATIONS = [
  { name: 'Goa', region: 'West Coast, India', country: 'India', costMultiplier: 1.15, costNote: 'Coastal tourism hub; moderate stays and scooter/cab transit', interests: ['Beaches', 'Nightlife', 'Culture', 'Food', 'Relaxation'], idealDays: [3, 6], climate: 'tropical', peakMonths: [10, 11, 12, 1, 2, 3], image: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=900&q=80', imageAttribution: 'Unsplash', summary: 'Coastal forts, Portuguese heritage in Panaji, and North/South Goa beaches.' },
  { name: 'Jaipur', region: 'Rajasthan, India', country: 'India', costMultiplier: 0.95, costNote: 'Heritage city with wide budget-to-boutique stay range', interests: ['Heritage', 'Culture', 'Photography', 'Food', 'Shopping'], idealDays: [2, 5], climate: 'warm', peakMonths: [10, 11, 12, 1, 2, 3], image: 'https://images.unsplash.com/photo-1477587458883-47145ed94245?auto=format&fit=crop&w=900&q=80', imageAttribution: 'Unsplash', summary: 'Pink City forts, royal palaces, stepwells, and vibrant traditional bazaars.' },
  { name: 'Manali', region: 'Himachal Pradesh, India', country: 'India', costMultiplier: 1.10, costNote: 'Hill station; valley transfers and seasonal mountain rates', interests: ['Nature', 'Adventure', 'Mountains', 'Trekking', 'Relaxation'], idealDays: [3, 7], climate: 'cool', peakMonths: [3, 4, 5, 6, 10, 11, 12, 1], image: 'https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?auto=format&fit=crop&w=900&q=80', imageAttribution: 'Unsplash', summary: 'Cedar forests, Himalayan valley views, Solang adventure sports, and hot springs.' },
  { name: 'Varanasi', region: 'Uttar Pradesh, India', country: 'India', costMultiplier: 0.85, costNote: 'Economical ghat-side guesthouses and local transit', interests: ['Culture', 'Spiritual', 'Heritage', 'Food', 'Photography'], idealDays: [2, 4], climate: 'warm', peakMonths: [10, 11, 12, 1, 2, 3], image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ad/Dasaswamedh_ghat-varanasi_india-andres_larin.jpg/960px-Dasaswamedh_ghat-varanasi_india-andres_larin.jpg', imageAttribution: 'Wikimedia Commons (CC BY-SA 4.0)', summary: 'Ancient riverfront ghats, evening Ganga Aarti, and Sarnath heritage.' },
  { name: 'Srisailam', region: 'Andhra Pradesh, India', country: 'India', costMultiplier: 0.72, costNote: 'Economical pilgrimage town with low local stay and food costs', interests: ['Spiritual', 'Nature', 'Culture'], idealDays: [1, 3], climate: 'moderate', peakMonths: [9, 10, 11, 12, 1, 2], image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c0/Srisailam.jpg/500px-Srisailam.jpg', imageAttribution: 'Wikimedia Commons (CC BY-SA)', summary: 'Nallamala forest hills, Mallikarjuna temple town, and Krishna river reservoir views.' },
  { name: 'Tirupati', region: 'Andhra Pradesh, India', country: 'India', costMultiplier: 0.80, costNote: 'Affordable pilgrimage accommodation and local bus transit', interests: ['Spiritual', 'Culture', 'Heritage'], idealDays: [2, 4], climate: 'warm', peakMonths: [9, 10, 11, 12, 1, 2], image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4e/Tirumala_090615.jpg/500px-Tirumala_090615.jpg', imageAttribution: 'Wikimedia Commons (CC BY-SA)', summary: 'Renowned pilgrimage center nestled in the Tirumala hills with nearby waterfalls.' },
  { name: 'Kerala', region: 'South India', country: 'India', costMultiplier: 1.18, costNote: 'Multi-hub circuit (Kochi/Munnar/Alleppey) with higher local transfers', interests: ['Nature', 'Culture', 'Relaxation', 'Food'], idealDays: [4, 8], climate: 'tropical', peakMonths: [9, 10, 11, 12, 1, 2, 3], image: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=900&q=80', imageAttribution: 'Unsplash', summary: 'Fort Kochi heritage, misty Munnar tea hills, and tranquil Alleppey backwaters.' },
  { name: 'Udaipur', region: 'Rajasthan, India', country: 'India', costMultiplier: 1.05, costNote: 'Lakefront heritage stays and palace entry fees', interests: ['Heritage', 'Culture', 'Romance', 'Photography'], idealDays: [2, 5], climate: 'warm', peakMonths: [10, 11, 12, 1, 2, 3], image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Evening_view%2C_City_Palace%2C_Udaipur.jpg/960px-Evening_view%2C_City_Palace%2C_Udaipur.jpg', imageAttribution: 'Wikimedia Commons (CC BY-SA 2.0)', summary: 'City of Lakes with Aravalli hill vistas, lakeside ghats, and royal architecture.' },
  { name: 'Ladakh', region: 'Trans-Himalaya, India', country: 'India', costMultiplier: 1.38, costNote: 'Remote high-altitude region with higher SUV/cab and supply costs', interests: ['Adventure', 'Nature', 'Mountains', 'Photography'], idealDays: [5, 10], climate: 'cool', peakMonths: [5, 6, 7, 8, 9], image: 'https://images.unsplash.com/photo-1581793745862-99fde7fa73d2?auto=format&fit=crop&w=900&q=80', imageAttribution: 'Unsplash', summary: 'High-altitude passes, Buddhist monasteries, and alpine lakes.' },
  { name: 'Paris', region: 'Ile-de-France, France', country: 'France', costMultiplier: 3.40, costNote: 'International European hub; significantly higher lodging, dining, and attraction costs', interests: ['Culture', 'Heritage', 'Food', 'Art', 'Romance'], idealDays: [4, 8], climate: 'cool', peakMonths: [4, 5, 6, 9, 10], image: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=900&q=80', imageAttribution: 'Unsplash', summary: 'World-class museums, Seine river walks, historic neighborhoods, and patisseries.' },
  { name: 'Singapore', region: 'Southeast Asia', country: 'Singapore', costMultiplier: 2.95, costNote: 'International city-state; higher hotel tariffs and paid attractions', interests: ['Food', 'Culture', 'Urban', 'Family', 'Shopping'], idealDays: [3, 6], climate: 'tropical', peakMonths: [1, 2, 3, 6, 7, 8], image: 'https://images.unsplash.com/photo-1525625293386-3f8f99389edd?auto=format&fit=crop&w=900&q=80', imageAttribution: 'Unsplash', summary: 'Futuristic gardens, multicultural hawker centers, and walkable transit.' }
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
  journeyType = 'round_trip',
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
    const cleanSource = source && String(source).trim() ? String(source).trim() : null;
    const journeyRes = await resolveJourneyBudgetContextAsync({
      source: cleanSource,
      destination: dest.name,
      travelerCount: count,
      duration: days,
      preferredTier: 'moderate',
      currency: currCode,
      maxBudget: parsedMaxBudget,
      transportPreference,
      journeyType: journeyType === 'one_way' ? 'one_way' : 'round_trip',
      includeIntercityInBudget: Boolean(includeIntercityInBudget)
    });

    const excludedIntercityRef = journeyRes.transportEstimate?.referenceEstimate ?? null;
    const transportUnsupported = Boolean(journeyRes.transportEstimate?.status === 'unsupported_route' || journeyRes.transportEstimate?.status === 'invalid_route');

    if (Boolean(includeIntercityInBudget) && journeyRes.journeyValidationFailed) {
      evaluated.push({
        destination: dest.name,
        region: dest.region,
        country: dest.country,
        summary: dest.summary,
        interests: dest.interests,
        suggestedDuration: `${dest.idealDays[0]}–${dest.idealDays[1]} days`,
        image: dest.image,
        imageAttribution: dest.imageAttribution,
        isRepresentativeImage: Boolean(dest.image),
        feasible: false,
        budgetCompatibility: 'exceeds_budget',
        budgetScope: 'complete_journey',
        minimumFeasibleDestinationCost: null,
        recommendedDestinationCost: null,
        estimatedMin: null,
        estimatedMax: null,
        estimatedJourneyCost: excludedIntercityRef,
        excludedIntercityCost: null,
        currency: currCode,
        score: 0,
        costNote: dest.costNote,
        reason: journeyRes.reason || 'Exceeds budget or route unsupported for selected transport mode.',
        limitations: ['Curated destination set does not cover every city; route/budget validation failed.']
      });
      continue;
    }

    // Authoritative baseline moderate & floor allocation from budgetService.js
    const baseAlloc = allocateAdaptiveBudget({
      preferredTier: 'moderate',
      maxBudget: null,
      travelerCount: count,
      duration: days,
      currency: currCode
    });

    // Scale destination local costs by documented destination multiplier (heuristic planning baseline)
    const mult = dest.costMultiplier || 1.0;
    const minDestCost = Math.round(baseAlloc.minimumFeasibleCost * mult);
    const moderateRecommendedDest = Math.round(
      (baseAlloc.components.stay + baseAlloc.components.food + baseAlloc.components.transport + (currCode === 'USD' ? 25 * days : 600 * days)) *
      1.05 *
      mult
    );

    const reservedJourney = Boolean(includeIntercityInBudget) ? (journeyRes.journeyContext?.reservedJourneyCost || 0) : 0;
    const totalMinFeasible = reservedJourney + minDestCost;
    const totalRecommended = reservedJourney + moderateRecommendedDest;

    const isFeasible = parsedMaxBudget === null
      ? !transportUnsupported || !includeIntercityInBudget
      : totalMinFeasible <= parsedMaxBudget && (!includeIntercityInBudget || !transportUnsupported);

    // 1. BudgetFitScore (0-100)
    let budgetScore = 85;
    if (parsedMaxBudget !== null) {
      if (isFeasible) {
        const refCost = totalRecommended <= parsedMaxBudget ? totalRecommended : totalMinFeasible;
        const headroom = (parsedMaxBudget - refCost) / parsedMaxBudget;
        budgetScore = totalRecommended <= parsedMaxBudget
          ? Math.min(100, Math.round(80 + headroom * 20))
          : Math.min(78, Math.round(62 + headroom * 16));
      } else {
        budgetScore = Math.max(0, Math.round(35 - ((totalMinFeasible - parsedMaxBudget) / parsedMaxBudget) * 50));
      }
    }

    // 2. InterestMatchScore (0-100)
    let interestScore = 75;
    if (userInterests.length > 0) {
      const destLower = dest.interests.map((x) => x.toLowerCase());
      const matched = userInterests.filter((ui) => destLower.some((di) => di.includes(ui) || ui.includes(di)));
      interestScore = Math.round((matched.length / userInterests.length) * 100);
    }

    // 3. SeasonalSuitabilityScore (0-100) - heuristic seasonal suitability only, never future live weather
    let seasonalScore = 78;
    let seasonalNote = 'Suitable across most seasons; verify actual weather forecasts within 5 days of travel.';
    if (targetMonth) {
      if (dest.peakMonths.includes(targetMonth)) {
        seasonalScore = 100;
        seasonalNote = 'Historically favorable season for this month (seasonal estimate, not a live forecast).';
      } else {
        seasonalScore = 45;
        seasonalNote = 'Off-peak or monsoon/extreme season for this month (seasonal estimate, not a live forecast).';
      }
    }
    if (preferredClimate && preferredClimate !== 'any' && dest.climate !== preferredClimate) {
      seasonalScore = Math.max(25, seasonalScore - 25);
    }

    // 4. DurationAccessibilityScore (0-100) - penalize duration mismatch explicitly
    const [minD, maxD] = dest.idealDays;
    let durationScore = 100;
    let durationNote = `Well-suited for ${days}-day trip (ideal ${minD}–${maxD} days).`;
    if (days < minD || days > maxD) {
      const gap = days < minD ? minD - days : days - maxD;
      durationScore = Math.max(25, 100 - gap * 25);
      durationNote = days < minD
        ? `Short duration warning: ${days} days is shorter than the typical ${minD}–${maxD} day recommendation.`
        : `Extended duration note: ${days} days exceeds typical ${minD}–${maxD} day pace.`;
    }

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
      imageAttribution: dest.imageAttribution,
      isRepresentativeImage: Boolean(dest.image),
      feasible: isFeasible,
      budgetCompatibility: !isFeasible
        ? 'exceeds_budget'
        : totalRecommended <= (parsedMaxBudget || Infinity)
        ? 'within_recommended_budget'
        : 'tight_floor_feasible',
      budgetScope: includeIntercityInBudget ? 'complete_journey' : 'destination_only',
      costMultiplier: mult,
      costNote: dest.costNote,
      minimumFeasibleCost: totalMinFeasible,
      recommendedPlanningEstimate: totalRecommended,
      estimatedMin: totalMinFeasible,
      estimatedMax: totalRecommended,
      estimatedJourneyCost: includeIntercityInBudget ? reservedJourney : 0,
      excludedIntercityCost: !includeIntercityInBudget ? excludedIntercityRef : null,
      currency: currCode,
      score: totalScore,
      scoreBreakdown: { budgetScore, interestScore, seasonalScore, durationScore },
      seasonalSuitability: seasonalNote,
      durationNote,
      reason: isFeasible
        ? `${dest.summary} Planning range: ${formatCost(totalMinFeasible, currCode)} (tight floor) to ${formatCost(totalRecommended, currCode)} (moderate baseline).${matchedInterests.length ? ` Matches: ${matchedInterests.join(', ')}.` : ''}`
        : `Minimum feasible estimate (${formatCost(totalMinFeasible, currCode)}) exceeds your ${formatCost(parsedMaxBudget, currCode)} budget ceiling.`,
      limitations: [
        `Heuristic destination multiplier (${mult}x) applied to TravelAI base rates; not live market prices.`,
        ...(dest.country !== 'India' && cleanSource ? ['International routes require flight transit; overland estimates are unsupported.'] : [])
      ]
    });
  }

  evaluated.sort((a, b) => {
    if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    const costA = a.estimatedMin ?? Number.MAX_SAFE_INTEGER;
    const costB = b.estimatedMin ?? Number.MAX_SAFE_INTEGER;
    if (costA !== costB) return costA - costB;
    return a.destination.localeCompare(b.destination);
  });

  return {
    scoringModel: 'Score = 0.40 * BudgetFit + 0.30 * InterestMatch + 0.15 * SeasonalSuitability + 0.15 * DurationAccessibility',
    disclaimer: 'Curated destination pool (11 destinations) uses heuristic regional cost multipliers on TravelAI base rates, not live market fares.',
    feasibleCount: evaluated.filter((d) => d.feasible).length,
    recommendations: evaluated
  };
}

module.exports = {
  CURATED_DESTINATIONS,
  recommendDestinations
};

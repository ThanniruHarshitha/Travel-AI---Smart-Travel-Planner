const crypto = require('crypto');
const { callGroqChat } = require('./aiService');
const {
  calculateBudgetOnly,
  buildAllocationFromEffectiveChoices,
  resolveJourneyBudgetContextAsync
} = require('./budgetService');
const { getDestinationWeather } = require('./weatherService');
const { finalizeItinerary } = require('./itineraryFinalizer');
const { buildAccommodationRecommendations } = require('./accommodationService');
const { generatePackingChecklist } = require('./packingService');

/**
 * Conservatively classifies an activity's exposure without inventing unverified facts.
 */
function classifyActivityExposure(activity = {}) {
  const text = `${activity.title || ''} ${activity.description || ''} ${activity.location || ''}`.toLowerCase();
  if (/\b(museum|gallery|cathedral|basilica|church|temple|palace|mall|cinema|aquarium|indoor|cafe|covered\s+market|atelier)\b/i.test(text)) {
    return 'indoor';
  }
  if (/\b(trek|hike|trail|beach|waterfall|waterfalls|kayak|snorkel|paragliding|boating|park|garden|viewpoint|fort|promenade|sunset|sunrise|outdoor|valley|lake|river|hill|peak|glacier|village\s+walk|stroll)\b/i.test(text)) {
    return 'outdoor';
  }
  if (/\b(ferry|jeep|cable\s*car|ropeway|boat|drive|pass|highway|excursion)\b/i.test(text)) {
    return 'transportation_dependent';
  }
  if (/\b(weather|monsoon|rain|snow)\b/i.test(text)) {
    return 'weather_sensitive';
  }
  return 'unknown';
}

/**
 * Detects potential disruptions from authoritative weatherService data,
 * explicit user reports, or explicit reviewer demonstration simulations.
 */
function detectDisruptions({
  weatherSnapshot = null,
  userReportedDisruption = null,
  simulation = null,
  completedDays = []
}) {
  const completedSet = new Set((completedDays || []).map(Number));
  const disruptions = [];

  if (simulation && simulation.type) {
    const targetDay = Math.max(parseInt(simulation.day, 10) || 2, 1);
    if (!completedSet.has(targetDay)) {
      disruptions.push({
        id: `sim-${simulation.type}-d${targetDay}`,
        dedupeKey: `sim:${simulation.type}:${targetDay}`,
        type: simulation.type, // 'heavy_rain' | 'snowfall' | 'extreme_heat' | 'severe_wind' | 'attraction_closure' | 'road_closure'
        severity: 'high',
        day: targetDay,
        source: 'demo_simulation',
        isSimulated: true,
        targetAttraction: simulation.targetAttraction || null,
        summary: simulation.summary || `Simulated ${String(simulation.type).replace(/_/g, ' ')} on Day ${targetDay} (Demonstration Mode).`
      });
    }
  }

  if (userReportedDisruption && userReportedDisruption.type) {
    const targetDay = Math.max(parseInt(userReportedDisruption.day, 10) || 1, 1);
    if (!completedSet.has(targetDay)) {
      disruptions.push({
        id: `usr-${userReportedDisruption.type}-d${targetDay}`,
        dedupeKey: `usr:${userReportedDisruption.type}:${targetDay}:${userReportedDisruption.targetAttraction || ''}`,
        type: userReportedDisruption.type, // 'attraction_closure' | 'road_closure' | 'transport_disruption'
        severity: 'high',
        day: targetDay,
        source: 'user_reported',
        isSimulated: false,
        targetAttraction: userReportedDisruption.targetAttraction || null,
        summary: userReportedDisruption.summary || `User-reported ${String(userReportedDisruption.type).replace(/_/g, ' ')} on Day ${targetDay}.`
      });
    }
  }

  const tripWeather = Array.isArray(weatherSnapshot?.tripWeather) ? weatherSnapshot.tripWeather : [];
  tripWeather.forEach((wd) => {
    const dayNum = Number(wd.day);
    if (completedSet.has(dayNum)) return;
    const isForecast = wd.dataClassification === 'forecast';
    const source = isForecast ? 'live_weather_forecast' : 'seasonal_weather_guidance';
    const cond = String(wd.condition || '').toLowerCase();

    if (/thunderstorm|heavy rain|storm/i.test(cond) || Number(wd.pop) >= 70) {
      disruptions.push({
        id: `wx-rain-d${dayNum}`,
        dedupeKey: `wx:rain:${dayNum}:${wd.date || ''}`,
        type: 'heavy_rain',
        severity: isForecast ? 'high' : 'advisory',
        day: dayNum,
        source,
        isSimulated: false,
        summary: `${isForecast ? 'Forecast' : 'Seasonal estimate'} indicates ${wd.condition || 'heavy rain'} (${wd.pop ?? 70}% precip) on Day ${dayNum}.`
      });
    } else if (/snow|blizzard/i.test(cond) || (Number.isFinite(wd.minTemp) && wd.minTemp <= 0)) {
      disruptions.push({
        id: `wx-snow-d${dayNum}`,
        dedupeKey: `wx:snow:${dayNum}:${wd.date || ''}`,
        type: 'snowfall',
        severity: isForecast ? 'high' : 'advisory',
        day: dayNum,
        source,
        isSimulated: false,
        summary: `${isForecast ? 'Forecast' : 'Seasonal estimate'} indicates snow/freezing conditions (${wd.minTemp ?? 0}°C) on Day ${dayNum}.`
      });
    } else if (Number.isFinite(wd.maxTemp) && wd.maxTemp >= 40) {
      disruptions.push({
        id: `wx-heat-d${dayNum}`,
        dedupeKey: `wx:heat:${dayNum}:${wd.date || ''}`,
        type: 'extreme_heat',
        severity: 'advisory',
        day: dayNum,
        source,
        isSimulated: false,
        summary: `${isForecast ? 'Forecast' : 'Seasonal estimate'} indicates extreme heat (${wd.maxTemp}°C) on Day ${dayNum}.`
      });
    } else if (Number.isFinite(wd.windSpeed) && wd.windSpeed >= 12) {
      disruptions.push({
        id: `wx-wind-d${dayNum}`,
        dedupeKey: `wx:wind:${dayNum}:${wd.date || ''}`,
        type: 'severe_wind',
        severity: 'advisory',
        day: dayNum,
        source,
        isSimulated: false,
        summary: `${isForecast ? 'Forecast' : 'Seasonal estimate'} indicates strong winds (${wd.windSpeed} m/s) on Day ${dayNum}.`
      });
    }
  });

  return disruptions;
}

function isActivityAffected(activity, disruption) {
  const exposure = classifyActivityExposure(activity);
  const text = `${activity.title || ''} ${activity.location || ''}`.toLowerCase();

  if (disruption.type === 'attraction_closure') {
    if (disruption.targetAttraction) {
      return text.includes(disruption.targetAttraction.toLowerCase());
    }
    return exposure === 'outdoor' || exposure === 'weather_sensitive' || exposure === 'unknown';
  }
  if (disruption.type === 'road_closure' || disruption.type === 'transport_disruption') {
    const areaQuery = disruption.affectedArea || disruption.targetAttraction;
    if (areaQuery) {
      return text.includes(String(areaQuery).toLowerCase());
    }
    return exposure === 'transportation_dependent';
  }
  // Weather disruptions: indoor activities remain unaffected
  if (exposure === 'indoor') return false;
  return exposure === 'outdoor' || exposure === 'weather_sensitive' || exposure === 'transportation_dependent';
}

function pickDistinctLocation(originalLocation, candidates) {
  const orig = String(originalLocation || '').trim().toLowerCase();
  for (const cand of candidates) {
    if (cand.trim().toLowerCase() !== orig) return cand;
  }
  return candidates[0];
}

function buildFallbackReplacement(activity, destination, disruption) {
  const slot = activity.time || 'Morning';
  const dest = destination || 'Destination';
  if (disruption.type === 'heavy_rain' || disruption.type === 'snowfall' || disruption.type === 'severe_wind') {
    const location = pickDistinctLocation(activity.location, [
      `Indoor Venue in ${dest} (Select Local Option)`,
      `Sheltered District in ${dest} (Verify Locally)`
    ]);
    return {
      ...activity,
      title: `Suggested Indoor Cultural Activity (${dest} — Select Local Venue)`,
      description: `Generic weather-sheltered indoor museum, gallery, or covered market suggestion in ${dest} replacing outdoor exposure during ${disruption.type.replace(/_/g, ' ')}. No specific live venue availability is claimed; choose a nearby open indoor option locally.`,
      location,
      estimatedCost: 'Free',
      tips: 'Generic indoor suggestion requiring local venue selection and opening-hours verification.',
      replacedFrom: activity.title
    };
  }
  if (disruption.type === 'attraction_closure' || disruption.type === 'road_closure' || disruption.type === 'transport_disruption') {
    const location = pickDistinctLocation(activity.location, [
      `Accessible Area in ${dest} (Select Locally)`,
      `Alternate District in ${dest} (Verify Locally)`
    ]);
    return {
      ...activity,
      title: `Suggested Accessible Neighborhood Walk (${dest} — Local Selection)`,
      description: `Generic local walking alternative in an accessible area of ${dest}, replacing the affected ${disruption.type.replace(/_/g, ' ')} stop without claiming live road-routing or venue availability.`,
      location,
      estimatedCost: 'Free',
      tips: `Generic replacement for ${activity.title} (${slot.toLowerCase()} slot); confirm local access before heading out.`,
      replacedFrom: activity.title
    };
  }
  const location = pickDistinctLocation(activity.location, [
    `Indoor Cultural Pavilion, ${dest}`,
    `Shaded Civic Museum Wing, ${dest}`
  ]);
  return {
    ...activity,
    title: `Shaded Indoor Pavilion & Cultural Center (${dest})`,
    description: `Air-conditioned or shaded indoor cultural visit in ${dest} suited to high-temperature conditions.`,
    location,
    estimatedCost: 'Free',
    tips: 'Stay hydrated and avoid peak midday sun.',
    replacedFrom: activity.title
  };
}

/**
 * Generates a server-owned adaptive replanning proposal without modifying completed days
 * or silently downgrading accommodation/transportation.
 */
async function generateAdaptiveProposal({
  trip,
  userReportedDisruption = null,
  simulation = null,
  refreshWeather = true
}) {
  const completedDays = Array.isArray(trip.completedDays) ? trip.completedDays.map(Number) : [];
  const completedSet = new Set(completedDays);

  let weatherSnapshot = trip.weatherSnapshot || null;
  if (refreshWeather) {
    try {
      weatherSnapshot = await getDestinationWeather(trip.destination, {
        dateMode: trip.dateMode || 'undecided',
        startDate: trip.startDate,
        endDate: trip.endDate,
        travelMonth: trip.travelMonth,
        duration: trip.duration
      });
    } catch {
      // Keep existing snapshot gracefully
    }
  }

  const disruptions = detectDisruptions({
    weatherSnapshot,
    userReportedDisruption,
    simulation,
    completedDays
  });

  if (disruptions.length === 0) {
    return {
      hasDisruption: false,
      weatherSnapshot,
      disruptions: [],
      proposal: null
    };
  }

  const originalItinerary = Array.isArray(trip.itinerary) ? trip.itinerary : [];
  const affectedActivities = [];
  const revisedDraft = JSON.parse(JSON.stringify(originalItinerary));

  for (let dIdx = 0; dIdx < revisedDraft.length; dIdx++) {
    const dayObj = revisedDraft[dIdx];
    const dayNum = Number(dayObj.day || dIdx + 1);
    if (completedSet.has(dayNum)) continue; // Immutable completed-day protection

    const dayDisruptions = disruptions.filter((dis) => dis.day === dayNum);
    if (dayDisruptions.length === 0) continue;

    let untargetedClosureUsed = false;
    for (let aIdx = 0; aIdx < (dayObj.activities || []).length; aIdx++) {
      const act = dayObj.activities[aIdx];
      const trigger = dayDisruptions.find((dis) => {
        if (dis.type === 'attraction_closure' && !dis.targetAttraction && untargetedClosureUsed) {
          return false;
        }
        return isActivityAffected(act, dis);
      });
      if (!trigger) continue;
      if (trigger.type === 'attraction_closure' && !trigger.targetAttraction) {
        untargetedClosureUsed = true;
      }

      const exposure = classifyActivityExposure(act);
      const fallbackReplacement = buildFallbackReplacement(act, trip.destination, trigger);
      let replacement = fallbackReplacement;

      if (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim() !== '') {
        try {
          const aiPrompt = `Suggest ONE realistic ${act.time} replacement activity in ${trip.destination} (${trip.country || 'India'}) at a DIFFERENT venue/location than "${act.location || act.title}" for "${act.title}" due to ${trigger.summary}. Keep cost <= ${act.estimatedCost || 'Free'} in ${trip.estimatedCost?.currency || 'INR'}. Output raw JSON: { "title": "...", "description": "...", "location": "...", "estimatedCost": "Free", "tips": "..." }`;
          const aiRes = await callGroqChat({
            messages: [
              { role: 'system', content: 'Output valid JSON only. Never invent hotel names or unverified fares.' },
              { role: 'user', content: aiPrompt }
            ],
            temperature: 0.25,
            maxTokens: 350
          });
          if (aiRes.parsed?.title && aiRes.parsed?.description) {
            const candidateTitle = String(aiRes.parsed.title).slice(0, 120);
            const candidateLocation = String(aiRes.parsed.location || '').slice(0, 120) || fallbackReplacement.location;
            const sameTitle = candidateTitle.trim().toLowerCase() === String(act.title || '').trim().toLowerCase();
            const sameLocation = candidateLocation.trim().toLowerCase() === String(act.location || '').trim().toLowerCase();
            // Reject cosmetic renames that keep the same affected title or location
            if (!sameTitle && !(sameLocation && ['attraction_closure', 'road_closure', 'transport_disruption'].includes(trigger.type))) {
              replacement = {
                ...act,
                title: candidateTitle,
                description: String(aiRes.parsed.description).slice(0, 300),
                location: candidateLocation,
                estimatedCost: aiRes.parsed.estimatedCost || 'Free',
                tips: String(aiRes.parsed.tips || '').slice(0, 200),
                replacedFrom: act.title
              };
            }
          }
        } catch {
          // Keep deterministic fallback replacement
        }
      }

      affectedActivities.push({
        day: dayNum,
        time: act.time,
        originalTitle: act.title,
        exposure,
        reason: trigger.summary,
        proposedTitle: replacement.title,
        originalCost: act.estimatedCost,
        proposedCost: replacement.estimatedCost
      });
      dayObj.activities[aIdx] = replacement;
    }
  }

  if (affectedActivities.length === 0) {
    return {
      hasDisruption: true,
      weatherSnapshot,
      disruptions,
      proposal: null,
      message: 'Disruption detected, but all scheduled activities on affected upcoming days are already indoor/protected.'
    };
  }

  const currCode = trip.estimatedCost?.currency === 'USD' ? 'USD' : 'INR';
  const journeyRes = await resolveJourneyBudgetContextAsync({
    source: trip.source || null,
    destination: trip.destination,
    travelerCount: trip.travelerCount || 1,
    duration: trip.duration || revisedDraft.length,
    preferredTier: trip.budget || 'moderate',
    currency: currCode,
    maxBudget: trip.maxBudget ?? null,
    transportPreference: trip.transportPreference || 'recommend',
    journeyType: trip.journeyType || 'round_trip',
    includeIntercityInBudget: Boolean(trip.includeIntercityInBudget),
    selfArrangedJourneyCost: trip.selfArrangedJourneyCost,
    confirmPrepaidZeroJourney: Boolean(trip.confirmPrepaidZeroJourney),
    destinationCoordinates: trip.coordinates || null
  });

  const preservedAlloc = trip.estimatedCost?.effectiveChoices
    ? buildAllocationFromEffectiveChoices(
        trip.estimatedCost.effectiveChoices,
        currCode,
        trip.estimatedCost.components,
        trip.travelerCount || 1,
        trip.duration || revisedDraft.length
      )
    : null;

  const finalized = finalizeItinerary({
    itinerary: revisedDraft,
    summary: trip.summary || '',
    destination: trip.destination,
    duration: trip.duration || revisedDraft.length,
    travelers: trip.travelers || 'solo',
    travelerCount: trip.travelerCount || 1,
    preferredTier: trip.budget || 'moderate',
    weatherSnapshot
  });

  const proposedEstimatedCost = calculateBudgetOnly({
    plan: { itinerary: finalized.itinerary, destination: trip.destination },
    tier: trip.budget || 'moderate',
    maxBudget: trip.planType === 'enhanced' ? null : journeyRes.availableDestinationBudget,
    travelerCount: trip.travelerCount || 1,
    duration: trip.duration || finalized.itinerary.length,
    currency: currCode,
    allocation: preservedAlloc,
    journeyContext: journeyRes.journeyContext,
    destination: trip.destination
  });

  const prevMax = Number(trip.estimatedCost?.max || 0);
  const nextMax = Number(proposedEstimatedCost?.max || 0);
  const primaryTrigger = disruptions[0];

  const proposal = {
    proposalId: crypto.randomUUID(),
    tripId: String(trip._id),
    userId: String(trip.user),
    baseItineraryVersion: trip.itineraryVersion || 1,
    createdAt: new Date().toISOString(),
    status: 'pending',
    disruptionSource: primaryTrigger.source,
    isSimulated: Boolean(primaryTrigger.isSimulated),
    disruptions,
    affectedActivities,
    revisedItinerary: finalized.itinerary,
    revisedSummary: finalized.summary,
    proposedEstimatedCost,
    budgetImpact: {
      previousTotal: prevMax,
      proposedTotal: nextMax,
      delta: nextMax - prevMax,
      withinMaxBudget: proposedEstimatedCost.isBudgetFeasible !== false
    },
    explanation: `Updated ${affectedActivities.length} upcoming activity/activities due to: ${disruptions.map((d) => d.summary).join(' ')}`
  };

  return {
    hasDisruption: true,
    weatherSnapshot,
    disruptions,
    proposal
  };
}

/**
 * Authoritative Server-Side Proposal Approval (never trusts client-supplied totals or itineraries).
 */
async function approveAdaptiveProposal({ trip, proposalId, userId }) {
  if (!trip || String(trip.user) !== String(userId)) {
    const err = new Error('Not authorized to approve proposals for this trip.');
    err.statusCode = 403;
    throw err;
  }

  const proposals = Array.isArray(trip.adaptiveProposals) ? trip.adaptiveProposals : [];
  const proposal = proposals.find((p) => p.proposalId === proposalId);
  if (!proposal) {
    const err = new Error('Adaptive proposal not found.');
    err.statusCode = 404;
    throw err;
  }
  if (proposal.status !== 'pending') {
    const err = new Error(`Proposal already ${proposal.status}; replay rejected.`);
    err.statusCode = 409;
    throw err;
  }
  if (Number(proposal.baseItineraryVersion) !== Number(trip.itineraryVersion || 1)) {
    const err = new Error('Stale proposal: itinerary was modified after this proposal was created.');
    err.statusCode = 409;
    throw err;
  }

  // Enforce completed-day immutability before applying
  const completedSet = new Set((trip.completedDays || []).map(Number));
  const origDays = Array.isArray(trip.itinerary) ? trip.itinerary : [];
  const revDays = Array.isArray(proposal.revisedItinerary) ? proposal.revisedItinerary : [];
  for (const dayNum of completedSet) {
    const origDay = origDays.find((d) => Number(d.day) === dayNum);
    const revDay = revDays.find((d) => Number(d.day) === dayNum);
    if (JSON.stringify(origDay?.activities || []) !== JSON.stringify(revDay?.activities || [])) {
      const err = new Error(`Completed Day ${dayNum} immutability check failed.`);
      err.statusCode = 400;
      throw err;
    }
  }

  const currCode = trip.estimatedCost?.currency === 'USD' ? 'USD' : 'INR';
  const journeyRes = await resolveJourneyBudgetContextAsync({
    source: trip.source || null,
    destination: trip.destination,
    travelerCount: trip.travelerCount || 1,
    duration: trip.duration || revDays.length,
    preferredTier: trip.budget || 'moderate',
    currency: currCode,
    maxBudget: trip.maxBudget ?? null,
    transportPreference: trip.transportPreference || 'recommend',
    journeyType: trip.journeyType || 'round_trip',
    includeIntercityInBudget: Boolean(trip.includeIntercityInBudget),
    selfArrangedJourneyCost: trip.selfArrangedJourneyCost,
    confirmPrepaidZeroJourney: Boolean(trip.confirmPrepaidZeroJourney),
    destinationCoordinates: trip.coordinates || null
  });

  const preservedAlloc = trip.estimatedCost?.effectiveChoices
    ? buildAllocationFromEffectiveChoices(
        trip.estimatedCost.effectiveChoices,
        currCode,
        trip.estimatedCost.components,
        trip.travelerCount || 1,
        trip.duration || revDays.length,
        { planType: trip.planType || 'strict' }
      )
    : null;

  const finalized = finalizeItinerary({
    itinerary: revDays,
    summary: proposal.revisedSummary || trip.summary || '',
    destination: trip.destination,
    duration: trip.duration || revDays.length,
    travelers: trip.travelers || 'solo',
    travelerCount: trip.travelerCount || 1,
    preferredTier: trip.budget || 'moderate',
    weatherSnapshot: trip.weatherSnapshot || null
  });

  const recalculatedCost = calculateBudgetOnly({
    plan: { itinerary: finalized.itinerary, destination: trip.destination },
    tier: trip.budget || 'moderate',
    maxBudget: trip.planType === 'enhanced' ? null : journeyRes.availableDestinationBudget,
    travelerCount: trip.travelerCount || 1,
    duration: trip.duration || finalized.itinerary.length,
    currency: currCode,
    allocation: preservedAlloc,
    journeyContext: journeyRes.journeyContext,
    destination: trip.destination
  });

  if (trip.planType !== 'enhanced' && trip.maxBudget && recalculatedCost.isBudgetFeasible === false) {
    const err = new Error('Approved proposal violates the trip maximum budget constraint.');
    err.statusCode = 400;
    throw err;
  }

  trip.itinerary = finalized.itinerary;
  trip.summary = finalized.summary;
  trip.estimatedCost = recalculatedCost;
  trip.accommodationRecommendations = buildAccommodationRecommendations({
    destination: trip.destination,
    country: trip.country || 'India',
    planType: trip.planType || 'strict',
    preferredTier: trip.budget || 'moderate',
    estimatedCost: recalculatedCost,
    travelerCount: trip.travelerCount || 1,
    travelers: trip.travelers || 'solo',
    duration: trip.duration || finalized.itinerary.length,
    currency: currCode,
    dateMode: trip.dateMode || null,
    startDate: trip.startDate || null,
    endDate: trip.endDate || null,
    itinerary: finalized.itinerary
  });
  trip.packingChecklist = generatePackingChecklist({
    destination: trip.destination,
    country: trip.country || 'India',
    duration: trip.duration || finalized.itinerary.length,
    travelers: trip.travelers || 'solo',
    travelerCount: trip.travelerCount || 1,
    interests: trip.interests || [],
    weather: trip.weatherSnapshot || null,
    itinerary: finalized.itinerary,
    existingChecklist: trip.packingChecklist || null
  });

  trip.adaptiveProposals = proposals.map((p) => {
    if (p.proposalId === proposalId) return { ...p, status: 'approved', approvedAt: new Date().toISOString() };
    if (p.status === 'pending') return { ...p, status: 'superseded' };
    return p;
  });
  trip.adaptiveRevisionHistory = [
    ...(Array.isArray(trip.adaptiveRevisionHistory) ? trip.adaptiveRevisionHistory : []),
    {
      proposalId,
      approvedAt: new Date().toISOString(),
      fromVersion: trip.itineraryVersion || 1,
      toVersion: (trip.itineraryVersion || 1) + 1,
      disruptionSource: proposal.disruptionSource,
      explanation: proposal.explanation,
      affectedCount: proposal.affectedActivities?.length || 0
    }
  ];
  trip.itineraryVersion = (trip.itineraryVersion || 1) + 1;
  trip.lastUpdatedAt = new Date();
  trip.markModified('adaptiveProposals');
  trip.markModified('adaptiveRevisionHistory');

  return trip.save();
}

module.exports = {
  classifyActivityExposure,
  detectDisruptions,
  generateAdaptiveProposal,
  approveAdaptiveProposal
};

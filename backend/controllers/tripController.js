const mongoose = require('mongoose');
const Trip = require('../models/Trip');
const { generateTripPlan, refineTripPlan } = require('../services/aiService');
const { getDestinationWeather } = require('../services/weatherService');
const { validateAndOptimizeBudget, calculateBudgetOnly, allocateAdaptiveBudget, buildAllocationFromEffectiveChoices, resolveJourneyBudgetContextAsync } = require('../services/budgetService');
const { estimateIntercityTransportAsync } = require('../services/intercityTransportService');
const { buildAccommodationRecommendations } = require('../services/accommodationService');
const { finalizeItinerary } = require('../services/itineraryFinalizer');
const { generatePackingChecklist } = require('../services/packingService');
const { translateItineraryPresentation } = require('../services/translationService');

function validateDateModeParams({ dateMode, startDate, endDate, travelMonth, duration, isNewTrip = true }) {
  const mode =
    dateMode === 'exact' || dateMode === 'month' || dateMode === 'undecided'
      ? dateMode
      : startDate
      ? 'exact'
      : travelMonth
      ? 'month'
      : 'undecided';

  const durationNum = parseInt(duration, 10);
  if (Number.isNaN(durationNum) || durationNum < 1 || durationNum > 14) {
    return { error: 'Duration must be a number between 1 and 14 days' };
  }

  if (mode === 'exact') {
    if (!startDate || !endDate) {
      return { error: 'Start date and end date are required for exact date planning' };
    }
    const s = new Date(startDate);
    const e = new Date(endDate);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) {
      return { error: 'Invalid start date or end date format' };
    }
    if (e < s) {
      return { error: 'End date cannot precede start date' };
    }
    if (isNewTrip) {
      const todayStr = new Date().toISOString().slice(0, 10);
      if (s.toISOString().slice(0, 10) < todayStr) {
        return { error: 'Newly planned trips cannot start in the past' };
      }
    }
    const inclusiveDays = Math.round((e - s) / 86400000) + 1;
    if (inclusiveDays < 1 || inclusiveDays > 14) {
      return { error: 'Exact date range must span between 1 and 14 days inclusive' };
    }
    return { dateMode: 'exact', startDate, endDate, travelMonth: null, duration: inclusiveDays };
  }

  if (mode === 'month') {
    if (!travelMonth || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(travelMonth).trim())) {
      return { error: 'Valid travelMonth (YYYY-MM) is required for approximate month planning' };
    }
    return { dateMode: 'month', startDate: null, endDate: null, travelMonth: String(travelMonth).trim(), duration: durationNum };
  }

  return { dateMode: 'undecided', startDate: null, endDate: null, travelMonth: null, duration: durationNum };
}

const VALID_TRANSPORT_PREFERENCES = ['recommend', 'flight', 'train', 'bus', 'car', 'self_arranged'];
const VALID_JOURNEY_TYPES = ['round_trip', 'one_way'];

function validateJourneyParams({ source, destination, transportPreference, journeyType, includeIntercityInBudget }) {
  let cleanSource = null;
  if (source !== undefined && source !== null && source !== '') {
    if (typeof source !== 'string' || source.trim().length === 0) {
      return { error: 'Origin / source location cannot be whitespace only' };
    }
    cleanSource = source.trim();
  }

  if (cleanSource && destination && cleanSource.toLowerCase() === String(destination).trim().toLowerCase()) {
    return { error: 'Origin and destination cannot be the same location' };
  }

  let cleanTransport = 'recommend';
  if (transportPreference !== undefined && transportPreference !== null && transportPreference !== '') {
    const t = String(transportPreference).trim().toLowerCase();
    if (!VALID_TRANSPORT_PREFERENCES.includes(t)) {
      return { error: 'Invalid transportPreference; must be one of recommend, flight, train, bus, car, self_arranged' };
    }
    cleanTransport = t;
  }

  let cleanJourneyType = 'round_trip';
  if (journeyType !== undefined && journeyType !== null && journeyType !== '') {
    const j = String(journeyType).trim().toLowerCase();
    if (!VALID_JOURNEY_TYPES.includes(j)) {
      return { error: 'Invalid journeyType; must be round_trip or one_way' };
    }
    cleanJourneyType = j;
  }

  return {
    source: cleanSource,
    transportPreference: cleanTransport,
    journeyType: cleanJourneyType,
    includeIntercityInBudget: Boolean(includeIntercityInBudget)
  };
}

/**
 * @desc    Generate AI itinerary plan
 * @route   POST /api/trips/generate
 * @access  Private
 */
const generateTrip = async (req, res) => {
  try {
    const {
      source,
      destination,
      duration,
      budget,
      travelers,
      travelerCount,
      interests,
      startDate,
      endDate,
      dateMode,
      travelMonth,
      currency,
      maxBudget,
      transportPreference,
      journeyType,
      includeIntercityInBudget,
      selfArrangedJourneyCost,
      confirmPrepaidZeroJourney,
      existingEffectiveChoices,
      existingComponents
    } = req.body;

    if (!destination || !duration) {
      return res.status(400).json({ message: 'Destination and duration are required' });
    }

    const journeyCheck = validateJourneyParams({
      source,
      destination,
      transportPreference,
      journeyType,
      includeIntercityInBudget
    });
    if (journeyCheck.error) {
      return res.status(400).json({ message: journeyCheck.error });
    }

    const dateCheck = validateDateModeParams({ dateMode, startDate, endDate, travelMonth, duration, isNewTrip: true });
    if (dateCheck.error) {
      return res.status(400).json({ message: dateCheck.error });
    }

    const tripPlan = await generateTripPlan({
      source: journeyCheck.source,
      destination: destination.trim(),
      duration: dateCheck.duration,
      budget: budget || 'moderate',
      travelers: travelers || 'solo',
      travelerCount: travelerCount ? parseInt(travelerCount, 10) : undefined,
      interests: Array.isArray(interests) ? interests : [],
      currency: currency || 'INR',
      maxBudget: maxBudget ? parseFloat(maxBudget) : undefined,
      dateMode: dateCheck.dateMode,
      startDate: dateCheck.startDate,
      endDate: dateCheck.endDate,
      travelMonth: dateCheck.travelMonth,
      transportPreference: journeyCheck.transportPreference,
      journeyType: journeyCheck.journeyType,
      includeIntercityInBudget: journeyCheck.includeIntercityInBudget,
      selfArrangedJourneyCost,
      confirmPrepaidZeroJourney
    });

    tripPlan.dateMode = dateCheck.dateMode;
    tripPlan.startDate = dateCheck.startDate;
    tripPlan.endDate = dateCheck.endDate;
    tripPlan.travelMonth = dateCheck.travelMonth;
    tripPlan.source = journeyCheck.source;
    tripPlan.transportPreference = tripPlan.transportPreference || journeyCheck.transportPreference;
    tripPlan.journeyType = journeyCheck.journeyType;
    tripPlan.includeIntercityInBudget = journeyCheck.includeIntercityInBudget;
    if (selfArrangedJourneyCost !== undefined && selfArrangedJourneyCost !== null && selfArrangedJourneyCost !== '') {
      const parsedSelf = Number(selfArrangedJourneyCost);
      if (Number.isFinite(parsedSelf) && parsedSelf >= 0) tripPlan.selfArrangedJourneyCost = Math.round(parsedSelf);
    }
    tripPlan.confirmPrepaidZeroJourney = Boolean(confirmPrepaidZeroJourney);
    if (!tripPlan.transportEstimate) {
      tripPlan.transportEstimate = await estimateIntercityTransportAsync({
        source: journeyCheck.source,
        destination: tripPlan.destination || destination.trim(),
        travelerCount: tripPlan.travelerCount || (travelerCount ? parseInt(travelerCount, 10) : 1),
        transportPreference: tripPlan.transportPreference,
        journeyType: journeyCheck.journeyType,
        currency: tripPlan.currency || currency || 'INR',
        destinationCoordinates: tripPlan.coordinates || null,
        selfArrangedJourneyCost,
        confirmPrepaidZeroJourney: Boolean(confirmPrepaidZeroJourney)
      });
    }

    res.status(200).json({
      success: true,
      data: tripPlan
    });
  } catch (error) {
    console.error('Error generating trip plan:', error);
    res.status(500).json({
      message: 'Failed to generate trip plan',
      error: error.message
    });
  }
};

/**
 * @desc    Refine itinerary using natural language chat instruction
 * @route   POST /api/trips/refine
 * @access  Private
 */
const refineTrip = async (req, res) => {
  try {
    const { existingItinerary, instruction, destination, currency, maxBudget, existingChecklist, weatherSnapshot } = req.body;

    if (!existingItinerary || !instruction) {
      return res.status(400).json({ message: 'Existing itinerary and refinement instruction are required' });
    }

    const refineJourneyResolution = existingItinerary.includeIntercityInBudget
      ? await resolveJourneyBudgetContextAsync({
          source: existingItinerary.source || null,
          destination: destination || existingItinerary.destination || 'Goa',
          travelerCount: existingItinerary.travelerCount || 1,
          duration: existingItinerary.duration || (Array.isArray(existingItinerary.itinerary) ? existingItinerary.itinerary.length : 3),
          preferredTier: existingItinerary.budget || 'moderate',
          currency: currency || existingItinerary.estimatedCost?.currency || 'INR',
          maxBudget: maxBudget ? parseFloat(maxBudget) : existingItinerary.maxBudget,
          transportPreference: existingItinerary.transportPreference || 'recommend',
          journeyType: existingItinerary.journeyType || 'round_trip',
          includeIntercityInBudget: true,
          selfArrangedJourneyCost: existingItinerary.selfArrangedJourneyCost,
          confirmPrepaidZeroJourney: Boolean(existingItinerary.confirmPrepaidZeroJourney)
        })
      : null;

    const result = await refineTripPlan({
      existingItinerary,
      instruction,
      destination: destination || existingItinerary.destination || 'Goa',
      currency: currency || 'INR',
      maxBudget: maxBudget ? parseFloat(maxBudget) : null,
      existingChecklist: existingChecklist || null,
      weatherSnapshot: weatherSnapshot || null,
      journeyContext: refineJourneyResolution?.journeyContext || null
    });

    if (existingItinerary.source !== undefined) result.source = existingItinerary.source;
    if (existingItinerary.transportPreference !== undefined) result.transportPreference = existingItinerary.transportPreference;
    if (existingItinerary.journeyType !== undefined) result.journeyType = existingItinerary.journeyType;
    if (existingItinerary.includeIntercityInBudget !== undefined) result.includeIntercityInBudget = existingItinerary.includeIntercityInBudget;
    if (existingItinerary.selfArrangedJourneyCost !== undefined) result.selfArrangedJourneyCost = existingItinerary.selfArrangedJourneyCost;
    if (existingItinerary.confirmPrepaidZeroJourney !== undefined) result.confirmPrepaidZeroJourney = existingItinerary.confirmPrepaidZeroJourney;
    if (refineJourneyResolution?.transportEstimate) result.transportEstimate = refineJourneyResolution.transportEstimate;

    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    console.error('Error refining trip:', error);
    res.status(500).json({
      message: 'Failed to refine trip itinerary',
      error: error.message
    });
  }
};

/**
 * @desc    Save trip itinerary to user's collection
 * @route   POST /api/trips
 * @access  Private
 */
const saveTrip = async (req, res) => {
  try {
    const {
      source,
      destination,
      country,
      duration,
      budget,
      planType,
      maxBudget,
      travelers,
      travelerCount,
      interests,
      currency,
      summary,
      estimatedCost,
      itinerary,
      startDate,
      endDate,
      generationSource,
      groundingUsed,
      sources,
      weatherSnapshot,
      packingChecklist,
      coordinates,
      upgradeDetails,
      transportPreference,
      journeyType,
      includeIntercityInBudget,
      selfArrangedJourneyCost,
      confirmPrepaidZeroJourney,
      existingEffectiveChoices,
      existingComponents
    } = req.body;

    if (!destination || !duration || !itinerary) {
      return res.status(400).json({ message: 'Destination, duration, and itinerary are required to save a trip' });
    }

    const journeyCheck = validateJourneyParams({
      source,
      destination,
      transportPreference,
      journeyType,
      includeIntercityInBudget
    });
    if (journeyCheck.error) {
      return res.status(400).json({ message: journeyCheck.error });
    }

    const parsedDuration = parseInt(duration, 10);
    const parsedTravelerCount = travelerCount ? Math.max(parseInt(travelerCount, 10) || 1, 1) : 1;
    const rawMax = maxBudget !== null && maxBudget !== undefined && maxBudget !== '' ? parseFloat(maxBudget) : null;
    const parsedMaxBudget = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : null;
    const rawTier = String(budget || 'moderate').trim().toLowerCase();
    const effectiveTier = ['budget', 'moderate', 'luxury'].includes(rawTier) ? rawTier : 'moderate';
    const effectivePlanType = planType === 'strict' || planType === 'enhanced' ? planType : null;
    const effectiveCurrency = (currency || estimatedCost?.currency) === 'USD' ? 'USD' : 'INR';

    const saveJourneyResolution = await resolveJourneyBudgetContextAsync({
      source: journeyCheck.source,
      destination: String(destination).trim(),
      travelerCount: parsedTravelerCount,
      duration: parsedDuration,
      preferredTier: effectiveTier,
      currency: effectiveCurrency,
      maxBudget: parsedMaxBudget,
      transportPreference: journeyCheck.transportPreference,
      journeyType: journeyCheck.journeyType,
      includeIntercityInBudget: journeyCheck.includeIntercityInBudget,
      selfArrangedJourneyCost,
      confirmPrepaidZeroJourney: Boolean(confirmPrepaidZeroJourney),
      destinationCoordinates: coordinates || null
    });

    if (journeyCheck.includeIntercityInBudget && saveJourneyResolution.journeyValidationFailed) {
      return res.status(400).json({ message: saveJourneyResolution.reason });
    }

    const preservedSaveAlloc = existingEffectiveChoices
      ? buildAllocationFromEffectiveChoices(existingEffectiveChoices, effectiveCurrency, existingComponents, parsedTravelerCount, parsedDuration, { planType: effectivePlanType || 'strict' })
      : null;
    const effectiveMaxForCalc = effectivePlanType === 'enhanced' ? null : saveJourneyResolution.availableDestinationBudget;
    const allocation = preservedSaveAlloc || (effectiveMaxForCalc
      ? allocateAdaptiveBudget({
          preferredTier: effectiveTier,
          maxBudget: effectiveMaxForCalc,
          travelerCount: parsedTravelerCount,
          duration: parsedDuration,
          currency: effectiveCurrency
        })
      : null);

    const resolvedCountry = country ? String(country).trim() : 'India';
    const finalizedSave = finalizeItinerary({
      itinerary,
      summary: summary || '',
      destination: String(destination).trim(),
      duration: parsedDuration,
      travelers: travelers || 'solo',
      travelerCount: parsedTravelerCount,
      preferredTier: effectiveTier,
      weatherSnapshot: weatherSnapshot || null
    });

    const validatedEstimatedCost = calculateBudgetOnly({
      plan: { itinerary: finalizedSave.itinerary, destination: String(destination).trim() },
      tier: effectiveTier,
      maxBudget: effectiveMaxForCalc,
      travelerCount: parsedTravelerCount,
      duration: parsedDuration,
      currency: effectiveCurrency,
      allocation,
      journeyContext: saveJourneyResolution.journeyContext,
      destination: String(destination).trim()
    });

    const accommodationRecommendations = buildAccommodationRecommendations({
      destination: String(destination).trim(),
      country: resolvedCountry,
      planType: effectivePlanType || 'strict',
      preferredTier: effectiveTier,
      estimatedCost: validatedEstimatedCost,
      travelerCount: parsedTravelerCount,
      travelers: travelers || 'solo',
      duration: parsedDuration,
      currency: effectiveCurrency,
      dateMode: req.body.dateMode || null,
      startDate: req.body.startDate !== undefined ? req.body.startDate : null,
      endDate: req.body.endDate !== undefined ? req.body.endDate : null,
      itinerary: finalizedSave.itinerary,
      aiAccommodationAreas: req.body.accommodationRecommendations?.suggestedAreas || null
    });

    const syncedPackingChecklist = generatePackingChecklist({
      destination: String(destination).trim(),
      country: resolvedCountry,
      duration: parsedDuration,
      travelers: travelers || 'solo',
      travelerCount: parsedTravelerCount,
      interests: Array.isArray(interests) ? interests : [],
      weather: weatherSnapshot || null,
      itinerary: finalizedSave.itinerary,
      existingChecklist: Array.isArray(packingChecklist) ? packingChecklist : null
    });

    const trip = await Trip.create({
      user: req.user._id,
      source: journeyCheck.source,
      destination: String(destination).trim(),
      country: resolvedCountry,
      transportPreference: saveJourneyResolution.selectedTransportMode || journeyCheck.transportPreference,
      journeyType: journeyCheck.journeyType,
      includeIntercityInBudget: journeyCheck.includeIntercityInBudget,
      selfArrangedJourneyCost: (selfArrangedJourneyCost !== undefined && selfArrangedJourneyCost !== null && selfArrangedJourneyCost !== '' && Number.isFinite(Number(selfArrangedJourneyCost)))
        ? Math.round(Number(selfArrangedJourneyCost))
        : null,
      confirmPrepaidZeroJourney: Boolean(confirmPrepaidZeroJourney),
      transportEstimate: saveJourneyResolution.transportEstimate,
      duration: parsedDuration,
      budget: effectiveTier,
      planType: effectivePlanType,
      maxBudget: parsedMaxBudget,
      travelers: travelers || 'solo',
      travelerCount: parsedTravelerCount,
      interests: Array.isArray(interests) ? interests : [],
      summary: finalizedSave.summary,
      estimatedCost: validatedEstimatedCost,
      upgradeDetails: upgradeDetails || undefined,
      itinerary: finalizedSave.itinerary,
      startDate: req.body.startDate !== undefined ? req.body.startDate : null,
      endDate: req.body.endDate !== undefined ? req.body.endDate : null,
      dateMode: req.body.dateMode || null,
      travelMonth: req.body.travelMonth || null,
      generationSource: generationSource || 'procedural-fallback',
      groundingUsed: !!groundingUsed,
      sources: Array.isArray(sources) ? sources : [],
      weatherSnapshot: weatherSnapshot !== undefined ? weatherSnapshot : null,
      accommodationRecommendations,
      packingChecklist: syncedPackingChecklist,
      coordinates: coordinates !== undefined ? coordinates : null,
      itineraryVersion: 1,
      lastUpdatedAt: new Date()
    });

    res.status(201).json({
      success: true,
      message: 'Trip saved successfully',
      data: trip
    });
  } catch (error) {
    console.error('Error saving trip:', error);
    res.status(500).json({
      message: 'Failed to save trip',
      error: error.message
    });
  }
};

/**
 * @desc    Update a saved trip (activities, notes, packing checklist)
 * @route   PUT /api/trips/:id
 * @access  Private
 */
const updateTrip = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid trip ID format' });
    }

    const trip = await Trip.findById(req.params.id);

    if (!trip) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    if (trip.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to modify this trip' });
    }

    const {
      itinerary,
      summary,
      estimatedCost,
      packingChecklist,
      weatherSnapshot,
      maxBudget,
      country,
      coordinates,
      startDate,
      endDate,
      duration,
      travelerCount,
      budget,
      currency,
      planType,
      source,
      destination,
      transportPreference,
      journeyType,
      includeIntercityInBudget,
      selfArrangedJourneyCost,
      confirmPrepaidZeroJourney,
      existingEffectiveChoices,
      existingComponents
    } = req.body;

    if (source !== undefined || transportPreference !== undefined || journeyType !== undefined || includeIntercityInBudget !== undefined) {
      const journeyCheck = validateJourneyParams({
        source: source !== undefined ? source : trip.source,
        destination: trip.destination,
        transportPreference: transportPreference !== undefined ? transportPreference : trip.transportPreference,
        journeyType: journeyType !== undefined ? journeyType : trip.journeyType,
        includeIntercityInBudget: includeIntercityInBudget !== undefined ? includeIntercityInBudget : trip.includeIntercityInBudget
      });
      if (journeyCheck.error) {
        return res.status(400).json({ message: journeyCheck.error });
      }
      if (source !== undefined) trip.source = journeyCheck.source;
      if (transportPreference !== undefined) trip.transportPreference = journeyCheck.transportPreference;
      if (journeyType !== undefined) trip.journeyType = journeyCheck.journeyType;
      if (includeIntercityInBudget !== undefined) trip.includeIntercityInBudget = journeyCheck.includeIntercityInBudget;
    }

    const hasBudgetAffectingChange =
      itinerary !== undefined ||
      maxBudget !== undefined ||
      duration !== undefined ||
      travelerCount !== undefined ||
      budget !== undefined ||
      currency !== undefined ||
      planType !== undefined ||
      source !== undefined ||
      transportPreference !== undefined ||
      journeyType !== undefined ||
      includeIntercityInBudget !== undefined ||
      selfArrangedJourneyCost !== undefined ||
      confirmPrepaidZeroJourney !== undefined;

    if (estimatedCost !== undefined && !hasBudgetAffectingChange) {
      return res.status(400).json({
        message: 'Direct estimatedCost overrides are not permitted; update budget-affecting fields instead.'
      });
    }

    if (itinerary !== undefined) trip.itinerary = itinerary;
    if (summary !== undefined) trip.summary = summary;
    if (packingChecklist !== undefined) trip.packingChecklist = packingChecklist;
    if (weatherSnapshot !== undefined) trip.weatherSnapshot = weatherSnapshot;
    if (country !== undefined) trip.country = country;
    if (coordinates !== undefined) trip.coordinates = coordinates;
    if (startDate !== undefined) trip.startDate = startDate;
    if (endDate !== undefined) trip.endDate = endDate;
    if (duration !== undefined) {
      const d = parseInt(duration, 10);
      if (!Number.isFinite(d) || d < 1 || d > 14) {
        return res.status(400).json({ message: 'Duration must be between 1 and 14 days' });
      }
      trip.duration = d;
    }
    if (travelerCount !== undefined) {
      const tc = parseInt(travelerCount, 10);
      if (!Number.isFinite(tc) || tc < 1 || tc > 50) {
        return res.status(400).json({ message: 'Traveler count must be between 1 and 50' });
      }
      trip.travelerCount = tc;
    }
    if (budget !== undefined) {
      const rawT = String(budget).trim().toLowerCase();
      if (!['budget', 'moderate', 'luxury'].includes(rawT)) {
        return res.status(400).json({ message: 'Invalid budget tier' });
      }
      trip.budget = rawT;
    }
    if (planType !== undefined) {
      if (planType !== null && planType !== 'strict' && planType !== 'enhanced') {
        return res.status(400).json({ message: 'Invalid planType' });
      }
      trip.planType = planType;
    }
    if (maxBudget !== undefined) {
      const rawMax = maxBudget !== null && maxBudget !== '' ? parseFloat(maxBudget) : null;
      trip.maxBudget = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : null;
    }

    const effectiveCurrency = currency !== undefined
      ? (currency === 'USD' ? 'USD' : 'INR')
      : (trip.estimatedCost?.currency || 'INR');

    if (selfArrangedJourneyCost !== undefined) {
      const parsedSelf = selfArrangedJourneyCost !== null && selfArrangedJourneyCost !== '' ? Number(selfArrangedJourneyCost) : null;
      trip.selfArrangedJourneyCost = Number.isFinite(parsedSelf) && parsedSelf >= 0 ? Math.round(parsedSelf) : null;
    }
    if (confirmPrepaidZeroJourney !== undefined) {
      trip.confirmPrepaidZeroJourney = Boolean(confirmPrepaidZeroJourney);
    }

    if (hasBudgetAffectingChange) {
      const updateJourneyResolution = await resolveJourneyBudgetContextAsync({
        source: trip.source || null,
        destination: trip.destination,
        travelerCount: trip.travelerCount || 1,
        duration: trip.duration || 3,
        preferredTier: trip.budget || 'moderate',
        currency: effectiveCurrency,
        maxBudget: trip.maxBudget,
        transportPreference: trip.transportPreference || 'recommend',
        journeyType: trip.journeyType || 'round_trip',
        includeIntercityInBudget: Boolean(trip.includeIntercityInBudget),
        selfArrangedJourneyCost: trip.selfArrangedJourneyCost,
        confirmPrepaidZeroJourney: Boolean(trip.confirmPrepaidZeroJourney),
        destinationCoordinates: trip.coordinates || null
      });

      if (Boolean(trip.includeIntercityInBudget) && updateJourneyResolution.journeyValidationFailed) {
        return res.status(400).json({ message: updateJourneyResolution.reason });
      }

      const preservedUpdateAlloc = existingEffectiveChoices
        ? buildAllocationFromEffectiveChoices(existingEffectiveChoices, effectiveCurrency, existingComponents, trip.travelerCount || 1, trip.duration || 3, { planType: trip.planType || 'strict' })
        : null;
      const effectiveMaxForCalc = trip.planType === 'enhanced' ? null : updateJourneyResolution.availableDestinationBudget;
      const allocation = preservedUpdateAlloc || (effectiveMaxForCalc
        ? allocateAdaptiveBudget({
            preferredTier: trip.budget || 'moderate',
            maxBudget: effectiveMaxForCalc,
            travelerCount: trip.travelerCount || 1,
            duration: trip.duration || 3,
            currency: effectiveCurrency
          })
        : null);

      const finalizedUpdate = finalizeItinerary({
        itinerary: trip.itinerary,
        summary: trip.summary || '',
        destination: trip.destination,
        duration: trip.duration || 3,
        travelers: trip.travelers || 'solo',
        travelerCount: trip.travelerCount || 1,
        preferredTier: trip.budget || 'moderate',
        weatherSnapshot: trip.weatherSnapshot || null
      });
      trip.itinerary = finalizedUpdate.itinerary;
      trip.summary = finalizedUpdate.summary;

      trip.transportEstimate = updateJourneyResolution.transportEstimate;
      trip.estimatedCost = calculateBudgetOnly({
        plan: { itinerary: trip.itinerary, destination: trip.destination },
        tier: trip.budget || 'moderate',
        maxBudget: effectiveMaxForCalc,
        travelerCount: trip.travelerCount || 1,
        duration: trip.duration || 3,
        currency: effectiveCurrency,
        allocation,
        journeyContext: updateJourneyResolution.journeyContext,
        destination: trip.destination
      });
      trip.accommodationRecommendations = buildAccommodationRecommendations({
        destination: trip.destination,
        country: trip.country || 'India',
        planType: trip.planType || 'strict',
        preferredTier: trip.budget || 'moderate',
        estimatedCost: trip.estimatedCost,
        travelerCount: trip.travelerCount || 1,
        travelers: trip.travelers || 'solo',
        duration: trip.duration || 3,
        currency: effectiveCurrency,
        dateMode: trip.dateMode || null,
        startDate: trip.startDate || null,
        endDate: trip.endDate || null,
        itinerary: trip.itinerary,
        aiAccommodationAreas: trip.accommodationRecommendations?.suggestedAreas || null
      });
      trip.packingChecklist = generatePackingChecklist({
        destination: trip.destination,
        country: trip.country || 'India',
        duration: trip.duration || 3,
        travelers: trip.travelers || 'solo',
        travelerCount: trip.travelerCount || 1,
        interests: trip.interests || [],
        weather: trip.weatherSnapshot || null,
        itinerary: trip.itinerary,
        existingChecklist: trip.packingChecklist || null
      });
    }

    trip.itineraryVersion = (trip.itineraryVersion || 1) + 1;
    trip.lastUpdatedAt = new Date();

    const updatedTrip = await trip.save();

    res.status(200).json({
      success: true,
      message: 'Trip updated successfully',
      data: updatedTrip
    });
  } catch (error) {
    console.error('Error updating trip:', error);
    res.status(500).json({
      message: 'Failed to update trip',
      error: error.message
    });
  }
};

/**
 * @desc    Get all trips saved by the authenticated user
 * @route   GET /api/trips
 * @access  Private
 */
const getUserTrips = async (req, res) => {
  try {
    const trips = await Trip.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.status(200).json({
      success: true,
      count: trips.length,
      data: trips
    });
  } catch (error) {
    console.error('Error fetching user trips:', error);
    res.status(500).json({
      message: 'Failed to fetch trips',
      error: error.message
    });
  }
};

/**
 * @desc    Get trip details by ID
 * @route   GET /api/trips/:id
 * @access  Private
 */
const getTripById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid trip ID format' });
    }

    const trip = await Trip.findById(req.params.id);

    if (!trip) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    // Verify ownership
    if (trip.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to view this trip' });
    }

    const tripData = trip.toObject();
    if (!tripData.accommodationRecommendations && tripData.estimatedCost) {
      tripData.accommodationRecommendations = buildAccommodationRecommendations({
        destination: tripData.destination,
        country: tripData.country || 'India',
        planType: tripData.planType || 'strict',
        preferredTier: tripData.budget || 'moderate',
        estimatedCost: tripData.estimatedCost,
        travelerCount: tripData.travelerCount || 1,
        travelers: tripData.travelers || 'solo',
        duration: tripData.duration || 3,
        currency: tripData.estimatedCost?.currency || 'INR',
        dateMode: tripData.dateMode || null,
        startDate: tripData.startDate || null,
        endDate: tripData.endDate || null,
        itinerary: tripData.itinerary
      });
    }

    res.status(200).json({
      success: true,
      data: tripData
    });
  } catch (error) {
    console.error('Error fetching trip details:', error);
    res.status(500).json({
      message: 'Failed to fetch trip details',
      error: error.message
    });
  }
};

/**
 * @desc    Delete a saved trip
 * @route   DELETE /api/trips/:id
 * @access  Private
 */
const deleteTrip = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid trip ID format' });
    }

    const trip = await Trip.findById(req.params.id);

    if (!trip) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    // Verify ownership
    if (trip.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to delete this trip' });
    }

    await trip.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Trip removed successfully'
    });
  } catch (error) {
    console.error('Error deleting trip:', error);
    res.status(500).json({
      message: 'Failed to delete trip',
      error: error.message
    });
  }
};

/**
 * @desc    Get weather for a destination
 * @route   GET /api/weather
 * @access  Public / Protected
 */
const getWeather = async (req, res) => {
  try {
    const destination = req.query.destination || 'Goa';
    const { startDate, endDate, duration } = req.query;
    const weather = await getDestinationWeather(destination, { startDate, endDate, duration });
    res.status(200).json({
      success: true,
      data: weather
    });
  } catch (error) {
    console.error('Error fetching weather:', error);
    res.status(500).json({
      message: 'Failed to fetch weather',
      error: error.message
    });
  }
};

/**
 * @desc    Recalculate budget deterministically after manual activity edits (calculation-only, no DB write, no Groq)
 * @route   POST /api/trips/recalculate-budget
 * @access  Private
 */
const recalculateBudget = async (req, res) => {
  try {
    const {
      itinerary,
      duration,
      travelerCount,
      budget,
      currency,
      maxBudget,
      planType,
      source,
      destination,
      transportPreference,
      journeyType,
      includeIntercityInBudget,
      selfArrangedJourneyCost,
      confirmPrepaidZeroJourney,
      existingEffectiveChoices,
      existingComponents,
      dateMode,
      startDate,
      endDate,
      travelers
    } = req.body;

    if (!Array.isArray(itinerary) || itinerary.length === 0) {
      return res.status(400).json({ message: 'Valid non-empty itinerary array is required' });
    }

    const parsedDuration = parseInt(duration, 10);
    if (!Number.isFinite(parsedDuration) || parsedDuration < 1 || parsedDuration > 14) {
      return res.status(400).json({ message: 'Duration must be a number between 1 and 14' });
    }

    const parsedTravelerCount = parseInt(travelerCount, 10);
    if (!Number.isFinite(parsedTravelerCount) || parsedTravelerCount < 1 || parsedTravelerCount > 50) {
      return res.status(400).json({ message: 'Traveler count must be a number between 1 and 50' });
    }

    const rawTier = String(budget || 'moderate').trim().toLowerCase();
    if (!['budget', 'moderate', 'luxury'].includes(rawTier)) {
      return res.status(400).json({ message: 'Invalid budget tier' });
    }

    const rawCurrency = String(currency || 'INR').trim().toUpperCase();
    if (!['INR', 'USD'].includes(rawCurrency)) {
      return res.status(400).json({ message: 'Unsupported currency; must be INR or USD' });
    }

    let effectivePlanType = null;
    if (planType !== undefined && planType !== null && planType !== '') {
      if (planType !== 'strict' && planType !== 'enhanced') {
        return res.status(400).json({ message: 'Invalid planType; must be strict or enhanced' });
      }
      effectivePlanType = planType;
    }

    let parsedMaxBudget = null;
    if (maxBudget !== null && maxBudget !== undefined && maxBudget !== '') {
      const num = Number(maxBudget);
      if (!Number.isFinite(num) || num <= 0) {
        return res.status(400).json({ message: 'maxBudget must be a positive finite number or null' });
      }
      parsedMaxBudget = num;
    }

    const recalcJourneyResolution = await resolveJourneyBudgetContextAsync({
      source: source ? String(source).trim() : null,
      destination: destination ? String(destination).trim() : '',
      travelerCount: parsedTravelerCount,
      duration: parsedDuration,
      preferredTier: rawTier,
      currency: rawCurrency,
      maxBudget: parsedMaxBudget,
      transportPreference: transportPreference || 'recommend',
      journeyType: journeyType || 'round_trip',
      includeIntercityInBudget: Boolean(includeIntercityInBudget),
      selfArrangedJourneyCost,
      confirmPrepaidZeroJourney: Boolean(confirmPrepaidZeroJourney)
    });

    if (Boolean(includeIntercityInBudget) && recalcJourneyResolution.journeyValidationFailed) {
      return res.status(400).json({ message: recalcJourneyResolution.reason });
    }

    const preservedAllocation = existingEffectiveChoices
      ? buildAllocationFromEffectiveChoices(existingEffectiveChoices, rawCurrency, existingComponents, parsedTravelerCount, parsedDuration, { planType: effectivePlanType || 'strict' })
      : null;

    const effectiveMaxForCalc = effectivePlanType === 'enhanced' ? null : recalcJourneyResolution.availableDestinationBudget;
    const allocation = preservedAllocation || (effectiveMaxForCalc
      ? allocateAdaptiveBudget({
          preferredTier: rawTier,
          maxBudget: effectiveMaxForCalc,
          travelerCount: parsedTravelerCount,
          duration: parsedDuration,
          currency: rawCurrency
        })
      : null);

    const finalizedRecalc = finalizeItinerary({
      itinerary,
      summary: req.body.summary || '',
      destination: destination ? String(destination).trim() : '',
      duration: parsedDuration,
      travelers: travelers || 'solo',
      travelerCount: parsedTravelerCount,
      preferredTier: rawTier,
      weatherSnapshot: req.body.weatherSnapshot || null
    });

    const recalculatedCost = calculateBudgetOnly({
      plan: { itinerary: finalizedRecalc.itinerary, destination: destination ? String(destination).trim() : '' },
      tier: rawTier,
      maxBudget: effectiveMaxForCalc,
      travelerCount: parsedTravelerCount,
      duration: parsedDuration,
      currency: rawCurrency,
      allocation,
      journeyContext: recalcJourneyResolution.journeyContext,
      destination: destination ? String(destination).trim() : ''
    });

    const accommodationRecommendations = buildAccommodationRecommendations({
      destination: destination ? String(destination).trim() : '',
      country: req.body.country || 'India',
      planType: effectivePlanType || 'strict',
      preferredTier: rawTier,
      estimatedCost: recalculatedCost,
      travelerCount: parsedTravelerCount,
      travelers: travelers || 'solo',
      duration: parsedDuration,
      currency: rawCurrency,
      dateMode: dateMode || null,
      startDate: startDate || null,
      endDate: endDate || null,
      itinerary: finalizedRecalc.itinerary
    });

    const packingChecklist = generatePackingChecklist({
      destination: destination ? String(destination).trim() : '',
      country: req.body.country || 'India',
      duration: parsedDuration,
      travelers: travelers || 'solo',
      travelerCount: parsedTravelerCount,
      interests: Array.isArray(req.body.interests) ? req.body.interests : [],
      weather: req.body.weatherSnapshot || null,
      itinerary: finalizedRecalc.itinerary,
      existingChecklist: Array.isArray(req.body.existingChecklist) ? req.body.existingChecklist : null
    });

    res.status(200).json({
      success: true,
      data: {
        itinerary: finalizedRecalc.itinerary,
        summary: finalizedRecalc.summary,
        estimatedCost: recalculatedCost,
        accommodationRecommendations,
        packingChecklist,
        planType: effectivePlanType,
        budget: rawTier,
        currency: rawCurrency,
        maxBudget: parsedMaxBudget,
        transportEstimate: recalcJourneyResolution.transportEstimate,
        ...(source !== undefined ? { source: source ? String(source).trim() : null } : {}),
        ...(transportPreference !== undefined ? { transportPreference: recalcJourneyResolution.selectedTransportMode || transportPreference } : {}),
        ...(journeyType !== undefined ? { journeyType } : {}),
        ...(includeIntercityInBudget !== undefined ? { includeIntercityInBudget: Boolean(includeIntercityInBudget) } : {})
      }
    });
  } catch (error) {
    console.error('Error recalculating budget:', error);
    res.status(500).json({
      message: 'Failed to recalculate budget',
      error: error.message
    });
  }
};

const translateTrip = async (req, res) => {
  try {
    const { itinerary, summary = '', targetLanguage = 'en' } = req.body || {};
    if (!Array.isArray(itinerary) || itinerary.length === 0) {
      return res.status(400).json({ message: 'Valid itinerary array is required for translation.' });
    }
    const result = await translateItineraryPresentation({ itinerary, summary, targetLanguage });
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to translate itinerary', error: error.message });
  }
};

module.exports = {
  generateTrip,
  refineTrip,
  recalculateBudget,
  saveTrip,
  updateTrip,
  getUserTrips,
  getTripById,
  deleteTrip,
  getWeather,
  translateTrip
};

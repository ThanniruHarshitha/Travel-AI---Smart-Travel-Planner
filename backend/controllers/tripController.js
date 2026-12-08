const mongoose = require('mongoose');
const Trip = require('../models/Trip');
const { generateTripPlan, refineTripPlan } = require('../services/aiService');
const { getDestinationWeather } = require('../services/weatherService');
const { validateAndOptimizeBudget, calculateBudgetOnly, allocateAdaptiveBudget } = require('../services/budgetService');

/**
 * @desc    Generate AI itinerary plan
 * @route   POST /api/trips/generate
 * @access  Private
 */
const generateTrip = async (req, res) => {
  try {
    const { destination, duration, budget, travelers, travelerCount, interests, startDate, endDate, currency, maxBudget } = req.body;

    if (!destination || !duration) {
      return res.status(400).json({ message: 'Destination and duration are required' });
    }

    const durationNum = parseInt(duration, 10);
    if (isNaN(durationNum) || durationNum < 1 || durationNum > 14) {
      return res.status(400).json({ message: 'Duration must be a number between 1 and 14 days' });
    }

    const tripPlan = await generateTripPlan({
      destination: destination.trim(),
      duration: durationNum,
      budget: budget || 'moderate',
      travelers: travelers || 'solo',
      travelerCount: travelerCount ? parseInt(travelerCount, 10) : undefined,
      interests: Array.isArray(interests) ? interests : [],
      currency: currency || 'INR',
      maxBudget: maxBudget ? parseFloat(maxBudget) : undefined
    });

    if (startDate) tripPlan.startDate = startDate;
    if (endDate) tripPlan.endDate = endDate;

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

    const result = await refineTripPlan({
      existingItinerary,
      instruction,
      destination: destination || existingItinerary.destination || 'Goa',
      currency: currency || 'INR',
      maxBudget: maxBudget ? parseFloat(maxBudget) : null,
      existingChecklist: existingChecklist || null,
      weatherSnapshot: weatherSnapshot || null
    });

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
      upgradeDetails
    } = req.body;

    if (!destination || !duration || !itinerary) {
      return res.status(400).json({ message: 'Destination, duration, and itinerary are required to save a trip' });
    }

    const parsedDuration = parseInt(duration, 10);
    const parsedTravelerCount = travelerCount ? Math.max(parseInt(travelerCount, 10) || 1, 1) : 1;
    const rawMax = maxBudget !== null && maxBudget !== undefined && maxBudget !== '' ? parseFloat(maxBudget) : null;
    const parsedMaxBudget = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : null;
    const rawTier = String(budget || 'moderate').trim().toLowerCase();
    const effectiveTier = ['budget', 'moderate', 'luxury'].includes(rawTier) ? rawTier : 'moderate';
    const effectivePlanType = planType === 'strict' || planType === 'enhanced' ? planType : null;
    const effectiveCurrency = (currency || estimatedCost?.currency) === 'USD' ? 'USD' : 'INR';

    // Server-side deterministic calculation-only check (preserves manually edited activity prices)
    const effectiveMaxForCalc = effectivePlanType === 'enhanced' ? null : parsedMaxBudget;
    const allocation = effectiveMaxForCalc
      ? allocateAdaptiveBudget({
          preferredTier: effectiveTier,
          maxBudget: effectiveMaxForCalc,
          travelerCount: parsedTravelerCount,
          duration: parsedDuration,
          currency: effectiveCurrency
        })
      : null;

    const validatedEstimatedCost = calculateBudgetOnly({
      plan: { itinerary },
      tier: effectiveTier,
      maxBudget: effectiveMaxForCalc,
      travelerCount: parsedTravelerCount,
      duration: parsedDuration,
      currency: effectiveCurrency,
      allocation
    });

    const trip = await Trip.create({
      user: req.user._id,
      destination: String(destination).trim(),
      country: country ? String(country).trim() : 'India',
      duration: parsedDuration,
      budget: effectiveTier,
      planType: effectivePlanType,
      maxBudget: parsedMaxBudget,
      travelers: travelers || 'solo',
      travelerCount: parsedTravelerCount,
      interests: Array.isArray(interests) ? interests : [],
      summary: summary || '',
      estimatedCost: validatedEstimatedCost,
      upgradeDetails: upgradeDetails || undefined,
      itinerary: itinerary || [],
      startDate: startDate !== undefined ? startDate : null,
      endDate: endDate !== undefined ? endDate : null,
      generationSource: generationSource || 'procedural-fallback',
      groundingUsed: !!groundingUsed,
      sources: Array.isArray(sources) ? sources : [],
      weatherSnapshot: weatherSnapshot !== undefined ? weatherSnapshot : null,
      packingChecklist: Array.isArray(packingChecklist) ? packingChecklist : [],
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
      planType
    } = req.body;

    const hasBudgetAffectingChange =
      itinerary !== undefined ||
      maxBudget !== undefined ||
      duration !== undefined ||
      travelerCount !== undefined ||
      budget !== undefined ||
      currency !== undefined ||
      planType !== undefined;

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

    if (hasBudgetAffectingChange) {
      const effectiveMaxForCalc = trip.planType === 'enhanced' ? null : trip.maxBudget;
      const allocation = effectiveMaxForCalc
        ? allocateAdaptiveBudget({
            preferredTier: trip.budget || 'moderate',
            maxBudget: effectiveMaxForCalc,
            travelerCount: trip.travelerCount || 1,
            duration: trip.duration || 3,
            currency: effectiveCurrency
          })
        : null;

      trip.estimatedCost = calculateBudgetOnly({
        plan: { itinerary: trip.itinerary },
        tier: trip.budget || 'moderate',
        maxBudget: effectiveMaxForCalc,
        travelerCount: trip.travelerCount || 1,
        duration: trip.duration || 3,
        currency: effectiveCurrency,
        allocation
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

    res.status(200).json({
      success: true,
      data: trip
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
      planType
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

    const effectiveMaxForCalc = effectivePlanType === 'enhanced' ? null : parsedMaxBudget;
    const allocation = effectiveMaxForCalc
      ? allocateAdaptiveBudget({
          preferredTier: rawTier,
          maxBudget: effectiveMaxForCalc,
          travelerCount: parsedTravelerCount,
          duration: parsedDuration,
          currency: rawCurrency
        })
      : null;

    const recalculatedCost = calculateBudgetOnly({
      plan: { itinerary },
      tier: rawTier,
      maxBudget: effectiveMaxForCalc,
      travelerCount: parsedTravelerCount,
      duration: parsedDuration,
      currency: rawCurrency,
      allocation
    });

    res.status(200).json({
      success: true,
      data: {
        estimatedCost: recalculatedCost,
        planType: effectivePlanType,
        budget: rawTier,
        currency: rawCurrency,
        maxBudget: parsedMaxBudget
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

module.exports = {
  generateTrip,
  refineTrip,
  recalculateBudget,
  saveTrip,
  updateTrip,
  getUserTrips,
  getTripById,
  deleteTrip,
  getWeather
};

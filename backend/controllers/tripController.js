const Trip = require('../models/Trip');
const { generateTripPlan, refineTripPlan } = require('../services/aiService');
const { getDestinationWeather } = require('../services/weatherService');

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
    const { existingItinerary, instruction, destination, currency, maxBudget } = req.body;

    if (!existingItinerary || !instruction) {
      return res.status(400).json({ message: 'Existing itinerary and refinement instruction are required' });
    }

    const result = await refineTripPlan({
      existingItinerary,
      instruction,
      destination: destination || existingItinerary.destination || 'Goa',
      currency: currency || 'INR',
      maxBudget: maxBudget ? parseFloat(maxBudget) : null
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
      duration,
      budget,
      travelers,
      travelerCount,
      interests,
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
      coordinates
    } = req.body;

    if (!destination || !duration || !itinerary) {
      return res.status(400).json({ message: 'Destination, duration, and itinerary are required to save a trip' });
    }

    const trip = await Trip.create({
      user: req.user._id,
      destination,
      duration: parseInt(duration, 10),
      budget: budget || 'moderate',
      travelers: travelers || 'solo',
      travelerCount: travelerCount ? parseInt(travelerCount, 10) : 1,
      interests: Array.isArray(interests) ? interests : [],
      summary: summary || '',
      estimatedCost: estimatedCost || {},
      itinerary: itinerary || [],
      startDate: startDate || null,
      endDate: endDate || null,
      generationSource: generationSource || 'procedural-fallback',
      groundingUsed: !!groundingUsed,
      sources: Array.isArray(sources) ? sources : [],
      weatherSnapshot: weatherSnapshot || null,
      packingChecklist: Array.isArray(packingChecklist) ? packingChecklist : [],
      coordinates: coordinates || null,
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
      weatherSnapshot
    } = req.body;

    if (itinerary) trip.itinerary = itinerary;
    if (summary !== undefined) trip.summary = summary;
    if (estimatedCost) trip.estimatedCost = estimatedCost;
    if (packingChecklist) trip.packingChecklist = packingChecklist;
    if (weatherSnapshot) trip.weatherSnapshot = weatherSnapshot;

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
    const weather = await getDestinationWeather(destination);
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

module.exports = {
  generateTrip,
  refineTrip,
  saveTrip,
  updateTrip,
  getUserTrips,
  getTripById,
  deleteTrip,
  getWeather
};

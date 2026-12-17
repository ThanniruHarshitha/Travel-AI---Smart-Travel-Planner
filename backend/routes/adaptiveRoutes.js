const express = require('express');
const mongoose = require('mongoose');
const Trip = require('../models/Trip');
const { protect } = require('../middleware/authMiddleware');
const { generateAdaptiveProposal, approveAdaptiveProposal } = require('../services/adaptiveReplanService');

const router = express.Router();
router.use(protect);

async function loadOwnedTrip(tripId, userId, res) {
  if (!mongoose.Types.ObjectId.isValid(tripId)) {
    res.status(400).json({ message: 'Invalid trip ID format.' });
    return null;
  }
  const trip = await Trip.findById(tripId);
  if (!trip) {
    res.status(404).json({ message: 'Trip not found.' });
    return null;
  }
  if (String(trip.user) !== String(userId)) {
    res.status(403).json({ message: 'Not authorized to access this trip.' });
    return null;
  }
  return trip;
}

router.get('/:tripId/status', async (req, res) => {
  try {
    const trip = await loadOwnedTrip(req.params.tripId, req.user._id, res);
    if (!trip) return;
    return res.status(200).json({
      success: true,
      data: {
        tripId: trip._id,
        itineraryVersion: trip.itineraryVersion || 1,
        completedDays: trip.completedDays || [],
        adaptiveAlerts: trip.adaptiveAlerts || [],
        adaptiveProposals: trip.adaptiveProposals || [],
        adaptiveRevisionHistory: trip.adaptiveRevisionHistory || []
      }
    });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to load adaptive status', error: err.message });
  }
});

router.post('/:tripId/complete-day', async (req, res) => {
  try {
    const trip = await loadOwnedTrip(req.params.tripId, req.user._id, res);
    if (!trip) return;
    const dayNum = parseInt(req.body?.day, 10);
    const completed = req.body?.completed !== false;
    if (!Number.isFinite(dayNum) || dayNum < 1 || dayNum > (trip.duration || 14)) {
      return res.status(400).json({ message: 'Valid day number is required.' });
    }
    const set = new Set((trip.completedDays || []).map(Number));
    if (completed) set.add(dayNum);
    else set.delete(dayNum);
    trip.completedDays = Array.from(set).sort((a, b) => a - b);
    await trip.save();
    return res.status(200).json({ success: true, data: trip });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to update completed day', error: err.message });
  }
});

router.post('/:tripId/check', async (req, res) => {
  try {
    const trip = await loadOwnedTrip(req.params.tripId, req.user._id, res);
    if (!trip) return;
    const { userReportedDisruption = null, simulation = null, refreshWeather = true } = req.body || {};

    const result = await generateAdaptiveProposal({
      trip,
      userReportedDisruption,
      simulation,
      refreshWeather
    });

    if (result.weatherSnapshot) {
      trip.weatherSnapshot = result.weatherSnapshot;
    }

    const existingKeys = new Set((trip.adaptiveAlerts || []).map((a) => a.dedupeKey));
    const newAlerts = (result.disruptions || []).filter((d) => !existingKeys.has(d.dedupeKey));
    if (newAlerts.length > 0) {
      trip.adaptiveAlerts = [...newAlerts, ...(trip.adaptiveAlerts || [])].slice(0, 30);
      trip.markModified('adaptiveAlerts');
    }

    if (result.proposal) {
      trip.adaptiveProposals = [result.proposal, ...(trip.adaptiveProposals || [])].slice(0, 15);
      trip.markModified('adaptiveProposals');
    }

    await trip.save();
    return res.status(200).json({
      success: true,
      data: {
        trip,
        hasDisruption: result.hasDisruption,
        disruptions: result.disruptions,
        proposal: result.proposal,
        message: result.message || null
      }
    });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to run adaptive check', error: err.message });
  }
});

router.post('/:tripId/proposals/:proposalId/approve', async (req, res) => {
  try {
    const trip = await loadOwnedTrip(req.params.tripId, req.user._id, res);
    if (!trip) return;
    const updatedTrip = await approveAdaptiveProposal({
      trip,
      proposalId: req.params.proposalId,
      userId: req.user._id
    });
    return res.status(200).json({ success: true, data: updatedTrip });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ message: err.message || 'Failed to approve proposal' });
  }
});

router.post('/:tripId/proposals/:proposalId/reject', async (req, res) => {
  try {
    const trip = await loadOwnedTrip(req.params.tripId, req.user._id, res);
    if (!trip) return;
    const proposals = Array.isArray(trip.adaptiveProposals) ? trip.adaptiveProposals : [];
    const idx = proposals.findIndex((p) => p.proposalId === req.params.proposalId);
    if (idx === -1) {
      return res.status(404).json({ message: 'Adaptive proposal not found.' });
    }
    if (proposals[idx].status !== 'pending') {
      return res.status(409).json({ message: `Proposal already ${proposals[idx].status}.` });
    }
    proposals[idx] = { ...proposals[idx], status: 'rejected', rejectedAt: new Date().toISOString() };
    trip.adaptiveProposals = proposals;
    trip.markModified('adaptiveProposals');
    await trip.save();
    return res.status(200).json({ success: true, data: trip });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to reject proposal', error: err.message });
  }
});

module.exports = router;

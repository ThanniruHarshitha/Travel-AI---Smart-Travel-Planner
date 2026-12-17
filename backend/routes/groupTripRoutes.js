const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const {
  listGroupTrips,
  createGroupTrip,
  joinGroupTrip,
  getGroupTrip,
  updateGroupSettings,
  updatePreferences,
  leaveGroupTrip,
  generateItinerary,
  voteOnProposal,
  mediatePreferences,
  finalizeGroupTrip,
  acknowledgeSafetyAlert,
  deleteGroupTrip
} = require('../controllers/groupTripController');

const router = express.Router();
router.use(protect);

router.route('/')
  .get(listGroupTrips)
  .post(createGroupTrip);
router.post('/join', joinGroupTrip);
router.get('/:id', getGroupTrip);
router.patch('/:id/settings', updateGroupSettings);
router.patch('/:id/preferences', updatePreferences);
router.post('/:id/leave', leaveGroupTrip);
router.post('/:id/generate', generateItinerary);
router.post('/:id/vote', voteOnProposal);
router.post('/:id/mediate', mediatePreferences);
router.post('/:id/finalize', finalizeGroupTrip);
router.post('/:id/safety-alerts/:alertId/acknowledge', acknowledgeSafetyAlert);
router.delete('/:id', deleteGroupTrip);

module.exports = router;

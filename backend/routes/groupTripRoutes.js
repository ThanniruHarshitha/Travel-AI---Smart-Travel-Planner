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
  removeMember,
  generateItinerary,
  voteOnProposal,
  mediatePreferences,
  finalizeGroupTrip,
  acknowledgeSafetyAlert,
  updateSosLocation,
  manageSosAlert,
  submitChangeRequest,
  updateChangeRequest,
  withdrawChangeRequest,
  suggestDaySubgroups,
  respondToSubgroupPlan,
  approveSubgroupPlan,
  proposeGroupAdaptiveRevision,
  approveGroupAdaptiveRevision,
  rejectGroupAdaptiveRevision,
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
router.delete('/:id/members/:memberId', removeMember);
router.post('/:id/generate', generateItinerary);
router.post('/:id/vote', voteOnProposal);
router.post('/:id/mediate', mediatePreferences);
router.post('/:id/finalize', finalizeGroupTrip);
router.post('/:id/safety-alerts/:alertId/acknowledge', acknowledgeSafetyAlert);
router.post('/:id/safety-alerts/:alertId/location', updateSosLocation);
router.post('/:id/safety-alerts/:alertId/:action', manageSosAlert);
router.post('/:id/change-requests', submitChangeRequest);
router.patch('/:id/change-requests/:requestId', updateChangeRequest);
router.delete('/:id/change-requests/:requestId', withdrawChangeRequest);
router.post('/:id/subgroups/suggest', suggestDaySubgroups);
router.post('/:id/subgroups/:subgroupPlanId/respond', respondToSubgroupPlan);
router.post('/:id/subgroups/:subgroupPlanId/approve', approveSubgroupPlan);
router.post('/:id/adaptive-propose', proposeGroupAdaptiveRevision);
router.post('/:id/adaptive-approve/:proposalId', approveGroupAdaptiveRevision);
router.post('/:id/adaptive-reject/:proposalId', rejectGroupAdaptiveRevision);
router.delete('/:id', deleteGroupTrip);

module.exports = router;

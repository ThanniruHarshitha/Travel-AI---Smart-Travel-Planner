const express = require('express');
const router = express.Router();
const {
  generateTrip,
  refineTrip,
  recalculateBudget,
  saveTrip,
  updateTrip,
  getUserTrips,
  getTripById,
  deleteTrip,
  translateTrip
} = require('../controllers/tripController');
const { protect } = require('../middleware/authMiddleware');

// All trip routes require authentication
router.use(protect);

router.post('/generate', generateTrip);
router.post('/refine', refineTrip);
router.post('/recalculate-budget', recalculateBudget);
router.post('/translate', translateTrip);

router.route('/')
  .post(saveTrip)
  .get(getUserTrips);

router.route('/:id')
  .get(getTripById)
  .put(updateTrip)
  .delete(deleteTrip);

module.exports = router;

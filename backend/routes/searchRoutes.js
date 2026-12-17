const express = require('express');
const { searchFlights, searchHotels, estimateTransport, recommendDestinationsHandler } = require('../controllers/searchController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);
router.post('/flights', searchFlights);
router.post('/hotels', searchHotels);
router.post('/transport-estimate', estimateTransport);
router.post('/destinations', recommendDestinationsHandler);

module.exports = router;

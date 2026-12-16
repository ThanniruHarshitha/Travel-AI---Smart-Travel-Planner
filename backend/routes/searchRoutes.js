const express = require('express');
const { searchFlights, estimateTransport } = require('../controllers/searchController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);
router.post('/flights', searchFlights);
router.post('/transport-estimate', estimateTransport);

module.exports = router;

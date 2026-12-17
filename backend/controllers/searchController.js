const { searchSerpApi } = require('../services/travelSearchService');
const { estimateIntercityTransportAsync } = require('../services/intercityTransportService');
const { recommendDestinations } = require('../services/destinationRecommendationService');

const isValidDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const isCountInRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

const countryByCurrency = {
  USD: 'us',
  INR: 'in'
};

function buildGoogleFlightsUrl({ origin, destination, departureDate, returnDate, tripType, currency }) {
  const route = `flights from ${origin} to ${destination} on ${departureDate}`;
  const q = tripType === 'round_trip' ? `${route} through ${returnDate}` : route;
  return `https://www.google.com/travel/flights?${new URLSearchParams({ q, curr: currency }).toString()}`;
}

const searchFlights = async (req, res) => {
  const {
    origin,
    destination,
    departureDate,
    returnDate,
    tripType = 'round_trip',
    adults = 1,
    children = 0,
    cabinClass = 'economy',
    currency = 'INR'
  } = req.body || {};

  const cabinTypes = {
    economy: '1',
    premium_economy: '2',
    business: '3',
    first: '4'
  };

  const parsedAdults = Number(adults);
  const parsedChildren = Number(children);

  if (
    typeof origin !== 'string' ||
    !/^[a-z]{3}$/i.test(origin.trim()) ||
    typeof destination !== 'string' ||
    !/^[a-z]{3}$/i.test(destination.trim()) ||
    origin.trim().toUpperCase() === destination.trim().toUpperCase() ||
    !isValidDate(departureDate) ||
    (tripType !== 'one_way' && tripType !== 'round_trip') ||
    (tripType === 'round_trip' && (!isValidDate(returnDate) || returnDate < departureDate)) ||
    !isCountInRange(parsedAdults, 1, 9) ||
    !isCountInRange(parsedChildren, 0, 8) ||
    !cabinTypes[cabinClass] ||
    !['USD', 'INR'].includes(currency)
  ) {
    return res.status(400).json({ message: 'Please provide valid flight search details (3-letter IATA codes, valid dates, and INR/USD currency).' });
  }

  const cleanOrigin = origin.trim().toUpperCase();
  const cleanDest = destination.trim().toUpperCase();
  const externalSearchUrl = buildGoogleFlightsUrl({
    origin: cleanOrigin,
    destination: cleanDest,
    departureDate,
    returnDate,
    tripType,
    currency
  });

  const parameters = {
    engine: 'google_flights',
    departure_id: cleanOrigin,
    arrival_id: cleanDest,
    outbound_date: departureDate,
    adults: String(parsedAdults),
    children: String(parsedChildren),
    travel_class: cabinTypes[cabinClass],
    currency,
    hl: 'en',
    gl: countryByCurrency[currency],
    show_hidden: 'true',
    type: tripType === 'round_trip' ? '1' : '2'
  };

  if (tripType === 'round_trip') {
    parameters.return_date = returnDate;
  }

  try {
    const results = await searchSerpApi(parameters, { timeoutMs: 25000 });
    return res.status(200).json({
      providerAvailable: true,
      fallbackOnly: false,
      provider: 'SerpApi Google Flights',
      externalSearchUrl,
      ...results
    });
  } catch (error) {
    if (error.code === 'SERPAPI_NOT_CONFIGURED') {
      return res.status(200).json({
        providerAvailable: false,
        fallbackOnly: true,
        provider: null,
        externalSearchUrl,
        message: 'Live flight search is not configured (SERPAPI_API_KEY missing). Use the Google Flights discovery link instead.',
        best_flights: [],
        other_flights: []
      });
    }

    if (error.code === 'SERPAPI_TIMEOUT') {
      return res.status(504).json({
        providerAvailable: false,
        externalSearchUrl,
        message: 'Flight search timed out. Please try again or use the external Google Flights link.'
      });
    }

    console.error('Flight search failed:', error.message);
    return res.status(502).json({
      providerAvailable: false,
      externalSearchUrl,
      message: 'Unable to load live flight results right now. Use the external Google Flights link or try again.'
    });
  }
};

const estimateTransport = async (req, res) => {
  const {
    source = null,
    destination,
    travelerCount = 1,
    transportPreference = 'recommend',
    journeyType = 'round_trip',
    currency = 'INR',
    sourceCoordinates = null,
    destinationCoordinates = null
  } = req.body || {};

  if (typeof destination !== 'string' || !destination.trim()) {
    return res.status(400).json({ message: 'Destination is required for transportation estimation.' });
  }

  if (source !== null && source !== undefined && source !== '' && (typeof source !== 'string' || !source.trim())) {
    return res.status(400).json({ message: 'Source cannot be whitespace only.' });
  }

  const parsedCount = parseInt(travelerCount, 10);
  if (!Number.isFinite(parsedCount) || parsedCount < 1 || parsedCount > 50) {
    return res.status(400).json({ message: 'Traveler count must be between 1 and 50.' });
  }

  if (!['recommend', 'flight', 'train', 'bus', 'car', 'self_arranged'].includes(transportPreference)) {
    return res.status(400).json({ message: 'Invalid transportPreference.' });
  }

  if (!['round_trip', 'one_way'].includes(journeyType)) {
    return res.status(400).json({ message: 'Invalid journeyType.' });
  }

  if (!['INR', 'USD'].includes(String(currency).toUpperCase())) {
    return res.status(400).json({ message: 'Currency must be INR or USD.' });
  }

  const estimate = await estimateIntercityTransportAsync({
    source: source ? source.trim() : null,
    destination: destination.trim(),
    travelerCount: parsedCount,
    transportPreference,
    journeyType,
    currency: String(currency).toUpperCase(),
    sourceCoordinates,
    destinationCoordinates
  });

  if (estimate.status === 'invalid_route') {
    return res.status(400).json({
      message: estimate.limitations[0] || 'Origin and destination cannot be identical.',
      data: estimate
    });
  }

  return res.status(200).json({
    success: true,
    data: estimate
  });
};

const searchHotels = async (req, res) => {
  const {
    destination,
    checkInDate,
    checkOutDate,
    adults = 1,
    children = 0,
    rooms = 1,
    currency = 'INR'
  } = req.body || {};

  const normalizedCurrency = String(currency || 'INR').toUpperCase();
  const parsedAdults = parseInt(adults, 10);
  const parsedChildren = parseInt(children, 10);
  const parsedRooms = parseInt(rooms, 10);

  if (
    typeof destination !== 'string' ||
    !destination.trim() ||
    !isValidDate(checkInDate) ||
    !isValidDate(checkOutDate) ||
    checkOutDate <= checkInDate ||
    !isCountInRange(parsedAdults, 1, 9) ||
    !isCountInRange(parsedChildren, 0, 8) ||
    !isCountInRange(parsedRooms, 1, 8) ||
    !['INR', 'USD'].includes(normalizedCurrency)
  ) {
    return res.status(400).json({
      message: 'Please provide valid hotel search details (destination, valid check-in/check-out dates with check-out after check-in, adults 1-9, children 0-8, rooms 1-8, and INR/USD currency).'
    });
  }

  const cleanDest = destination.trim();
  const externalSearchUrl = `https://www.google.com/travel/hotels?q=${encodeURIComponent(cleanDest)}&checkin=${encodeURIComponent(checkInDate)}&checkout=${encodeURIComponent(checkOutDate)}&adults=${parsedAdults}&curr=${normalizedCurrency}`;

  const parameters = {
    engine: 'google_hotels',
    q: cleanDest,
    check_in_date: checkInDate,
    check_out_date: checkOutDate,
    adults: String(parsedAdults),
    children: String(parsedChildren),
    currency: normalizedCurrency,
    hl: 'en',
    gl: countryByCurrency[normalizedCurrency]
  };

  try {
    const results = await searchSerpApi(parameters, { timeoutMs: 20000 });
    const properties = Array.isArray(results?.properties) ? results.properties : [];
    return res.status(200).json({
      providerAvailable: true,
      fallbackOnly: false,
      provider: 'SerpApi Google Hotels',
      externalSearchUrl,
      roomsRequested: parsedRooms,
      properties,
      ...results
    });
  } catch (error) {
    if (error.code === 'SERPAPI_NOT_CONFIGURED') {
      return res.status(200).json({
        providerAvailable: false,
        fallbackOnly: true,
        provider: null,
        externalSearchUrl,
        message: 'Live hotel search is not configured (SERPAPI_API_KEY missing). Use the external discovery links instead.',
        properties: []
      });
    }

    if (error.code === 'SERPAPI_TIMEOUT') {
      return res.status(504).json({
        providerAvailable: false,
        externalSearchUrl,
        message: 'Hotel search timed out. Please try again or use the external Google Hotels link.'
      });
    }

    console.error('Hotel search failed:', error.message);
    return res.status(502).json({
      providerAvailable: false,
      externalSearchUrl,
      message: 'Unable to load live hotel results right now. Use the external Google Hotels link or try again.'
    });
  }
};

const recommendDestinationsHandler = async (req, res) => {
  try {
    const body = req.body || {};
    const hasTravelMonth = body.travelMonth !== undefined && body.travelMonth !== null && String(body.travelMonth).trim() !== '';
    if (hasTravelMonth) {
      const rawMonth = String(body.travelMonth).trim();
      const currentMonth = new Date().toISOString().slice(0, 7);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth)) {
        return res.status(400).json({ message: 'Valid travelMonth (YYYY-MM) is required.' });
      }
      if (rawMonth < currentMonth) {
        return res.status(400).json({ message: 'Travel month cannot be in the past.' });
      }
    }
    const result = await recommendDestinations(body);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('Destination recommendation failed:', error.message);
    return res.status(500).json({ message: 'Failed to recommend destinations', error: error.message });
  }
};

module.exports = { searchFlights, searchHotels, estimateTransport, recommendDestinationsHandler };

/**
 * Deterministic Intercity Transportation Estimation & Route Suitability Service
 *
 * Stage 4 Contract:
 * - Provides reproducible, explainable intercity cost ranges and reference estimates
 *   without inventing schedules, operators, ticket availability, or coordinates.
 * - Explicitly separates destination-only itinerary costs (budgetService.js) from
 *   intercity journey estimates so Stage 5 can reserve intercity costs cleanly.
 */

const { KNOWN_COORDINATES } = require('../utils/geoUtils');

const RATE_ASSUMPTIONS = {
  inrPerUsd: 84,
  roadDetourFactor: 1.22,
  flight: {
    shortHaulThresholdKm: 1500,
    shortHaulBaseInr: 1800,
    shortHaulPerKmInr: 4.2,
    longHaulBaseInr: 4500,
    longHaulPerKmInr: 5.2,
    minMultiplier: 0.8,
    maxMultiplier: 1.38
  },
  train: {
    baseInr: 180,
    perKmInr: 1.15,
    minMultiplier: 0.7,
    maxMultiplier: 1.55
  },
  bus: {
    baseInr: 150,
    perKmInr: 1.45,
    minMultiplier: 0.75,
    maxMultiplier: 1.4
  },
  car: {
    vehicleCapacity: 4,
    fuelEfficiencyKmPerLitre: 15,
    fuelPriceInrPerLitre: 102,
    tollInrPerKm: 1.65,
    minMultiplier: 0.9,
    maxMultiplier: 1.2
  }
};

const INTERCITY_LOCATIONS = {
  ...KNOWN_COORDINATES,
  newdelhi: { lat: 28.6139, lng: 77.2090, country: 'India', currency: 'INR', iata: 'DEL', label: 'New Delhi' },
  delhi: { lat: 28.6139, lng: 77.2090, country: 'India', currency: 'INR', iata: 'DEL', label: 'Delhi' },
  mumbai: { lat: 19.0760, lng: 72.8777, country: 'India', currency: 'INR', iata: 'BOM', label: 'Mumbai' },
  bangalore: { lat: 12.9716, lng: 77.5946, country: 'India', currency: 'INR', iata: 'BLR', label: 'Bengaluru' },
  bengaluru: { lat: 12.9716, lng: 77.5946, country: 'India', currency: 'INR', iata: 'BLR', label: 'Bengaluru' },
  hyderabad: { lat: 17.3850, lng: 78.4867, country: 'India', currency: 'INR', iata: 'HYD', label: 'Hyderabad' },
  chennai: { lat: 13.0827, lng: 80.2707, country: 'India', currency: 'INR', iata: 'MAA', label: 'Chennai' },
  kolkata: { lat: 22.5726, lng: 88.3639, country: 'India', currency: 'INR', iata: 'CCU', label: 'Kolkata' },
  goa: { lat: 15.2993, lng: 74.1240, country: 'India', currency: 'INR', iata: 'GOI', label: 'Goa' },
  manali: { lat: 32.2432, lng: 77.1892, country: 'India', currency: 'INR', iata: 'KUU', label: 'Manali' },
  srisailam: {
    lat: 16.0733,
    lng: 78.8687,
    country: 'India',
    currency: 'INR',
    iata: null,
    noAirport: true,
    noRail: true,
    nearestAirport: 'Hyderabad (HYD)',
    nearestRail: 'Markapur Road / Kurnool',
    label: 'Srisailam'
  },
  tirupati: { lat: 13.6288, lng: 79.4192, country: 'India', currency: 'INR', iata: 'TIR', label: 'Tirupati' },
  tirupathi: { lat: 13.6288, lng: 79.4192, country: 'India', currency: 'INR', iata: 'TIR', label: 'Tirupati' },
  pune: { lat: 18.5204, lng: 73.8567, country: 'India', currency: 'INR', iata: 'PNQ', label: 'Pune' },
  ahmedabad: { lat: 23.0225, lng: 72.5714, country: 'India', currency: 'INR', iata: 'AMD', label: 'Ahmedabad' },
  jaipur: { lat: 26.9124, lng: 75.7873, country: 'India', currency: 'INR', iata: 'JAI', label: 'Jaipur' },
  udaipur: { lat: 24.5854, lng: 73.7125, country: 'India', currency: 'INR', iata: 'UDR', label: 'Udaipur' },
  varanasi: { lat: 25.3176, lng: 82.9739, country: 'India', currency: 'INR', iata: 'VNS', label: 'Varanasi' },
  kochi: { lat: 9.9312, lng: 76.2673, country: 'India', currency: 'INR', iata: 'COK', label: 'Kochi' },
  kerala: { lat: 9.9312, lng: 76.2673, country: 'India', currency: 'INR', iata: 'COK', label: 'Kerala' },
  amritsar: { lat: 31.6340, lng: 74.8723, country: 'India', currency: 'INR', iata: 'ATQ', label: 'Amritsar' },
  srinagar: { lat: 34.0837, lng: 74.7973, country: 'India', currency: 'INR', iata: 'SXR', label: 'Srinagar' },
  kashmir: { lat: 34.0837, lng: 74.7973, country: 'India', currency: 'INR', iata: 'SXR', label: 'Kashmir' },
  ladakh: { lat: 34.1526, lng: 77.5771, country: 'India', currency: 'INR', iata: 'IXL', label: 'Ladakh' },
  leh: { lat: 34.1526, lng: 77.5771, country: 'India', currency: 'INR', iata: 'IXL', label: 'Leh' },
  chandigarh: { lat: 30.7333, lng: 76.7794, country: 'India', currency: 'INR', iata: 'IXC', label: 'Chandigarh' },
  visakhapatnam: { lat: 17.6868, lng: 83.2185, country: 'India', currency: 'INR', iata: 'VTZ', label: 'Visakhapatnam' },
  lucknow: { lat: 26.8467, lng: 80.9462, country: 'India', currency: 'INR', iata: 'LKO', label: 'Lucknow' },
  mysuru: { lat: 12.2958, lng: 76.6394, country: 'India', currency: 'INR', iata: 'MYQ', label: 'Mysuru' },
  madurai: { lat: 9.9252, lng: 78.1198, country: 'India', currency: 'INR', iata: 'IXM', label: 'Madurai' },
  indore: { lat: 22.7196, lng: 75.8577, country: 'India', currency: 'INR', iata: 'IDR', label: 'Indore' },
  bhopal: { lat: 23.2599, lng: 77.4126, country: 'India', currency: 'INR', iata: 'BHO', label: 'Bhopal' },
  patna: { lat: 25.5941, lng: 85.1376, country: 'India', currency: 'INR', iata: 'PAT', label: 'Patna' },
  guwahati: { lat: 26.1445, lng: 91.7362, country: 'India', currency: 'INR', iata: 'GAU', label: 'Guwahati' },
  bhubaneswar: { lat: 20.2961, lng: 85.8245, country: 'India', currency: 'INR', iata: 'BBI', label: 'Bhubaneswar' },
  andaman: { lat: 11.6234, lng: 92.7265, country: 'India', currency: 'INR', iata: 'IXZ', island: true, label: 'Andaman Islands' },
  lakshadweep: { lat: 10.5667, lng: 72.6417, country: 'India', currency: 'INR', iata: 'AGX', island: true, label: 'Lakshadweep' },
  paris: { lat: 48.8566, lng: 2.3522, country: 'France', currency: 'EUR', iata: 'CDG', label: 'Paris' },
  london: { lat: 51.5074, lng: -0.1278, country: 'UK', currency: 'GBP', iata: 'LHR', label: 'London' },
  rome: { lat: 41.9028, lng: 12.4964, country: 'Italy', currency: 'EUR', iata: 'FCO', label: 'Rome' },
  zurich: { lat: 47.3769, lng: 8.5417, country: 'Switzerland', currency: 'CHF', iata: 'ZRH', label: 'Zurich' },
  amsterdam: { lat: 52.3676, lng: 4.9041, country: 'Netherlands', currency: 'EUR', iata: 'AMS', label: 'Amsterdam' },
  berlin: { lat: 52.5200, lng: 13.4050, country: 'Germany', currency: 'EUR', iata: 'BER', label: 'Berlin' },
  newyork: { lat: 40.7128, lng: -74.0060, country: 'USA', currency: 'USD', iata: 'JFK', label: 'New York' },
  losangeles: { lat: 34.0522, lng: -118.2437, country: 'USA', currency: 'USD', iata: 'LAX', label: 'Los Angeles' },
  chicago: { lat: 41.8781, lng: -87.6298, country: 'USA', currency: 'USD', iata: 'ORD', label: 'Chicago' },
  toronto: { lat: 43.6532, lng: -79.3832, country: 'Canada', currency: 'CAD', iata: 'YYZ', label: 'Toronto' },
  dubai: { lat: 25.2048, lng: 55.2708, country: 'UAE', currency: 'AED', iata: 'DXB', label: 'Dubai' },
  singapore: { lat: 1.3521, lng: 103.8198, country: 'Singapore', currency: 'SGD', iata: 'SIN', label: 'Singapore' },
  tokyo: { lat: 35.6762, lng: 139.6503, country: 'Japan', currency: 'USD', iata: 'HND', island: true, label: 'Tokyo' },
  bangkok: { lat: 13.7563, lng: 100.5018, country: 'Thailand', currency: 'THB', iata: 'BKK', label: 'Bangkok' },
  bali: { lat: -8.4095, lng: 115.1889, country: 'Indonesia', currency: 'USD', iata: 'DPS', island: true, label: 'Bali' },
  sydney: { lat: -33.8688, lng: 151.2093, country: 'Australia', currency: 'AUD', iata: 'SYD', island: true, label: 'Sydney' },
  kathmandu: { lat: 27.7172, lng: 85.3240, country: 'Nepal', currency: 'NPR', iata: 'KTM', label: 'Kathmandu' },
  colombo: { lat: 6.9271, lng: 79.8612, country: 'Sri Lanka', currency: 'LKR', iata: 'CMB', island: true, label: 'Colombo' }
};

const CURATED_ROUTE_DISTANCES_KM = {
  'delhi|manali': 540,
  'goa|hyderabad': 660,
  'goa|mumbai': 590,
  'hyderabad|srisailam': 215,
  'hyderabad|tirupati': 560,
  'bangalore|goa': 560,
  'bangalore|mysuru': 145,
  'chennai|tirupati': 135,
  'delhi|jaipur': 280,
  'mumbai|pune': 150
};

const OVERLAND_GROUPS = {
  India: 'south_asia_mainland',
  Nepal: 'south_asia_mainland',
  France: 'continental_europe',
  Italy: 'continental_europe',
  Germany: 'continental_europe',
  Switzerland: 'continental_europe',
  Netherlands: 'continental_europe',
  USA: 'north_america',
  Canada: 'north_america'
};

function normalizeLocationKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function resolveKnownLocation(rawInput, providedCoords = null) {
  if (!rawInput || typeof rawInput !== 'string' || !rawInput.trim()) return null;
  const trimmed = rawInput.trim();
  const key = normalizeLocationKey(trimmed);
  const match = INTERCITY_LOCATIONS[key];

  if (match) {
    return {
      input: trimmed,
      normalized: match.label || trimmed,
      key,
      lat: match.lat,
      lng: match.lng,
      country: match.country,
      iata: match.iata || null,
      island: Boolean(match.island),
      noAirport: Boolean(match.noAirport),
      noRail: Boolean(match.noRail),
      nearestAirport: match.nearestAirport || null,
      nearestRail: match.nearestRail || null
    };
  }

  if (Number.isFinite(providedCoords?.lat) && Number.isFinite(providedCoords?.lng)) {
    return {
      input: trimmed,
      normalized: trimmed,
      key,
      lat: Number(providedCoords.lat),
      lng: Number(providedCoords.lng),
      country: providedCoords.country || null,
      iata: null,
      island: false
    };
  }

  return null;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function convertFromInr(amountInr, currency) {
  if (!Number.isFinite(amountInr)) return null;
  if (currency === 'USD') {
    if (amountInr === 0) return 0;
    return Math.max(Math.round(amountInr / RATE_ASSUMPTIONS.inrPerUsd), 1);
  }
  return Math.round(amountInr);
}

function isOverlandConnected(srcLoc, dstLoc) {
  if (!srcLoc || !dstLoc) return { supported: false, reason: 'Location coordinates or country could not be verified.' };
  if (srcLoc.island || dstLoc.island) {
    return {
      supported: false,
      reason: `Direct overland rail/bus/car routes are not available for island destinations (${srcLoc.island ? srcLoc.normalized : dstLoc.normalized}).`
    };
  }
  const srcGroup = OVERLAND_GROUPS[srcLoc.country];
  const dstGroup = OVERLAND_GROUPS[dstLoc.country];
  if (!srcGroup || !dstGroup || srcGroup !== dstGroup) {
    return {
      supported: false,
      reason: `Direct overland bus, train, or car travel is not supported between ${srcLoc.country || srcLoc.normalized} and ${dstLoc.country || dstLoc.normalized}.`
    };
  }
  return { supported: true, reason: null };
}

function buildExternalSearchLinks({ source, destination, srcLoc, dstLoc, journeyType }) {
  const fromLabel = srcLoc?.normalized || source || '';
  const toLabel = dstLoc?.normalized || destination || '';
  const flightQuery = fromLabel
    ? `flights from ${fromLabel} to ${toLabel}${journeyType === 'one_way' ? ' one way' : ''}`
    : `flights to ${toLabel}`;

  const links = {
    googleFlights: `https://www.google.com/travel/flights?${new URLSearchParams({ q: flightQuery }).toString()}`
  };

  if (srcLoc?.country === 'India' && dstLoc?.country === 'India' && !srcLoc?.island && !dstLoc?.island) {
    links.irctc = 'https://www.irctc.co.in/nget/train-search';
    links.redBus = 'https://www.redbus.in/';
  }

  return links;
}

function recommendBestMode({ surfaceKm, airKm, overlandSupported, travelerCount }) {
  if (!overlandSupported) {
    return {
      mode: 'flight',
      reason: `Air travel is recommended because overland bus, train, or car routes are not supported between these regions (~${airKm} km air distance).`
    };
  }
  if (surfaceKm <= 250) {
    if (travelerCount >= 3) {
      return {
        mode: 'car',
        reason: `Personal car / self-drive is recommended for ${travelerCount} travelers over ~${surfaceKm} km because vehicle fuel and tolls are shared across the group.`
      };
    }
    return {
      mode: 'bus',
      reason: `Intercity bus is recommended for short ~${surfaceKm} km corridors with frequent point-to-point connectivity.`
    };
  }
  if (surfaceKm <= 900) {
    return {
      mode: 'train',
      reason: `Train is recommended for ~${surfaceKm} km overland journeys, balancing per-passenger cost and comfort.`
    };
  }
  return {
    mode: 'flight',
    reason: `Flight is recommended for long-distance travel (~${surfaceKm} km overland / ~${airKm} km air) to conserve itinerary time.`
  };
}

function computeModeEstimate({ mode, srcLoc, dstLoc, airKm, surfaceKm, overland, travelerCount, journeyType, currency }) {
  const tripMultiplier = journeyType === 'round_trip' ? 2 : 1;

  if (mode === 'flight') {
    if (srcLoc?.noAirport || dstLoc?.noAirport) {
      const hubNode = dstLoc?.noAirport ? dstLoc : srcLoc;
      return {
        mode: 'flight',
        available: false,
        availabilityStatus: 'connecting_required',
        billingModel: 'per_passenger',
        distanceKm: null,
        distanceType: null,
        estimatedMin: null,
        estimatedMax: null,
        referenceEstimate: null,
        perPersonEstimate: null,
        reason: `${hubNode.normalized} has no commercial airport; air travel requires flying to a nearby hub (${hubNode.nearestAirport || 'nearest airport'}) plus connecting road transport (not included in a single-leg estimate).`
      };
    }
    const f = RATE_ASSUMPTIONS.flight;
    const isLong = airKm > f.shortHaulThresholdKm;
    const base = isLong ? f.longHaulBaseInr : f.shortHaulBaseInr;
    const rate = isLong ? f.longHaulPerKmInr : f.shortHaulPerKmInr;
    const perPersonOneWayInr = Math.round(base + airKm * rate);
    const refInr = perPersonOneWayInr * travelerCount * tripMultiplier;
    const minInr = refInr * f.minMultiplier;
    const maxInr = refInr * f.maxMultiplier;
    return {
      mode: 'flight',
      available: true,
      availabilityStatus: 'direct_supported',
      billingModel: 'per_passenger',
      distanceKm: airKm,
      distanceType: 'great_circle_air_km',
      estimatedMin: convertFromInr(minInr, currency),
      estimatedMax: convertFromInr(maxInr, currency),
      referenceEstimate: convertFromInr(refInr, currency),
      perPersonEstimate: convertFromInr(perPersonOneWayInr * tripMultiplier, currency),
      notes: `Estimated across ${travelerCount} passenger(s), ${journeyType === 'round_trip' ? 'round-trip' : 'one-way'}.`
    };
  }

  if (!overland.supported) {
    return {
      mode,
      available: false,
      availabilityStatus: 'unsupported',
      billingModel: mode === 'car' ? 'per_vehicle' : 'per_passenger',
      distanceKm: null,
      distanceType: null,
      estimatedMin: null,
      estimatedMax: null,
      referenceEstimate: null,
      perPersonEstimate: null,
      reason: overland.reason
    };
  }

  if (mode === 'train') {
    if (srcLoc?.noRail || dstLoc?.noRail) {
      const railNode = dstLoc?.noRail ? dstLoc : srcLoc;
      return {
        mode: 'train',
        available: false,
        availabilityStatus: 'connecting_required',
        billingModel: 'per_passenger',
        distanceKm: null,
        distanceType: null,
        estimatedMin: null,
        estimatedMax: null,
        referenceEstimate: null,
        perPersonEstimate: null,
        reason: `${railNode.normalized} has no railway station; rail travel requires a train to a nearby station (${railNode.nearestRail || 'nearest junction'}) plus connecting road transport (not included in a single-leg estimate).`
      };
    }
    const t = RATE_ASSUMPTIONS.train;
    const perPersonOneWayInr = Math.round(t.baseInr + surfaceKm * t.perKmInr);
    const refInr = perPersonOneWayInr * travelerCount * tripMultiplier;
    return {
      mode: 'train',
      available: true,
      availabilityStatus: 'direct_supported',
      billingModel: 'per_passenger',
      distanceKm: surfaceKm,
      distanceType: 'surface_road_approx_km',
      estimatedMin: convertFromInr(refInr * t.minMultiplier, currency),
      estimatedMax: convertFromInr(refInr * t.maxMultiplier, currency),
      referenceEstimate: convertFromInr(refInr, currency),
      perPersonEstimate: convertFromInr(perPersonOneWayInr * tripMultiplier, currency),
      notes: `Estimated from non-AC sleeper (min) to 2AC/3AC (max) for ${travelerCount} passenger(s).`
    };
  }

  if (mode === 'bus') {
    const b = RATE_ASSUMPTIONS.bus;
    const perPersonOneWayInr = Math.round(b.baseInr + surfaceKm * b.perKmInr);
    const refInr = perPersonOneWayInr * travelerCount * tripMultiplier;
    return {
      mode: 'bus',
      available: true,
      availabilityStatus: 'direct_supported',
      billingModel: 'per_passenger',
      distanceKm: surfaceKm,
      distanceType: 'surface_road_approx_km',
      estimatedMin: convertFromInr(refInr * b.minMultiplier, currency),
      estimatedMax: convertFromInr(refInr * b.maxMultiplier, currency),
      referenceEstimate: convertFromInr(refInr, currency),
      perPersonEstimate: convertFromInr(perPersonOneWayInr * tripMultiplier, currency),
      notes: `Estimated from standard seater to AC sleeper for ${travelerCount} passenger(s).`
    };
  }

  if (mode === 'car') {
    const c = RATE_ASSUMPTIONS.car;
    const vehiclesRequired = Math.ceil(travelerCount / c.vehicleCapacity);
    const fuelOneWayInr = (surfaceKm / c.fuelEfficiencyKmPerLitre) * c.fuelPriceInrPerLitre;
    const tollOneWayInr = surfaceKm * c.tollInrPerKm;
    const perVehicleOneWayInr = Math.round(fuelOneWayInr + tollOneWayInr);
    const refInr = perVehicleOneWayInr * vehiclesRequired * tripMultiplier;
    return {
      mode: 'car',
      available: true,
      availabilityStatus: 'direct_supported',
      billingModel: 'per_vehicle',
      vehiclesRequired,
      vehicleCapacity: c.vehicleCapacity,
      distanceKm: surfaceKm,
      distanceType: 'surface_road_approx_km',
      estimatedMin: convertFromInr(refInr * c.minMultiplier, currency),
      estimatedMax: convertFromInr(refInr * c.maxMultiplier, currency),
      referenceEstimate: convertFromInr(refInr, currency),
      perPersonEstimate: convertFromInr(refInr / travelerCount, currency),
      notes: `Vehicle-based fuel (${c.fuelEfficiencyKmPerLitre} km/L @ ₹${c.fuelPriceInrPerLitre}/L) + tolls for ${vehiclesRequired} vehicle(s) (capacity ${c.vehicleCapacity}/vehicle).`
    };
  }

  return null;
}

/**
 * Deterministic Intercity Transport Estimator
 */
function estimateIntercityTransport({
  source = null,
  destination = '',
  travelerCount = 1,
  transportPreference = 'recommend',
  journeyType = 'round_trip',
  currency = 'INR',
  sourceCoordinates = null,
  destinationCoordinates = null,
  providerFlightPrice = null
} = {}) {
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const currCode = String(currency || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR';
  const currSym = currCode === 'USD' ? '$' : '₹';
  const cleanJourneyType = journeyType === 'one_way' ? 'one_way' : 'round_trip';
  const requestedMode = ['recommend', 'flight', 'train', 'bus', 'car', 'self_arranged'].includes(transportPreference)
    ? transportPreference
    : 'recommend';
  const timestamp = new Date().toISOString();

  const cleanSource = typeof source === 'string' && source.trim() ? source.trim() : null;
  const cleanDestination = typeof destination === 'string' && destination.trim() ? destination.trim() : null;

  const basePayload = {
    source: cleanSource,
    destination: cleanDestination,
    requestedMode,
    recommendedMode: null,
    journeyType: cleanJourneyType,
    travelerCount: count,
    currency: currCode,
    currencySymbol: currSym,
    distanceKm: null,
    straightLineDistanceKm: null,
    distanceMethodology: null,
    options: [],
    estimatedMin: null,
    estimatedMax: null,
    referenceEstimate: null,
    perPersonEstimate: null,
    estimationBasis: null,
    status: 'unavailable',
    providerInfo: null,
    externalSearchLinks: {},
    limitations: [],
    warnings: [],
    currencyNote: currCode === 'USD'
      ? `USD figures use a fixed planning conversion (1 USD = ${RATE_ASSUMPTIONS.inrPerUsd} INR), not a live exchange rate.`
      : null,
    estimatedAt: timestamp
  };

  if (!cleanSource) {
    return {
      ...basePayload,
      estimationBasis: 'missing_source',
      status: 'missing_source',
      externalSearchLinks: cleanDestination
        ? buildExternalSearchLinks({ source: null, destination: cleanDestination, srcLoc: null, dstLoc: resolveKnownLocation(cleanDestination, destinationCoordinates), journeyType: cleanJourneyType })
        : {},
      limitations: ['Origin (source) was not provided. Intercity transportation costs cannot be estimated without an origin city.']
    };
  }

  if (!cleanDestination || cleanSource.toLowerCase() === cleanDestination.toLowerCase()) {
    return {
      ...basePayload,
      estimationBasis: 'identical_endpoints',
      status: 'invalid_route',
      limitations: ['Origin and destination must be two distinct locations.']
    };
  }

  const srcLoc = resolveKnownLocation(cleanSource, sourceCoordinates);
  const dstLoc = resolveKnownLocation(cleanDestination, destinationCoordinates);

  const externalSearchLinks = buildExternalSearchLinks({
    source: cleanSource,
    destination: cleanDestination,
    srcLoc,
    dstLoc,
    journeyType: cleanJourneyType
  });

  if (requestedMode === 'self_arranged') {
    return {
      ...basePayload,
      recommendedMode: 'self_arranged',
      estimationBasis: 'self_arranged',
      status: 'self_arranged',
      externalSearchLinks,
      limitations: ['Transportation is marked as self-arranged. Intercity fare is excluded from estimation.']
    };
  }

  if (!srcLoc || !dstLoc) {
    return {
      ...basePayload,
      estimationBasis: 'unknown_route',
      status: 'unavailable',
      externalSearchLinks,
      limitations: [
        `Coordinates are unavailable for ${!srcLoc ? cleanSource : cleanDestination}. Unknown routes are not silently treated as zero cost.`
      ],
      warnings: ['Use the external discovery links to verify live fares and availability.']
    };
  }

  const straightLineKm = Math.max(Math.round(haversineKm(srcLoc.lat, srcLoc.lng, dstLoc.lat, dstLoc.lng)), 1);
  const pairKey = [srcLoc.key, dstLoc.key].sort().join('|');
  const curatedKm = CURATED_ROUTE_DISTANCES_KM[pairKey] || null;
  const surfaceKm = curatedKm || Math.round(straightLineKm * RATE_ASSUMPTIONS.roadDetourFactor);
  const distanceMethodology = curatedKm ? 'curated_corridor_road_km' : 'haversine_with_road_approximation';

  const overland = isOverlandConnected(srcLoc, dstLoc);
  const rec = recommendBestMode({
    surfaceKm,
    airKm: straightLineKm,
    overlandSupported: overland.supported,
    travelerCount: count
  });

  const options = ['flight', 'train', 'bus', 'car'].map((mode) =>
    computeModeEstimate({
      mode,
      srcLoc,
      dstLoc,
      airKm: straightLineKm,
      surfaceKm,
      overland,
      travelerCount: count,
      journeyType: cleanJourneyType,
      currency: currCode
    })
  );

  // If recommendedMode isn't directly available (e.g. Srisailam train/flight), fall back to best available surface mode
  let finalRec = rec;
  const recOption = options.find((o) => o.mode === rec.mode);
  if (recOption && !recOption.available) {
    const availableSurface = options.find((o) => o.available && o.mode === 'car') || options.find((o) => o.available);
    if (availableSurface) {
      finalRec = {
        mode: availableSurface.mode,
        reason: `${availableSurface.mode.charAt(0).toUpperCase() + availableSurface.mode.slice(1)} is recommended because direct ${rec.mode} service is unavailable for this route.`
      };
    }
  }

  const effectiveMode = requestedMode === 'recommend' ? rec.mode : requestedMode;
  const selectedOption = options.find((opt) => opt.mode === effectiveMode);

  const limitations = [];
  const warnings = [
    'Estimates are planning approximations only and do not represent live booking prices, schedules, or seat availability.'
  ];
  if (!curatedKm) {
    limitations.push(`Surface distance (~${surfaceKm} km) is approximated from ${straightLineKm} km straight-line distance using a ${RATE_ASSUMPTIONS.roadDetourFactor}x road detour factor.`);
  }
  if (!overland.supported) {
    limitations.push(overland.reason);
  }

  if (selectedOption && !selectedOption.available) {
    warnings.unshift(selectedOption.reason || `Requested mode (${requestedMode}) is not supported as a direct service on this route. Recommended alternative: ${finalRec.mode}.`);
    return {
      ...basePayload,
      source: srcLoc.normalized,
      destination: dstLoc.normalized,
      recommendedMode: finalRec.mode,
      recommendationReason: finalRec.reason,
      distanceKm: straightLineKm,
      straightLineDistanceKm: straightLineKm,
      distanceMethodology: 'haversine_great_circle',
      options,
      estimationBasis: selectedOption.availabilityStatus === 'connecting_required' ? 'connecting_travel_required' : 'unsupported_route_mode',
      status: selectedOption.availabilityStatus === 'connecting_required' ? 'connecting_required' : 'unsupported_route',
      externalSearchLinks,
      limitations,
      warnings
    };
  }

  let finalMin = selectedOption?.estimatedMin ?? null;
  let finalMax = selectedOption?.estimatedMax ?? null;
  let finalRef = selectedOption?.referenceEstimate ?? null;
  let finalPerPerson = selectedOption?.perPersonEstimate ?? null;
  let estimationBasis = 'deterministic_rate_model';
  let providerInfo = null;

  if (
    effectiveMode === 'flight' &&
    providerFlightPrice &&
    Number.isFinite(Number(providerFlightPrice.amount)) &&
    Number(providerFlightPrice.amount) > 0
  ) {
    const rawAmt = Number(providerFlightPrice.amount);
    const providerCurr = providerFlightPrice.currency || currCode;
    if (providerCurr === currCode) {
      finalMin = Math.round(rawAmt);
      finalMax = Math.round(rawAmt);
      finalRef = Math.round(rawAmt);
      finalPerPerson = Math.round(rawAmt / count);
      estimationBasis = 'provider_live_price';
      providerInfo = {
        provider: providerFlightPrice.provider || 'SerpApi Google Flights',
        isLive: true
      };
    }
  }

  return {
    ...basePayload,
    source: srcLoc.normalized,
    destination: dstLoc.normalized,
    recommendedMode: finalRec.mode,
    recommendationReason: finalRec.reason,
    distanceKm: effectiveMode === 'flight' ? straightLineKm : surfaceKm,
    straightLineDistanceKm: straightLineKm,
    distanceMethodology: effectiveMode === 'flight' ? 'haversine_great_circle' : distanceMethodology,
    options,
    estimatedMin: finalMin,
    estimatedMax: finalMax,
    referenceEstimate: finalRef,
    perPersonEstimate: finalPerPerson,
    estimationBasis,
    status: 'estimated',
    providerInfo,
    externalSearchLinks,
    limitations,
    warnings
  };
}

module.exports = {
  RATE_ASSUMPTIONS,
  INTERCITY_LOCATIONS,
  CURATED_ROUTE_DISTANCES_KM,
  resolveKnownLocation,
  haversineKm,
  isOverlandConnected,
  estimateIntercityTransport
};

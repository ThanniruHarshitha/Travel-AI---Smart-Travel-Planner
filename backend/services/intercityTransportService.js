/**
 * Deterministic Intercity Transportation Estimation & Route Suitability Service
 *
 * Stage 4 Contract:
 * - Provides reproducible, explainable intercity cost ranges and reference estimates
 *   without inventing schedules, operators, ticket availability, or coordinates.
 * - Explicitly separates destination-only itinerary costs (budgetService.js) from
 *   intercity journey estimates so Stage 5 can reserve intercity costs cleanly.
 */

const {
  INTERCITY_LOCATIONS,
  normalizeLocationKey,
  resolveCuratedLocation,
  resolveLocationAsync
} = require('./locationResolutionService');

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

function resolveKnownLocation(rawInput, providedCoords = null) {
  const curated = resolveCuratedLocation(rawInput);
  if (curated) return curated;

  if (!rawInput || typeof rawInput !== 'string' || !rawInput.trim()) return null;
  const trimmed = rawInput.trim();
  const key = normalizeLocationKey(trimmed);

  if (Number.isFinite(providedCoords?.lat) && Number.isFinite(providedCoords?.lng)) {
    // Reject generic India-center fallback coordinates
    const isIndiaCenter = Math.abs(Number(providedCoords.lat) - 20.5937) < 0.001 && Math.abs(Number(providedCoords.lng) - 78.9629) < 0.001;
    if (!isIndiaCenter) {
      return {
        status: 'resolved',
        resolutionSource: 'provided_coordinates',
        input: trimmed,
        normalized: trimmed,
        key,
        lat: Number(providedCoords.lat),
        lng: Number(providedCoords.lng),
        country: providedCoords.country || null,
        iata: null,
        island: false,
        connectivityUnverified: true
      };
    }
  }

  return null;
}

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

function normalizeLocationKey_unused() { return ''; }

/* removed duplicate resolveKnownLocation */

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
  providerFlightPrice = null,
  selfArrangedJourneyCost = undefined,
  confirmPrepaidZeroJourney = false,
  resolvedSourceLoc = null,
  resolvedDestinationLoc = null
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

  const srcLoc = (resolvedSourceLoc && resolvedSourceLoc.status === 'resolved')
    ? resolvedSourceLoc
    : resolveKnownLocation(cleanSource, sourceCoordinates);
  const dstLoc = (resolvedDestinationLoc && resolvedDestinationLoc.status === 'resolved')
    ? resolvedDestinationLoc
    : resolveKnownLocation(cleanDestination, destinationCoordinates);

  const externalSearchLinks = buildExternalSearchLinks({
    source: cleanSource,
    destination: cleanDestination,
    srcLoc,
    dstLoc,
    journeyType: cleanJourneyType
  });

  if (requestedMode === 'self_arranged') {
    const hasManualInput =
      selfArrangedJourneyCost !== undefined &&
      selfArrangedJourneyCost !== null &&
      selfArrangedJourneyCost !== '';
    const parsedManual = hasManualInput ? Number(selfArrangedJourneyCost) : NaN;

    if (confirmPrepaidZeroJourney === true && (!hasManualInput || parsedManual === 0)) {
      return {
        ...basePayload,
        recommendedMode: 'self_arranged',
        estimatedMin: 0,
        estimatedMax: 0,
        referenceEstimate: 0,
        perPersonEstimate: 0,
        estimationBasis: 'self_arranged_prepaid_zero',
        status: 'self_arranged_prepaid_zero',
        externalSearchLinks,
        limitations: ['Prepaid or externally covered transportation confirmed with 0 additional journey cost.']
      };
    }

    if (hasManualInput && Number.isFinite(parsedManual) && parsedManual >= 0) {
      if (parsedManual === 0 && confirmPrepaidZeroJourney !== true) {
        return {
          ...basePayload,
          recommendedMode: 'self_arranged',
          estimationBasis: 'self_arranged_unconfirmed_zero',
          status: 'self_arranged_invalid_cost',
          externalSearchLinks,
          limitations: ['Zero journey cost for self-arranged transport must be explicitly confirmed as prepaid/externally covered.']
        };
      }
      const rounded = Math.round(parsedManual);
      return {
        ...basePayload,
        recommendedMode: 'self_arranged',
        estimatedMin: rounded,
        estimatedMax: rounded,
        referenceEstimate: rounded,
        perPersonEstimate: Math.round(rounded / count),
        estimationBasis: 'self_arranged_manual',
        status: 'self_arranged_manual',
        externalSearchLinks,
        limitations: ['Using user-supplied self-arranged journey cost in the selected currency.']
      };
    }

    if (hasManualInput) {
      return {
        ...basePayload,
        recommendedMode: 'self_arranged',
        estimationBasis: 'self_arranged_invalid_cost',
        status: 'self_arranged_invalid_cost',
        externalSearchLinks,
        limitations: ['Self-arranged journey cost must be a valid non-negative number.']
      };
    }

    return {
      ...basePayload,
      recommendedMode: 'self_arranged',
      estimationBasis: 'self_arranged',
      status: 'self_arranged',
      externalSearchLinks,
      limitations: ['Transportation is marked as self-arranged. Intercity fare is excluded from estimation unless a manual cost is provided.']
    };
  }

  if (!srcLoc || !dstLoc) {
    const failedSrc = !srcLoc ? resolvedSourceLoc : null;
    const failedDst = !dstLoc ? resolvedDestinationLoc : null;
    let errorType = 'transport_estimate_unavailable';
    let msg = `Coordinates are unavailable for ${!srcLoc ? cleanSource : cleanDestination}. Unknown routes are not silently treated as zero cost.`;
    let candidates = null;

    if (failedSrc?.status === 'ambiguous') {
      errorType = 'ambiguous_location';
      msg = failedSrc.message;
      candidates = failedSrc.candidates;
    } else if (failedDst?.status === 'ambiguous') {
      errorType = 'ambiguous_location';
      msg = failedDst.message;
      candidates = failedDst.candidates;
    } else if (failedSrc?.errorType === 'temporary_provider_failure' || failedDst?.errorType === 'temporary_provider_failure') {
      errorType = 'temporary_provider_failure';
      msg = failedSrc?.message || failedDst?.message || 'Temporary location lookup failure.';
    } else if (!srcLoc) {
      errorType = 'unresolved_source';
      msg = failedSrc?.message || `Could not resolve origin location "${cleanSource}".`;
    } else if (!dstLoc) {
      errorType = 'unresolved_destination';
      msg = failedDst?.message || `Could not resolve destination location "${cleanDestination}".`;
    }

    return {
      ...basePayload,
      errorType,
      candidates,
      sourceResolution: failedSrc || srcLoc || null,
      destinationResolution: failedDst || dstLoc || null,
      estimationBasis: 'unknown_route',
      status: 'unavailable',
      externalSearchLinks,
      limitations: [msg],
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
      errorType: 'unsupported_transport_mode',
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

  const connectivityUnverified = Boolean(srcLoc.connectivityUnverified || dstLoc.connectivityUnverified);
  if (connectivityUnverified) {
    limitations.push('Direct rail/air/bus connectivity is unverified for dynamically geocoded location(s); confirm local service availability via external discovery links.');
  }

  return {
    ...basePayload,
    source: srcLoc.normalized,
    destination: dstLoc.normalized,
    sourceResolution: srcLoc,
    destinationResolution: dstLoc,
    connectivityUnverified,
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

/**
 * Async wrapper that resolves non-curated cities via OpenWeatherMap Geocoding API before estimation.
 */
async function estimateIntercityTransportAsync(params = {}) {
  const { source = null, destination = '', geocodeOptions = {} } = params;
  const cleanSource = typeof source === 'string' && source.trim() ? source.trim() : null;
  const cleanDest = typeof destination === 'string' && destination.trim() ? destination.trim() : null;

  const [resolvedSourceLoc, resolvedDestinationLoc] = await Promise.all([
    cleanSource ? resolveLocationAsync(cleanSource, geocodeOptions) : Promise.resolve(null),
    cleanDest ? resolveLocationAsync(cleanDest, geocodeOptions) : Promise.resolve(null)
  ]);

  return estimateIntercityTransport({
    ...params,
    resolvedSourceLoc,
    resolvedDestinationLoc
  });
}

module.exports = {
  RATE_ASSUMPTIONS,
  INTERCITY_LOCATIONS,
  CURATED_ROUTE_DISTANCES_KM,
  resolveKnownLocation,
  haversineKm,
  isOverlandConnected,
  estimateIntercityTransport,
  estimateIntercityTransportAsync
};

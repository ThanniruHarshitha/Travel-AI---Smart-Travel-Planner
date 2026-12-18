/**
 * Generalized Location Resolution Service
 *
 * Resolution pipeline:
 * 1. Normalize city names and aliases.
 * 2. Prioritize verified curated coordinates (INTERCITY_LOCATIONS).
 * 3. For non-curated locations, query OpenWeatherMap Geocoding API (if WEATHER_API_KEY is configured).
 * 4. Detect ambiguous city names without silently picking an unrelated location.
 * 5. Cache successful resolutions in memory.
 * 6. Never fabricate India-center or arbitrary coordinates for unresolved locations.
 */

const { KNOWN_COORDINATES, DESTINATION_ALIASES } = require('../utils/geoUtils');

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
    lat: 16.0733, lng: 78.8687, country: 'India', currency: 'INR', iata: null,
    noAirport: true, noRail: true, nearestAirport: 'Hyderabad (HYD)', nearestRail: 'Markapur Road / Kurnool', label: 'Srisailam'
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

const COUNTRY_CODE_MAP = {
  IN: 'India',
  US: 'USA',
  GB: 'UK',
  FR: 'France',
  DE: 'Germany',
  IT: 'Italy',
  CH: 'Switzerland',
  NL: 'Netherlands',
  CA: 'Canada',
  AE: 'UAE',
  SG: 'Singapore',
  JP: 'Japan',
  TH: 'Thailand',
  ID: 'Indonesia',
  AU: 'Australia',
  NP: 'Nepal',
  LK: 'Sri Lanka'
};

const regionDisplay = typeof Intl.DisplayNames === 'function'
  ? new Intl.DisplayNames(['en'], { type: 'region' })
  : null;

const geocodeCache = new Map();

function normalizeLocationKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function mapCountryCode(code) {
  if (!code) return null;
  const upper = String(code).toUpperCase();
  if (COUNTRY_CODE_MAP[upper]) return COUNTRY_CODE_MAP[upper];
  try {
    return regionDisplay ? (regionDisplay.of(upper) || upper) : upper;
  } catch {
    return upper;
  }
}

function resolveCuratedLocation(rawInput) {
  if (!rawInput || typeof rawInput !== 'string' || !rawInput.trim()) return null;
  const trimmed = rawInput.trim();
  const rawKey = normalizeLocationKey(trimmed);
  const key = DESTINATION_ALIASES[rawKey] || rawKey;
  const match = INTERCITY_LOCATIONS[key];
  if (!match) return null;

  return {
    status: 'resolved',
    resolutionSource: 'curated',
    input: trimmed,
    normalized: match.label || trimmed,
    key,
    state: null,
    country: match.country,
    lat: match.lat,
    lng: match.lng,
    iata: match.iata || null,
    island: Boolean(match.island),
    noAirport: Boolean(match.noAirport),
    noRail: Boolean(match.noRail),
    nearestAirport: match.nearestAirport || null,
    nearestRail: match.nearestRail || null,
    connectivityUnverified: false
  };
}

/**
 * Asynchronous generalized location resolver with OpenWeatherMap Geocoding API fallback & caching.
 */
async function resolveLocationAsync(rawInput, { fetchImpl = fetch, timeoutMs = 8000, apiKeyOverride = null } = {}) {
  if (!rawInput || typeof rawInput !== 'string' || !rawInput.trim()) {
    return { status: 'not_found', errorType: 'unresolved_location', input: rawInput || '', message: 'Location name is empty.' };
  }

  const curated = resolveCuratedLocation(rawInput);
  if (curated) return curated;

  const trimmed = rawInput.trim();
  const cacheKey = trimmed.toLowerCase().replace(/\s+/g, ' ');
  if (geocodeCache.has(cacheKey)) {
    return { ...geocodeCache.get(cacheKey), cached: true };
  }

  const apiKey = apiKeyOverride !== null
    ? apiKeyOverride
    : (process.env.WEATHER_API_KEY ? process.env.WEATHER_API_KEY.trim() : '');

  if (!apiKey) {
    return {
      status: 'provider_unconfigured',
      errorType: 'temporary_provider_failure',
      input: trimmed,
      message: `Location "${trimmed}" is outside the curated database and live geocoding is not configured (WEATHER_API_KEY missing).`
    };
  }

  const url = `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(trimmed)}&limit=5&appid=${encodeURIComponent(apiKey)}`;
  let response;
  try {
    response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return {
      status: 'provider_error',
      errorType: 'temporary_provider_failure',
      input: trimmed,
      message: isTimeout
        ? `Location lookup timed out for "${trimmed}". Please try again.`
        : `Temporary location lookup error for "${trimmed}".`
    };
  }

  if (!response.ok) {
    return {
      status: 'provider_error',
      errorType: 'temporary_provider_failure',
      input: trimmed,
      message: `Location geocoding provider returned HTTP ${response.status} for "${trimmed}".`
    };
  }

  let data;
  try {
    data = await response.json();
  } catch {
    return {
      status: 'provider_error',
      errorType: 'temporary_provider_failure',
      input: trimmed,
      message: `Location geocoding provider returned malformed data for "${trimmed}".`
    };
  }

  if (!Array.isArray(data) || data.length === 0) {
    return {
      status: 'not_found',
      errorType: 'unresolved_location',
      input: trimmed,
      message: `Could not resolve location "${trimmed}". Check spelling or include state/country (e.g., "Nellore, Andhra Pradesh, India").`
    };
  }

  // Deduplicate by (name, state, country)
  const unique = [];
  const seen = new Set();
  for (const item of data) {
    if (!item || !Number.isFinite(Number(item.lat)) || !Number.isFinite(Number(item.lon))) continue;
    const countryName = mapCountryCode(item.country);
    const sig = `${String(item.name || '').toLowerCase()}|${String(item.state || '').toLowerCase()}|${String(countryName || '').toLowerCase()}`;
    if (!seen.has(sig)) {
      seen.add(sig);
      unique.push({
        name: item.name || trimmed,
        state: item.state || null,
        country: countryName,
        lat: Number(item.lat),
        lng: Number(item.lon)
      });
    }
  }

  if (unique.length === 0) {
    return {
      status: 'not_found',
      errorType: 'unresolved_location',
      input: trimmed,
      message: `Could not resolve valid coordinates for "${trimmed}".`
    };
  }

  // Detect ambiguity across distinct countries or states unless user included a comma qualifier
  if (unique.length > 1 && !trimmed.includes(',')) {
    const distinctPlaces = new Set(unique.map((u) => `${u.state || ''}|${u.country || ''}`));
    if (distinctPlaces.size > 1) {
      return {
        status: 'ambiguous',
        errorType: 'ambiguous_location',
        input: trimmed,
        candidates: unique.slice(0, 5),
        message: `"${trimmed}" matched multiple locations (${unique.slice(0, 3).map((u) => [u.name, u.state, u.country].filter(Boolean).join(', ')).join(' vs ')}). Please specify state or country.`
      };
    }
  }

  const chosen = unique[0];
  const resolved = {
    status: 'resolved',
    resolutionSource: 'openweathermap_geocoding',
    cached: false,
    input: trimmed,
    normalized: chosen.name,
    key: normalizeLocationKey(chosen.name),
    state: chosen.state,
    country: chosen.country,
    lat: chosen.lat,
    lng: chosen.lng,
    iata: null,
    island: false,
    noAirport: false,
    noRail: false,
    connectivityUnverified: true
  };

  geocodeCache.set(cacheKey, resolved);
  return resolved;
}

function clearGeocodeCache() {
  geocodeCache.clear();
}

module.exports = {
  INTERCITY_LOCATIONS,
  normalizeLocationKey,
  resolveCuratedLocation,
  resolveLocationAsync,
  clearGeocodeCache
};

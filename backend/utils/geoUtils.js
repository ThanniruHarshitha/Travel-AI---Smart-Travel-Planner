/**
 * Destination Normalization & Geocoding Utilities
 * Provides geographic coordinate centers and place normalization for interactive maps.
 */

const KNOWN_COORDINATES = {
  goa: { lat: 15.2993, lng: 74.1240, country: 'India', currency: 'INR' },
  manali: { lat: 32.2432, lng: 77.1892, country: 'India', currency: 'INR' },
  kerala: { lat: 9.9312, lng: 76.2673, country: 'India', currency: 'INR' },
  kochi: { lat: 9.9312, lng: 76.2673, country: 'India', currency: 'INR' },
  munnar: { lat: 10.0889, lng: 77.0595, country: 'India', currency: 'INR' },
  alleppey: { lat: 9.4981, lng: 76.3388, country: 'India', currency: 'INR' },
  jaipur: { lat: 26.9124, lng: 75.7873, country: 'India', currency: 'INR' },
  ladakh: { lat: 34.1526, lng: 77.5771, country: 'India', currency: 'INR' },
  leh: { lat: 34.1526, lng: 77.5771, country: 'India', currency: 'INR' },
  varanasi: { lat: 25.3176, lng: 82.9739, country: 'India', currency: 'INR' },
  udaipur: { lat: 24.5854, lng: 73.7125, country: 'India', currency: 'INR' },
  delhi: { lat: 28.6139, lng: 77.2090, country: 'India', currency: 'INR', label: 'Delhi' },
  newdelhi: { lat: 28.6139, lng: 77.2090, country: 'India', currency: 'INR', label: 'New Delhi' },
  mumbai: { lat: 19.0760, lng: 72.8777, country: 'India', currency: 'INR' },
  bangalore: { lat: 12.9716, lng: 77.5946, country: 'India', currency: 'INR' },
  hyderabad: { lat: 17.3850, lng: 78.4867, country: 'India', currency: 'INR' },
  srisailam: { lat: 16.0733, lng: 78.8687, country: 'India', currency: 'INR', label: 'Srisailam' },
  tirupati: { lat: 13.6288, lng: 79.4192, country: 'India', currency: 'INR', label: 'Tirupati' },
  chennai: { lat: 13.0827, lng: 80.2707, country: 'India', currency: 'INR' },
  kolkata: { lat: 22.5726, lng: 88.3639, country: 'India', currency: 'INR' },
  agra: { lat: 27.1767, lng: 78.0081, country: 'India', currency: 'INR' },
  rishikesh: { lat: 30.0869, lng: 78.2676, country: 'India', currency: 'INR' },
  gokarna: { lat: 14.5479, lng: 74.3188, country: 'India', currency: 'INR' },
  pondicherry: { lat: 11.9416, lng: 79.8083, country: 'India', currency: 'INR' },
  coorg: { lat: 12.3375, lng: 75.8069, country: 'India', currency: 'INR' },
  ooty: { lat: 11.4102, lng: 76.6950, country: 'India', currency: 'INR' },
  darjeeling: { lat: 27.0410, lng: 88.2663, country: 'India', currency: 'INR' },
  shimla: { lat: 31.1048, lng: 77.1734, country: 'India', currency: 'INR' },
  tokyo: { lat: 35.6762, lng: 139.6503, country: 'Japan', currency: 'USD' },
  paris: { lat: 48.8566, lng: 2.3522, country: 'France', currency: 'EUR' },
  london: { lat: 51.5074, lng: -0.1278, country: 'UK', currency: 'GBP' },
  dubai: { lat: 25.2048, lng: 55.2708, country: 'UAE', currency: 'AED' },
  singapore: { lat: 1.3521, lng: 103.8198, country: 'Singapore', currency: 'SGD' },
  bali: { lat: -8.4095, lng: 115.1889, country: 'Indonesia', currency: 'USD' },
  bangkok: { lat: 13.7563, lng: 100.5018, country: 'Thailand', currency: 'THB' },
  rome: { lat: 41.9028, lng: 12.4964, country: 'Italy', currency: 'EUR' },
  newyork: { lat: 40.7128, lng: -74.0060, country: 'USA', currency: 'USD', label: 'New York' }
};

/**
 * Normalizes fuzzy user destination queries (e.g. "somewhere in kerala", "near hyderabad")
 */
function normalizeDestination(rawInput) {
  if (!rawInput) return { normalized: 'Goa', lat: 15.2993, lng: 74.1240, country: 'India' };

  const cleaned = rawInput
    .toLowerCase()
    .replace(/\b(near|around|somewhere in|trip to|visit|explore|vacation in)\b/gi, '')
    .trim();
  const compact = cleaned.replace(/[^a-z0-9]/g, '');

  // Exact compact match first (handles "New York" -> "newyork", "New Delhi" -> "newdelhi")
  if (compact && KNOWN_COORDINATES[compact]) {
    const val = KNOWN_COORDINATES[compact];
    return {
      normalized: val.label || (compact.charAt(0).toUpperCase() + compact.slice(1)),
      lat: val.lat,
      lng: val.lng,
      country: val.country,
      currency: val.currency
    };
  }

  // Substring match in known coordinates
  for (const [key, val] of Object.entries(KNOWN_COORDINATES)) {
    if (cleaned.includes(key) || compact.includes(key) || key.includes(compact)) {
      return {
        normalized: val.label || (key.charAt(0).toUpperCase() + key.slice(1)),
        lat: val.lat,
        lng: val.lng,
        country: val.country,
        currency: val.currency
      };
    }
  }

  // Fallback default coordinates (India center or generic)
  return {
    normalized: rawInput.trim(),
    lat: 20.5937,
    lng: 78.9629,
    country: 'India',
    currency: 'INR'
  };
}

/**
 * Generates slight geospatial offsets for Morning, Afternoon, Evening activities
 * so they appear neatly separated on the interactive map around the destination center.
 */
function getActivityCoordinates(destCenter, dayIndex = 1, slot = 'Morning') {
  const slotAngle = slot === 'Morning' ? 0.3 : slot === 'Afternoon' ? 2.1 : 4.2;
  const radius = 0.015 * (dayIndex * 0.4 + 0.6); // ~1.5 to 3 km spread
  const dLat = radius * Math.cos(slotAngle + dayIndex);
  const dLng = radius * Math.sin(slotAngle + dayIndex);

  return {
    lat: Number((destCenter.lat + dLat).toFixed(5)),
    lng: Number((destCenter.lng + dLng).toFixed(5))
  };
}

module.exports = {
  KNOWN_COORDINATES,
  normalizeDestination,
  getActivityCoordinates
};

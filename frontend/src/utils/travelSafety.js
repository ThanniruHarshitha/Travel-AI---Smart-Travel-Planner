/**
 * Conservative Contextual Travel Safety & Hospital Discovery Utilities (Stage 7.4)
 */

export function buildContextualSafetyGuidance({ weather = null, itinerary = [] } = {}) {
  const guidance = [];
  const days = Array.isArray(itinerary) ? itinerary : [];
  const actText = days
    .flatMap((d) => (Array.isArray(d?.activities) ? d.activities : []))
    .map((a) => `${a?.title || ''} ${a?.description || ''}`)
    .join(' ')
    .toLowerCase();

  const tripWeather = Array.isArray(weather?.tripWeather) ? weather.tripWeather : [];
  const hasRain = tripWeather.some((d) => /rain|storm|drizzle/i.test(d?.condition || '') || Number(d?.pop) >= 50);
  const hasCold = tripWeather.some((d) => Number.isFinite(d?.minTemp) && d.minTemp <= 10);
  const hasHeat = tripWeather.some((d) => Number.isFinite(d?.maxTemp) && d.maxTemp >= 35);

  if (hasRain) {
    guidance.push('Wet-weather caution: allow extra transit buffer and wear slip-resistant footwear for outdoor paths.');
  }
  if (hasCold) {
    guidance.push('Cold-weather preparation: carry layered insulation and verify daylight hours before mountain or valley travel.');
  }
  if (hasHeat) {
    guidance.push('Heat advisory: stay hydrated, use sun protection, and schedule strenuous outdoor walks for cooler hours.');
  }
  if (/trek|hike|trail|waterfall|mountain/i.test(actText)) {
    guidance.push('Trail & outdoor safety: stay on marked paths, carry water and a charged phone, and check local weather before departure.');
  }
  if (/beach|swim|kayak|coast|shore|water/i.test(actText)) {
    guidance.push('Coastal & water safety: heed local lifeguard flags and tide advisories; avoid unguarded deep-water swimming.');
  }
  if (guidance.length === 0) {
    guidance.push('General travel precaution: keep digital/offline copies of ID, emergency contacts, and accommodation details accessible.');
  }

  return guidance;
}

export function buildNearbyHospitalLinks({ destination = '', userCoords = null } = {}) {
  if (userCoords && Number.isFinite(userCoords.lat) && Number.isFinite(userCoords.lng)) {
    const { lat, lng } = userCoords;
    return {
      coordinateBasis: 'user_shared_gps',
      googleMapsUrl: `https://www.google.com/maps/search/hospital/@${lat},${lng},14z`,
      openStreetMapUrl: `https://www.openstreetmap.org/search?query=hospital#${lat}/${lng}`
    };
  }
  const q = encodeURIComponent(`hospital in ${destination || 'city center'}`);
  return {
    coordinateBasis: 'destination_query',
    googleMapsUrl: `https://www.google.com/maps/search/${q}`,
    openStreetMapUrl: `https://www.openstreetmap.org/search?query=${q}`
  };
}

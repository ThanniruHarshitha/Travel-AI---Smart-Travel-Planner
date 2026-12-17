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

  const hasEveningPlan = days.some((d) =>
    (Array.isArray(d?.activities) ? d.activities : []).some((a) => String(a?.time || '').toLowerCase() === 'evening')
  );
  if (hasEveningPlan) {
    guidance.push('Evening plan reminder: confirm venue closing hours and return transit ahead of sunset; live transit schedules are not guaranteed.');
  }
  if (/\b(mountain|pass|highway|remote|rural|trail|trek|forest|valley|island|waterfall|cave)\b/i.test(actText)) {
    guidance.push('Remote-area reminder: download offline maps and save accommodation/regroup addresses before departure (cellular coverage is not verified).');
  }

  return guidance;
}

export function buildOfflineSafetyCardText({
  destination = '',
  country = '',
  startDate = null,
  endDate = null,
  travelMonth = null,
  emergency = null,
  accommodationName = '',
  accommodationAddress = '',
  regroupPoint = '',
  groupSafetyNotes = ''
} = {}) {
  const lines = [
    'TRAVELAI — OFFLINE SAFETY CARD',
    `Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    '------------------------------------------------------------',
    `Destination: ${destination || 'Not specified'}${country ? `, ${country}` : ''}`,
    `Travel Dates: ${startDate && endDate ? `${startDate} to ${endDate}` : travelMonth ? `Approximate Month (${travelMonth})` : 'Dates undecided'}`,
    ''
  ];

  lines.push('EMERGENCY NUMBERS (Verify locally before travel):');
  if (emergency?.supported && Array.isArray(emergency.contacts) && emergency.contacts.length > 0) {
    emergency.contacts.forEach((c) => lines.push(`- ${c.label}: ${c.number}`));
    if (emergency.source) lines.push(`Source: ${emergency.source}`);
  } else {
    lines.push('- Verified emergency numbers unavailable for this country; confirm with your hotel or official embassy/government portal.');
  }

  lines.push('');
  lines.push('ACCOMMODATION & REGROUP DETAILS:');
  lines.push(`- Accommodation: ${accommodationName || 'Not specified (fill in before departure)'}`);
  lines.push(`- Address: ${accommodationAddress || 'Not specified'}`);
  lines.push(`- Regroup Meeting Point: ${regroupPoint || 'Not specified'}`);

  if (groupSafetyNotes) {
    lines.push('');
    lines.push('GROUP SAFETY INSTRUCTIONS:');
    lines.push(groupSafetyNotes);
  }

  lines.push('');
  lines.push('DISCLAIMER:');
  lines.push('TravelAI does not dispatch emergency services or verify cellular coverage.');
  lines.push('Always dial local emergency authorities directly for urgent medical, fire, or police assistance.');
  return lines.join('\n');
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

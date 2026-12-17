/**
 * Centralized, Deterministic & Idempotent Itinerary Finalization Pass (Stage 7)
 *
 * Runs after final budget optimization and before dependent recommendations
 * (packing, accommodation, map metadata, summaries) are generated.
 */

const SLOT_ORDER = ['Morning', 'Afternoon', 'Evening'];

function normalizeSlotName(time) {
  const raw = String(time || '').trim();
  if (/^morning$/i.test(raw)) return 'Morning';
  if (/^afternoon$/i.test(raw)) return 'Afternoon';
  if (/^evening$/i.test(raw)) return 'Evening';
  return raw || 'Morning';
}

function stripTimePrefix(title) {
  let clean = String(title || '').trim();
  // Repeatedly strip redundant leading slot prefixes like "Morning:", "[Morning] Morning:", "Afternoon VIP Private:", etc.
  let prev;
  do {
    prev = clean;
    clean = clean
      .replace(/^\[(?:Morning|Afternoon|Evening)\]\s*/i, '')
      .replace(/^(?:Morning|Afternoon|Evening)\s*(?:VIP Private|Upgraded)?\s*:\s*/i, '')
      .trim();
  } while (clean !== prev);
  return clean;
}

function formatTravelerPhrase(travelers, travelerCount) {
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const rel = String(travelers || 'solo').trim().toLowerCase();
  if (count === 1 || rel === 'solo') {
    return '1 solo traveler';
  }
  if (rel === 'couple' && count === 2) {
    return 'a couple (2 travelers)';
  }
  if (rel === 'friends') {
    return `${count} friends`;
  }
  if (rel === 'family') {
    return `${count} family travelers`;
  }
  if (rel === 'group') {
    return `a group of ${count} travelers`;
  }
  return `${count} travelers`;
}

function resolveSlotContradiction(act) {
  const slot = normalizeSlotName(act.time);
  let title = stripTimePrefix(act.title);
  let description = String(act.description || '').trim();
  let tips = String(act.tips || '').trim();

  if (act.userEdited) {
    return {
      ...act,
      time: slot,
      title: title || act.title,
      description,
      tips
    };
  }

  if (slot === 'Morning') {
    if (/\bsunset\b/i.test(title)) {
      title = title.replace(/\bsunset\b/gi, 'Morning').replace(/\s+/g, ' ').trim();
      if (/^Morning Viewpoint/i.test(title)) {
        title = 'Morning Scenic Park & Coastal Viewpoint';
      }
    }
    if (/\b(?:before dusk|sunset|evening breeze|nightlife)\b/i.test(tips)) {
      tips = 'Visit in the morning for cooler temperatures, clear light, and fewer crowds.';
    }
    if (/\b(?:evening atmosphere|sunset)\b/i.test(description)) {
      description = description.replace(/\bevening atmosphere\b/gi, 'fresh morning atmosphere').replace(/\bsunset\b/gi, 'morning');
    }
  } else if (slot === 'Afternoon') {
    if (/\bsunrise\b/i.test(title)) {
      title = title.replace(/\bsunrise\b/gi, 'Midday').replace(/\s+/g, ' ').trim();
    }
    if (/\bearly morning\b/i.test(tips)) {
      tips = tips.replace(/\bearly morning\b/gi, 'afternoon').trim();
    }
  } else if (slot === 'Evening') {
    if (/\bsunrise\b/i.test(title)) {
      title = title.replace(/\bsunrise\b/gi, 'Sunset').replace(/\s+/g, ' ').trim();
    }
    if (/\b(?:early morning|before 10\s*am|morning sun)\b/i.test(tips)) {
      tips = 'Visit in the late afternoon or early evening for pleasant views and cooler weather.';
    }
  }

  return {
    ...act,
    time: slot,
    title: title || 'Local Sightseeing',
    description,
    tips
  };
}

function buildSynchronizedDayTitle(activities, fallbackDayNum) {
  if (!Array.isArray(activities) || activities.length === 0) {
    return `Day ${fallbackDayNum} Exploration`;
  }
  const cleanNames = activities
    .map((a) => stripTimePrefix(a.title))
    .filter(Boolean);

  // Prefer substantive sightseeing titles over generic break/leisure fillers when available
  const substantive = cleanNames.filter(
    (name) => !/^(?:local street food|tea break|leisure rest|self-paced leisure)/i.test(name)
  );
  const primary = (substantive[0] || cleanNames[0] || '').split('&')[0].trim();
  const areaParts = activities
    .map((a) => String(a.location || '').split(',').pop().trim())
    .filter((loc) => loc && loc.length > 2 && !/central|local|various/i.test(loc));
  const primaryArea = areaParts[0] || '';

  if (!primary) return `Day ${fallbackDayNum} Exploration`;
  const shortPrimary = primary.length > 36 ? `${primary.slice(0, 34).trim()}…` : primary;
  if (primaryArea && !shortPrimary.toLowerCase().includes(primaryArea.toLowerCase())) {
    const combined = `${primaryArea}: ${shortPrimary}`;
    return combined.length <= 58 ? combined : shortPrimary;
  }
  return shortPrimary;
}

function sanitizeSummary({ summary, itinerary, destination, duration, travelers, travelerCount, preferredTier }) {
  const days = Math.max(parseInt(duration, 10) || (Array.isArray(itinerary) ? itinerary.length : 3), 1);
  const travelerPhrase = formatTravelerPhrase(travelers, travelerCount);
  const tierLabel = ['budget', 'moderate', 'luxury'].includes(String(preferredTier || '').toLowerCase())
    ? String(preferredTier).toLowerCase()
    : 'moderate';

  if (!summary || typeof summary !== 'string' || !summary.trim()) {
    return `A ${days}-day ${tierLabel} journey across ${destination || 'your destination'} for ${travelerPhrase}.`;
  }

  let cleaned = summary
    .replace(/\b(\d+)\s+(friends|family|couple|solo|group)\s+traveler\(s\)/gi, (_, n, rel) => formatTravelerPhrase(rel, n))
    .replace(/\btraveler\(s\)/gi, Number(travelerCount) === 1 ? 'traveler' : 'travelers')
    .trim();

  // Check if summary mentions iconic attractions that were dropped from final activities
  const allActText = (Array.isArray(itinerary) ? itinerary : [])
    .flatMap((d) => (Array.isArray(d.activities) ? d.activities : []))
    .map((a) => `${a.title || ''} ${a.location || ''} ${a.description || ''}`.toLowerCase())
    .join(' ');

  const guardedTerms = ['dudhsagar', 'spice plantation', 'solang', 'rohtang', 'palolem', 'aguada', 'fontainhas'];
  const hasStaleAttraction = guardedTerms.some(
    (term) => cleaned.toLowerCase().includes(term) && !allActText.includes(term)
  );

  if (hasStaleAttraction) {
    const dayHighlights = (Array.isArray(itinerary) ? itinerary : [])
      .slice(0, 2)
      .map((d) => d.title)
      .filter(Boolean)
      .join(' and ');
    cleaned = `A ${days}-day ${tierLabel} itinerary in ${destination || 'your destination'} for ${travelerPhrase}${dayHighlights ? `, featuring ${dayHighlights}` : ''}.`;
  }

  return cleaned;
}

/**
 * Finalizes an itinerary deterministically and idempotently.
 */
function finalizeItinerary({
  itinerary = [],
  summary = '',
  destination = '',
  duration = null,
  travelers = 'solo',
  travelerCount = 1,
  preferredTier = 'moderate',
  weatherSnapshot = null
} = {}) {
  const safeDays = Array.isArray(itinerary) ? itinerary : [];
  const tripWeather = Array.isArray(weatherSnapshot?.tripWeather) ? weatherSnapshot.tripWeather : [];

  const finalizedDays = safeDays.map((dayObj, idx) => {
    const dayNum = idx + 1;
    const rawActs = Array.isArray(dayObj?.activities) ? dayObj.activities : [];
    const normalizedActs = rawActs.map((act) => resolveSlotContradiction(act));

    // Synchronize day title strictly from remaining activities unless explicitly marked userEdited
    const syncedTitle = dayObj?.userEditedTitle
      ? String(dayObj.title || '').replace(/^Day\s*\d+\s*:\s*/i, '').trim()
      : buildSynchronizedDayTitle(normalizedActs, dayNum);

    const weatherDay = tripWeather[idx] || null;
    const out = {
      ...dayObj,
      day: dayNum,
      title: syncedTitle,
      theme: syncedTitle,
      activities: normalizedActs
    };
    if (weatherDay?.date) {
      out.date = weatherDay.date;
    }
    return out;
  });

  const finalizedSummary = sanitizeSummary({
    summary,
    itinerary: finalizedDays,
    destination,
    duration: duration || finalizedDays.length,
    travelers,
    travelerCount,
    preferredTier
  });

  return {
    itinerary: finalizedDays,
    summary: finalizedSummary
  };
}

module.exports = {
  SLOT_ORDER,
  normalizeSlotName,
  stripTimePrefix,
  formatTravelerPhrase,
  finalizeItinerary
};

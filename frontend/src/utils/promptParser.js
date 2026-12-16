const POPULAR_DESTINATIONS = [
  'Goa', 'Manali', 'Jaipur', 'Udaipur', 'Kerala', 'Ladakh', 'Varanasi',
  'Rishikesh', 'Tirupati', 'Kashmir', 'Srisailam', 'Paris', 'Tokyo', 'Dubai', 'Bali', 'Singapore'
];

const MONTHS = {
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3,
  may: 4, june: 5, jun: 5, july: 6, jul: 6, august: 7, aug: 7,
  september: 8, sep: 8, sept: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11
};

const MONTH_PATTERN = '(?:january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)';

function isValidCalendarDate(y, mZeroIndexed, d) {
  if (!Number.isInteger(y) || !Number.isInteger(mZeroIndexed) || !Number.isInteger(d)) return false;
  if (mZeroIndexed < 0 || mZeroIndexed > 11 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mZeroIndexed, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mZeroIndexed && dt.getUTCDate() === d;
}

function toISODate(y, mZeroIndexed, d) {
  return `${y}-${String(mZeroIndexed + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function inferUpcomingYear(mZeroIndexed, d, now) {
  const todayUTC = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let y = now.getFullYear();
  if (Date.UTC(y, mZeroIndexed, d) < todayUTC) {
    y += 1;
  }
  return y;
}

function addDaysISO(isoDate, delta) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function daysBetweenInclusive(sISO, eISO) {
  const [sy, sm, sd] = sISO.split('-').map(Number);
  const [ey, em, ed] = eISO.split('-').map(Number);
  return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000) + 1;
}

function toTitleCase(str) {
  return str.trim().replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

const NON_LOCATION_WORDS = /^(?:today|tomorrow|yesterday|now|next|this|coming|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)$/i;

function isLikelyLocation(raw) {
  if (!raw) return false;
  const trimmed = raw.trim().replace(/[.,;!?]+$/, '');
  if (trimmed.length < 2) return false;
  if (/^\d/.test(trimmed)) return false;
  if (NON_LOCATION_WORDS.test(trimmed)) return false;
  if (new RegExp(`^${MONTH_PATTERN}\\b`, 'i').test(trimmed)) return false;
  return true;
}

function extractJourneyParams(text) {
  const out = {};

  // Pattern 1: "from <Source> to <Destination>"
  const fromToMatch = text.match(
    /\bfrom\s+([A-Za-z][A-Za-z\s.-]{1,35}?)\s+to\s+([A-Za-z][A-Za-z\s.-]{1,35}?)(?=\s+(?:for|on|by|via|using|starting|tomorrow|today|next|in|under|within|with|including|one[-\s]?way|round[-\s]?trip|return|\d)\b|[.,;!?]|$)/i
  );
  if (fromToMatch) {
    const rawSource = fromToMatch[1].trim().replace(/[.,;!?]+$/, '');
    const rawDest = fromToMatch[2].trim().replace(/[.,;!?]+$/, '');
    if (isLikelyLocation(rawSource) && isLikelyLocation(rawDest)) {
      out.source = toTitleCase(rawSource);
      out.destination = toTitleCase(rawDest);
    }
  }

  // Pattern 2: standalone "from <Source>" (e.g. "trip to Goa from Mumbai for 3 days")
  if (!out.source) {
    const fromOnlyMatch = text.match(
      /\bfrom\s+([A-Za-z][A-Za-z\s.-]{1,35}?)(?=\s+(?:for|on|by|via|using|starting|tomorrow|today|next|in|under|within|with|including|one[-\s]?way|round[-\s]?trip|return|\d)\b|[.,;!?]|$)/i
    );
    if (fromOnlyMatch) {
      const rawSource = fromOnlyMatch[1].trim().replace(/[.,;!?]+$/, '');
      if (isLikelyLocation(rawSource)) {
        out.source = toTitleCase(rawSource);
      }
    }
  }

  // Transport preference & conflict detection
  const matchedModes = [];
  if (/\b(?:by\s+)?(?:flight|flights|fly|flying|plane|airplane|aeroplane|airways?)\b/i.test(text)) {
    matchedModes.push('flight');
  }
  if (/\b(?:by\s+)?(?:train|trains|rail|railway|railways)\b/i.test(text)) {
    matchedModes.push('train');
  }
  if (/\b(?:by\s+)?(?:bus|buses|coach|volvo)\b/i.test(text)) {
    matchedModes.push('bus');
  }
  if (/\b(?:by\s+)?(?:car|cars|self[-\s]?drive|driving|drive|road\s*trip)\b/i.test(text)) {
    matchedModes.push('car');
  }
  if (/\b(?:self[-\s]?arranged|own\s+transport|arrange\s+(?:my|our)\s+own\s+transport)\b/i.test(text)) {
    matchedModes.push('self_arranged');
  }

  if (matchedModes.length === 1) {
    out.transportPreference = matchedModes[0];
  } else if (matchedModes.length > 1) {
    out.transportConflict = `Conflicting transport modes detected (${matchedModes.join(' vs ')}). Please specify only one.`;
  }

  // Journey type
  const hasOneWay = /\b(?:one[-\s]?way|single\s+trip)\b/i.test(text);
  const hasRoundTrip = /\b(?:round[-\s]?trip|return\s+trip|two[-\s]?way|both\s+ways)\b/i.test(text);
  if (hasOneWay && !hasRoundTrip) {
    out.journeyType = 'one_way';
  } else if (hasRoundTrip && !hasOneWay) {
    out.journeyType = 'round_trip';
  }

  // Explicit budget scope phrases (never infer solely from mentioning a transport mode)
  const hasIncludeScope = /\b(?:including|include|with)\s+(?:travel(?:\s+expenses?)?|intercity(?:\s+travel|\s+expenses?)?|flights?(?:\s+expenses?|\s+tickets?)?|train\s+(?:tickets?|expenses?)|bus\s+(?:tickets?|expenses?)|transportation(?:\s+from\s+source|\s+expenses?)?|journey(?:\s+expenses?)?)\b/i.test(text);
  const hasExcludeScope = /\b(?:excluding|exclude|without)\s+(?:travel(?:\s+expenses?)?|intercity(?:\s+travel|\s+expenses?)?|flights?(?:\s+expenses?|\s+tickets?)?|train\s+(?:tickets?|expenses?)|bus\s+(?:tickets?|expenses?)|transportation(?:\s+from\s+source|\s+expenses?)?|journey(?:\s+expenses?)?)\b|\bdestination\s+expenses?\s+only\b|\btickets?\s+already\s+booked\b/i.test(text);
  if (hasIncludeScope && !hasExcludeScope) {
    out.includeIntercityInBudget = true;
  } else if (hasExcludeScope && !hasIncludeScope) {
    out.includeIntercityInBudget = false;
  }

  return out;
}

function extractDestination(text, excludedSource = null) {
  const cleanedText = excludedSource
    ? text.replace(new RegExp(`\\bfrom\\s+${excludedSource.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), '')
    : text;
  const match = POPULAR_DESTINATIONS.find((d) => new RegExp(`\\b${d}\\b`, 'i').test(cleanedText));
  if (match) return match;
  const toMatch = cleanedText.match(/\b(?:to|visit|in)\s+([A-Za-z][A-Za-z\s]{1,35}?)(?=\s+(?:for|from|on|by|via|using|starting|tomorrow|today|next|in|under|within|with|including|one[-\s]?way|round[-\s]?trip|return|\d)\b|[.,;!?]|$)/i);
  if (toMatch && toMatch[1].trim().length > 2) {
    const raw = toMatch[1].trim().replace(/[.,;!?]+$/, '');
    if (!MONTHS.hasOwnProperty(raw.toLowerCase())) {
      return raw.replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }
  return null;
}

function extractDuration(text) {
  const durMatch = text.match(/(\d+)\s*(?:-|to)?\s*(?:day|days|d|night|nights)\b/i);
  if (durMatch && durMatch[1]) {
    const d = parseInt(durMatch[1], 10);
    if (d >= 1 && d <= 14) return { duration: d };
    if (d > 14) return { durationError: `Requested duration (${d} days) exceeds the 14-day maximum.` };
  }
  return {};
}

function extractTravelers(text) {
  const out = {};
  const adultsChildrenMatch = text.match(/(\d+)\s*adults?\s*(?:and|&|\+)\s*(\d+)\s*(?:children|kids)/i);
  const familyOfMatch = text.match(/\bfamily\s+of\s+(\d+)\b/i);
  const groupOfMatch = text.match(/\bgroup\s+of\s+(\d+)\b/i);
  const withFriendsMatch = text.match(/\bwith\s+(\d+)\s+friends?\b/i);
  const countMatch = text.match(/(\d+)\s*(?:passengers?|travelers?|travellers?|persons?|people|adults?|members?|friends?|pax)\b/i);

  if (adultsChildrenMatch) {
    out.travelerCount = parseInt(adultsChildrenMatch[1], 10) + parseInt(adultsChildrenMatch[2], 10);
    out.travelers = 'family';
  } else if (familyOfMatch) {
    out.travelerCount = parseInt(familyOfMatch[1], 10);
    out.travelers = 'family';
  } else if (groupOfMatch) {
    out.travelerCount = parseInt(groupOfMatch[1], 10);
    out.travelers = 'friends';
  } else if (withFriendsMatch) {
    const fCount = parseInt(withFriendsMatch[1], 10);
    out.travelerCount = fCount;
    out.travelers = 'friends';
    out.travelerAmbiguous = true;
    out.travelerAmbiguityNote = `Detected "with ${fCount} friends" — confirm whether total headcount is ${fCount} or ${fCount + 1} including you.`;
  } else if (countMatch && countMatch[1]) {
    const c = parseInt(countMatch[1], 10);
    if (c >= 1 && c <= 50) {
      out.travelerCount = c;
      if (/\bsolo\b/i.test(text)) {
        if (c === 1) out.travelers = 'solo';
        else out.travelerConflict = `Conflict: "solo" implies 1 traveler, but ${c} travelers were specified.`;
      } else if (/\bcouple\b/i.test(text)) {
        if (c === 2) out.travelers = 'couple';
        else out.travelerConflict = `Conflict: "couple" implies 2 travelers, but ${c} travelers were specified.`;
      } else if (/\bfamily\b/i.test(text)) {
        out.travelers = 'family';
      } else if (/\b(?:friends?|group)\b/i.test(text)) {
        out.travelers = 'friends';
      }
    }
  } else if (/\bcouple\b/i.test(text)) {
    out.travelerCount = 2;
    out.travelers = 'couple';
  } else if (/\bsolo\b/i.test(text)) {
    out.travelerCount = 1;
    out.travelers = 'solo';
  } else if (/\bfamily\b/i.test(text)) {
    out.travelers = 'family';
  }
  return out;
}

function parseShorthandAmount(rawStr) {
  const clean = String(rawStr).toLowerCase().replace(/,/g, '').trim();
  const num = parseFloat(clean);
  if (!Number.isFinite(num)) return null;
  if (/k\b|thousand/.test(clean)) return Math.round(num * 1000);
  if (/lakh|lac/.test(clean)) return Math.round(num * 100000);
  return Math.round(num);
}

function extractBudget(text, currentCurrency, travelerCount) {
  const out = {};
  if (/(?:€|eur|£|gbp)\s*\d+/i.test(text) || /\d+\s*(?:€|eur|£|gbp)\b/i.test(text)) {
    out.unsupportedCurrency = true;
    return out;
  }

  const isApprox = /\b(?:around|approximately|approx\.?|roughly)\b/i.test(text);
  const isPerPerson = /\b(?:per\s*person|each|pp)\b/i.test(text);

  const hasUsd = /(\$\s*[0-9,]+|\busd\s*[0-9,]+|[0-9,]+\s*usd\b)/i.test(text);
  const hasInr = /(₹|rs\.?|inr|rupees?|\blakhs?\b|\blacs?\b)/i.test(text);
  if (hasUsd) out.currency = 'USD';
  else if (hasInr) out.currency = 'INR';

  const amtGroup = '([0-9][0-9,]*(?:\\.[0-9]+)?\\s*(?:k|thousand|lakhs?|lacs?)?)';
  const patterns = [
    new RegExp(`(?:within\\s+budget|maximum\\s+budget|max\\s+budget|my\\s+budget\\s+is|budget\\s+(?:of)?|not\\s+more\\s+than|up\\s*to|within|under|around|approximately|approx\\.?)\\s*(?:a\\s+)?(?:₹|rs\\.?|inr|us\\$|\\$|usd)?\\s*${amtGroup}`, 'i'),
    new RegExp(`(?:with\\s+(?:a\\s+)?)?(?:₹|rs\\.?|inr|us\\$|\\$|usd)?\\s*${amtGroup}\\s*(?:per\\s*person\\s*)?(?:budget|rupees?|inr|usd)\\b`, 'i'),
    new RegExp(`(?:₹|rs\\.?|inr|us\\$|\\$|usd)\\s*${amtGroup}`, 'i')
  ];

  let matchedRaw = null;
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const val = parseShorthandAmount(m[1]);
      // Guard against accidentally matching a 4-digit year (e.g., 2026, 2027) when no currency/budget keyword is tightly bound
      if (val !== null && val > 0) {
        matchedRaw = m[1];
        break;
      }
    }
  }

  if (matchedRaw) {
    let amount = parseShorthandAmount(matchedRaw);
    if (isPerPerson && travelerCount && travelerCount > 0) {
      out.budgetInterpretation = `${amount} per person × ${travelerCount} travelers = ${amount * travelerCount} total`;
      amount = amount * travelerCount;
    }
    if (amount > 0) {
      out.maxBudget = amount;
      if (isApprox) out.budgetIsApproximate = true;
    }
  }

  // Only set comfort preference (budget tier) when explicitly stated — never infer from numeric maxBudget
  if (/\b(?:luxury|premium|5[- ]?star|upscale)\b/i.test(text)) {
    out.budget = 'luxury';
  } else if (/\b(?:budget[- ]?friendly|low[- ]?budget|cheap|backpacker|economical)\b/i.test(text)) {
    out.budget = 'budget';
  } else if (/\b(?:moderate(?:\s+comfort)?|mid[- ]?range|standard\s+comfort)\b/i.test(text)) {
    out.budget = 'moderate';
  }
  return out;
}

function extractDates(text, now, parsedDuration) {
  const out = {};

  // 1. ISO range: 2026-12-14 to 2026-12-15
  const isoRange = text.match(/(\d{4})-(\d{2})-(\d{2})\s*(?:to|until|–|-)\s*(\d{4})-(\d{2})-(\d{2})/i);
  if (isoRange) {
    const s = isoRange.slice(1, 4).map(Number);
    const e = isoRange.slice(4, 7).map(Number);
    if (!isValidCalendarDate(s[0], s[1] - 1, s[2]) || !isValidCalendarDate(e[0], e[1] - 1, e[2])) {
      return { dateError: 'Invalid calendar date supplied.' };
    }
    const startDate = toISODate(s[0], s[1] - 1, s[2]);
    const endDate = toISODate(e[0], e[1] - 1, e[2]);
    if (endDate < startDate) return { dateError: 'End date cannot precede start date.' };
    return { dateMode: 'exact', startDate, endDate, duration: daysBetweenInclusive(startDate, endDate) };
  }

  // 2. DD/MM/YYYY range: 14/12/2026 to 15/12/2026
  const dmyRange = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s*(?:to|until|–|-)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
  if (dmyRange) {
    const [d1, m1, y1] = [Number(dmyRange[1]), Number(dmyRange[2]) - 1, Number(dmyRange[3])];
    const [d2, m2, y2] = [Number(dmyRange[4]), Number(dmyRange[5]) - 1, Number(dmyRange[6])];
    if (!isValidCalendarDate(y1, m1, d1) || !isValidCalendarDate(y2, m2, d2)) {
      return { dateError: 'Invalid DD/MM/YYYY calendar date.' };
    }
    const startDate = toISODate(y1, m1, d1);
    const endDate = toISODate(y2, m2, d2);
    if (endDate < startDate) return { dateError: 'End date cannot precede start date.' };
    return { dateMode: 'exact', startDate, endDate, duration: daysBetweenInclusive(startDate, endDate) };
  }

  // 3. Day + Day + Shared Month: "14th and 15th December", "14th to 15th December", "14–15 December"
  const sharedDayFirst = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:and|to|until|–|-)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})(?:,?\\s*(\\d{4}))?\\b`, 'i'));
  if (sharedDayFirst) {
    const d1 = parseInt(sharedDayFirst[1], 10);
    const d2 = parseInt(sharedDayFirst[2], 10);
    const m = MONTHS[sharedDayFirst[3].toLowerCase()];
    const y = sharedDayFirst[4] ? parseInt(sharedDayFirst[4], 10) : inferUpcomingYear(m, d1, now);
    if (!isValidCalendarDate(y, m, d1) || !isValidCalendarDate(y, m, d2)) {
      return { dateError: 'Invalid calendar date supplied.' };
    }
    const startDate = toISODate(y, m, d1);
    const endDate = toISODate(y, m, d2);
    if (endDate < startDate) return { dateError: 'End date cannot precede start date.' };
    return { dateMode: 'exact', startDate, endDate, duration: daysBetweenInclusive(startDate, endDate) };
  }

  // 4. Shared Month + Day + Day: "December 14 to 15", "December 14th and 15th", "Dec 14–15"
  const sharedMonthFirst = text.match(new RegExp(`\\b(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:and|to|until|–|-)\\s*(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'i'));
  if (sharedMonthFirst) {
    const m = MONTHS[sharedMonthFirst[1].toLowerCase()];
    const d1 = parseInt(sharedMonthFirst[2], 10);
    const d2 = parseInt(sharedMonthFirst[3], 10);
    const y = sharedMonthFirst[4] ? parseInt(sharedMonthFirst[4], 10) : inferUpcomingYear(m, d1, now);
    if (!isValidCalendarDate(y, m, d1) || !isValidCalendarDate(y, m, d2)) {
      return { dateError: 'Invalid calendar date supplied.' };
    }
    const startDate = toISODate(y, m, d1);
    const endDate = toISODate(y, m, d2);
    if (endDate < startDate) return { dateError: 'End date cannot precede start date.' };
    return { dateMode: 'exact', startDate, endDate, duration: daysBetweenInclusive(startDate, endDate) };
  }

  // 5. Full cross-month Month-First: "from January 10 to January 14, 2027"
  const monthFirstRange = text.match(new RegExp(`\\b(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\s+(?:and|to|until|–|-)\\s+(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'i'));
  if (monthFirstRange) {
    const m1 = MONTHS[monthFirstRange[1].toLowerCase()];
    const d1 = parseInt(monthFirstRange[2], 10);
    const m2 = MONTHS[monthFirstRange[4].toLowerCase()];
    const d2 = parseInt(monthFirstRange[5], 10);
    const y1 = monthFirstRange[3] ? parseInt(monthFirstRange[3], 10) : inferUpcomingYear(m1, d1, now);
    const y2 = monthFirstRange[6] ? parseInt(monthFirstRange[6], 10) : (m2 < m1 ? y1 + 1 : y1);
    if (!isValidCalendarDate(y1, m1, d1) || !isValidCalendarDate(y2, m2, d2)) {
      return { dateError: 'Invalid calendar date supplied.' };
    }
    const startDate = toISODate(y1, m1, d1);
    const endDate = toISODate(y2, m2, d2);
    if (endDate < startDate) return { dateError: 'End date cannot precede start date.' };
    return { dateMode: 'exact', startDate, endDate, duration: daysBetweenInclusive(startDate, endDate) };
  }

  // 6. Full cross-month Day-First: "28 December to 2 January"
  const dayFirstRange = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})(?:,?\\s*(\\d{4}))?\\s+(?:and|to|until|–|-)\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})(?:,?\\s*(\\d{4}))?\\b`, 'i'));
  if (dayFirstRange) {
    const d1 = parseInt(dayFirstRange[1], 10);
    const m1 = MONTHS[dayFirstRange[2].toLowerCase()];
    const d2 = parseInt(dayFirstRange[4], 10);
    const m2 = MONTHS[dayFirstRange[5].toLowerCase()];
    const y1 = dayFirstRange[3] ? parseInt(dayFirstRange[3], 10) : inferUpcomingYear(m1, d1, now);
    const y2 = dayFirstRange[6] ? parseInt(dayFirstRange[6], 10) : (m2 < m1 ? y1 + 1 : y1);
    if (!isValidCalendarDate(y1, m1, d1) || !isValidCalendarDate(y2, m2, d2)) {
      return { dateError: 'Invalid calendar date supplied.' };
    }
    const startDate = toISODate(y1, m1, d1);
    const endDate = toISODate(y2, m2, d2);
    if (endDate < startDate) return { dateError: 'End date cannot precede start date.' };
    return { dateMode: 'exact', startDate, endDate, duration: daysBetweenInclusive(startDate, endDate) };
  }

  // 7. Single invalid date check (e.g., "on February 30, 2027")
  const singleMonthDay = text.match(new RegExp(`\\b(?:on|starting)\\s+(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'i'));
  if (singleMonthDay) {
    const m = MONTHS[singleMonthDay[1].toLowerCase()];
    const d = parseInt(singleMonthDay[2], 10);
    const y = singleMonthDay[3] ? parseInt(singleMonthDay[3], 10) : inferUpcomingYear(m, d, now);
    if (!isValidCalendarDate(y, m, d)) {
      return { dateError: `Invalid calendar date: ${singleMonthDay[1]} ${d}, ${y}.` };
    }
    const startDate = toISODate(y, m, d);
    if (parsedDuration) {
      return { dateMode: 'exact', startDate, endDate: addDaysISO(startDate, parsedDuration - 1), duration: parsedDuration };
    }
    return { dateMode: 'exact', startDate, endDate: startDate, duration: 1 };
  }

  // 8. Relative: today / tomorrow
  if (/\btomorrow\b/i.test(text)) {
    const base = toISODate(now.getFullYear(), now.getMonth(), now.getDate());
    const startDate = addDaysISO(base, 1);
    const dur = parsedDuration || 1;
    return { dateMode: 'exact', startDate, endDate: addDaysISO(startDate, dur - 1), duration: dur };
  }
  if (/\btoday\b/i.test(text)) {
    const startDate = toISODate(now.getFullYear(), now.getMonth(), now.getDate());
    const dur = parsedDuration || 1;
    return { dateMode: 'exact', startDate, endDate: addDaysISO(startDate, dur - 1), duration: dur };
  }

  // 9. Approximate Month: "next month", "in February 2027", "in January"
  if (/\bnext\s+month\b/i.test(text)) {
    const nextM = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return { dateMode: 'month', travelMonth: `${nextM.getFullYear()}-${String(nextM.getMonth() + 1).padStart(2, '0')}` };
  }
  const inMonthMatch = text.match(new RegExp(`\\bin\\s+(${MONTH_PATTERN})(?:\\s+(\\d{4}))?\\b`, 'i'));
  if (inMonthMatch) {
    const m = MONTHS[inMonthMatch[1].toLowerCase()];
    let y = inMonthMatch[2] ? parseInt(inMonthMatch[2], 10) : now.getFullYear();
    if (!inMonthMatch[2] && m < now.getMonth()) y += 1;
    return { dateMode: 'month', travelMonth: `${y}-${String(m + 1).padStart(2, '0')}` };
  }

  return out;
}

export function parseNaturalPrompt(text, { currentCurrency = 'INR', now = new Date() } = {}) {
  if (!text || !text.trim()) return {};
  const detected = {};

  const journeyInfo = extractJourneyParams(text);
  if (journeyInfo.source) detected.source = journeyInfo.source;
  if (journeyInfo.transportPreference) detected.transportPreference = journeyInfo.transportPreference;
  if (journeyInfo.transportConflict) detected.transportConflict = journeyInfo.transportConflict;
  if (journeyInfo.journeyType) detected.journeyType = journeyInfo.journeyType;
  if (journeyInfo.includeIntercityInBudget !== undefined) {
    detected.includeIntercityInBudget = journeyInfo.includeIntercityInBudget;
  }

  const dest = journeyInfo.destination || extractDestination(text, journeyInfo.source || null);
  if (dest) detected.destination = dest;

  const durInfo = extractDuration(text);
  if (durInfo.duration) detected.duration = durInfo.duration;
  if (durInfo.durationError) detected.durationError = durInfo.durationError;

  const travelersInfo = extractTravelers(text);
  Object.assign(detected, travelersInfo);

  const dateInfo = extractDates(text, now, durInfo.duration);
  if (dateInfo.dateError) {
    detected.dateError = dateInfo.dateError;
  } else if (dateInfo.dateMode) {
    if (durInfo.duration && dateInfo.dateMode === 'exact' && dateInfo.duration !== durInfo.duration) {
      detected.durationConflict = `Explicit duration (${durInfo.duration} days) conflicts with date range (${dateInfo.duration} days).`;
    }
    detected.dateMode = dateInfo.dateMode;
    if (dateInfo.startDate) detected.startDate = dateInfo.startDate;
    if (dateInfo.endDate) detected.endDate = dateInfo.endDate;
    if (dateInfo.travelMonth) detected.travelMonth = dateInfo.travelMonth;
    if (dateInfo.duration) detected.duration = dateInfo.duration;
  }

  const budgetInfo = extractBudget(text, currentCurrency, detected.travelerCount);
  Object.assign(detected, budgetInfo);

  const matchedInterests = [];
  if (/beach|sea|coast/i.test(text)) matchedInterests.push('Beach & Coastal Leisure');
  if (/food|seafood|culinary|eat/i.test(text)) matchedInterests.push('Food & Gastronomy');
  if (/culture|heritage|temple|monument/i.test(text)) matchedInterests.push('Culture & History');
  if (/sport|scuba|adventure|trek/i.test(text)) matchedInterests.push('Outdoor Adventure');
  if (/nightlife|party|pub|club/i.test(text)) matchedInterests.push('Nightlife & Social');
  if (/wellness|relax|spa|ayurveda/i.test(text)) matchedInterests.push('Relaxation & Wellness');
  if (matchedInterests.length > 0) detected.interests = matchedInterests;

  return detected;
}

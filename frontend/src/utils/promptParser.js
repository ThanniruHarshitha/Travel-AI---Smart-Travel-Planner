const POPULAR_DESTINATIONS = [
  'Goa', 'Manali', 'Jaipur', 'Udaipur', 'Kerala', 'Ladakh', 'Varanasi',
  'Rishikesh', 'Tirupati', 'Kashmir', 'Paris', 'Tokyo', 'Dubai', 'Bali', 'Singapore'
];

const MONTHS = {
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3,
  may: 4, june: 5, jun: 5, july: 6, jul: 6, august: 7, aug: 7,
  september: 8, sep: 8, sept: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11
};

export function parseNaturalPrompt(text, { currentCurrency = 'INR', now = new Date() } = {}) {
  if (!text || !text.trim()) return {};
  const detected = {};

  // 1. Destination
  const destMatch = POPULAR_DESTINATIONS.find((d) => new RegExp(`\\b${d}\\b`, 'i').test(text));
  if (destMatch) {
    detected.destination = destMatch;
  } else {
    const toMatch = text.match(/\b(?:to|visit|in)\s+([A-Za-z][A-Za-z\s]{1,35}?)(?=\s+(?:for|from|next|under|within|with|including|\d|\.|$))/i);
    if (toMatch && toMatch[1].trim().length > 2) {
      detected.destination = toMatch[1].trim();
    }
  }

  // 2. Explicit Exact Date Range ("from January 10 to January 14, 2027")
  const rangeMatch = text.match(/from\s+([A-Za-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?\s+to\s+([A-Za-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?/i);
  if (rangeMatch) {
    const m1 = MONTHS[rangeMatch[1].toLowerCase()];
    const d1 = parseInt(rangeMatch[2], 10);
    const m2 = MONTHS[rangeMatch[4].toLowerCase()];
    const d2 = parseInt(rangeMatch[5], 10);
    const y2 = rangeMatch[6] ? parseInt(rangeMatch[6], 10) : now.getFullYear();
    const y1 = rangeMatch[3] ? parseInt(rangeMatch[3], 10) : y2;
    if (m1 !== undefined && m2 !== undefined) {
      const s = new Date(Date.UTC(y1, m1, d1));
      const e = new Date(Date.UTC(y2, m2, d2));
      const diff = Math.round((e - s) / 86400000) + 1;
      if (diff >= 1 && diff <= 14) {
        detected.dateMode = 'exact';
        detected.startDate = s.toISOString().slice(0, 10);
        detected.endDate = e.toISOString().slice(0, 10);
        detected.duration = diff;
      }
    }
  } else if (/\bnext\s+month\b/i.test(text)) {
    const nextM = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const yyyy = nextM.getFullYear();
    const mm = String(nextM.getMonth() + 1).padStart(2, '0');
    detected.dateMode = 'month';
    detected.travelMonth = `${yyyy}-${mm}`;
  }

  // 3. Duration (if not already set by exact range)
  if (!detected.duration) {
    const durMatch = text.match(/(\d+)\s*(?:-|to)?\s*(?:day|days|d|night|nights)\b/i);
    if (durMatch && durMatch[1]) {
      const d = parseInt(durMatch[1], 10);
      if (d >= 1 && d <= 14) detected.duration = d;
    }
  }

  // 4. Traveler Count & Category (never auto-assume 2 people = romantic couple)
  const adultsChildrenMatch = text.match(/(\d+)\s*adults?\s*(?:and|&|\+)\s*(\d+)\s*(?:children|kids)/i);
  const familyOfMatch = text.match(/\bfamily\s+of\s+(\d+)\b/i);
  const groupOfMatch = text.match(/\bgroup\s+of\s+(\d+)\b/i);
  const withFriendsMatch = text.match(/\bwith\s+(\d+)\s+friends?\b/i);
  const countMatch = text.match(/(\d+)\s*(?:passengers?|travelers?|travellers?|persons?|people|adults?|members?|friends?|pax)\b/i);

  if (adultsChildrenMatch) {
    detected.travelerCount = parseInt(adultsChildrenMatch[1], 10) + parseInt(adultsChildrenMatch[2], 10);
    detected.travelers = 'family';
  } else if (familyOfMatch) {
    detected.travelerCount = parseInt(familyOfMatch[1], 10);
    detected.travelers = 'family';
  } else if (groupOfMatch) {
    detected.travelerCount = parseInt(groupOfMatch[1], 10);
    detected.travelers = 'friends';
  } else if (withFriendsMatch) {
    const fCount = parseInt(withFriendsMatch[1], 10);
    detected.travelerCount = fCount;
    detected.travelers = 'friends';
    detected.travelerAmbiguous = true;
    detected.travelerAmbiguityNote = `Detected "with ${fCount} friends" — confirm whether total headcount is ${fCount} or ${fCount + 1} including you.`;
  } else if (countMatch && countMatch[1]) {
    const c = parseInt(countMatch[1], 10);
    if (c >= 1 && c <= 50) {
      detected.travelerCount = c;
      if (c === 1) detected.travelers = 'solo';
      else if (/\bcouple\b/i.test(text)) detected.travelers = 'couple';
      else if (/\bfamily\b/i.test(text)) detected.travelers = 'family';
      else detected.travelers = 'friends';
    }
  } else if (/\bcouple\b/i.test(text)) {
    detected.travelerCount = 2;
    detected.travelers = 'couple';
  } else if (/\bsolo\b/i.test(text)) {
    detected.travelerCount = 1;
    detected.travelers = 'solo';
  }

  // 5. Currency & Budget Extraction
  if (/(?:€|eur|£|gbp)\s*\d+/i.test(text)) {
    detected.unsupportedCurrency = true;
  } else {
    const hasUsd = /(\$\s*[0-9,]+|\busd\s*[0-9,]+)/i.test(text);
    const hasInr = /(₹|rs\.?|inr|\blakh|\blac)/i.test(text);
    if (hasUsd) detected.currency = 'USD';
    else if (hasInr) detected.currency = 'INR';

    const budgetRegex = /(?:(?:within\s+budget|maximum\s+budget|max\s+budget|budget\s+(?:of)?|within|under)\s*(?:₹|rs\.?|inr|us\$|\$|usd)?\s*|(?:₹|rs\.?|inr|us\$|\$|usd)\s*)([0-9,]+(?:\.[0-9]+)?\s*(?:k|thousand|lakhs?|lacs?)?)/i;
    const budgetMatch = text.match(budgetRegex);
    if (budgetMatch && budgetMatch[1]) {
      const raw = budgetMatch[1].toLowerCase().replace(/,/g, '').trim();
      const num = parseFloat(raw);
      let amount = num;
      if (/\b(?:k|thousand)\b/.test(raw) || /\d+k$/.test(raw)) amount = num * 1000;
      else if (/lakh|lac/.test(raw)) amount = num * 100000;
      if (Number.isFinite(amount) && amount > 0) {
        detected.maxBudget = Math.round(amount);
        const effCurr = detected.currency || currentCurrency;
        if (effCurr === 'USD') {
          detected.budget = amount < 400 ? 'budget' : amount < 1500 ? 'moderate' : 'luxury';
        } else {
          detected.budget = amount < 8000 ? 'budget' : amount < 25000 ? 'moderate' : 'luxury';
        }
      }
    }
  }

  // 6. Interests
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

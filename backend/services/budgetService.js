/**
 * Independent Budget Validation & Optimization Service
 * 
 * The backend, NOT the AI model, is the final authority for budget calculations.
 * Computes:
 *   Accommodation + Food + Local Transport + Activities + Miscellaneous Buffer = Total Cost
 * Validates against user budget ceiling and optimizes if exceeded.
 */

// Base rates per day by currency and tier
const TIER_RATES = {
  INR: {
    budget: {
      stayPerRoomNight: 1200,      // Hostels (Zostel), homestays, guesthouses
      foodPerPersonDay: 600,       // Local dhabas, street food, authentic thalis
      transportPerGroupDay: 400,   // Metro, shared auto, state buses
      miscBufferRatio: 0.05
    },
    moderate: {
      stayPerRoomNight: 3500,      // 3-4 star boutique hotels, heritage homestays
      foodPerPersonDay: 1500,      // Regional cafes, multi-cuisine bistros
      transportPerGroupDay: 1600,  // Private Ola/Uber cabs, local scooter rental
      miscBufferRatio: 0.08
    },
    luxury: {
      stayPerRoomNight: 11000,     // 5-star royal palaces, luxury beachfront resorts
      foodPerPersonDay: 4000,      // Fine dining, chef curations, waterfront restaurants
      transportPerGroupDay: 4500,  // Dedicated private AC chauffeur vehicle
      miscBufferRatio: 0.10
    }
  },
  USD: {
    budget: {
      stayPerRoomNight: 35,
      foodPerPersonDay: 20,
      transportPerGroupDay: 12,
      miscBufferRatio: 0.05
    },
    moderate: {
      stayPerRoomNight: 110,
      foodPerPersonDay: 55,
      transportPerGroupDay: 40,
      miscBufferRatio: 0.08
    },
    luxury: {
      stayPerRoomNight: 280,
      foodPerPersonDay: 140,
      transportPerGroupDay: 120,
      miscBufferRatio: 0.10
    }
  }
};

/**
 * Validates whether a numeric token uses valid unformatted, international (3-digit),
 * or Indian (2,2,3) comma grouping with optional decimal digits.
 */
function isValidNumberToken(token) {
  if (typeof token !== 'string' || token.length === 0) return false;
  if (/^\d+(?:\.\d+)?$/.test(token)) return true;
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(token)) return true;
  if (/^\d{1,2}(?:,\d{2})*,\d{3}(?:\.\d+)?$/.test(token)) return true;
  return false;
}

/**
 * Detects explicit currency indicators in a cost string (case-insensitive).
 * Supports INR (₹, INR, Rs, Rs.) and USD ($, US$, USD), and flags unsupported indicators.
 */
function detectExplicitCurrencies(str) {
  const detected = new Set();
  const unsupported = new Set();

  // Check unsupported non-US dollar prefixes (e.g., A$, AU$, C$, CA$, S$, SG$, NZ$, HK$)
  const nonUsDollarMatches = str.match(/(?:^|[^a-z])(?:au?|ca?|sg?|nz|hk)\s*\$/gi);
  if (nonUsDollarMatches) {
    nonUsDollarMatches.forEach((m) => unsupported.add(m.trim().toUpperCase()));
  }

  // Check unsupported currency symbols
  const unsupportedSymbols = str.match(/[€£¥₩₽฿₫]/g);
  if (unsupportedSymbols) {
    unsupportedSymbols.forEach((s) => unsupported.add(s));
  }

  // Check unsupported ISO currency codes
  const unsupportedCodes = str.match(
    /\b(?:eur|gbp|jpy|aud|cad|chf|aed|sgd|thb|myr|cny|rmb|hkd|nzd|sar|qar|kwd|lkr|npr|bdt|pkr|idr|vnd|php|krw|twd)\b/gi
  );
  if (unsupportedCodes) {
    unsupportedCodes.forEach((c) => unsupported.add(c.toUpperCase()));
  }

  // Supported INR indicators: ₹, INR, Rs, Rs.
  if (str.includes('₹')) detected.add('INR');
  if (/(?:^|[^a-z])inr(?=\s*[0-9.,+-]|[^a-z]|$)/i.test(str)) detected.add('INR');
  if (/(?:^|[^a-z])rs\.?(?=\s*[0-9.,+-]|[^a-z]|$)/i.test(str)) detected.add('INR');

  // Supported USD indicators: US$, USD, $ (excluding non-US dollar prefixes already matched)
  if (/(?:^|[^a-z])us\$/i.test(str)) detected.add('USD');
  if (/(?:^|[^a-z])usd(?=\s*[0-9.,+-]|[^a-z]|$)/i.test(str)) detected.add('USD');
  const bareDollarMatches = str.match(/(?:^|[^a-z])\$/gi);
  if (bareDollarMatches) {
    detected.add('USD');
  }

  return {
    detected: Array.from(detected),
    unsupported: Array.from(unsupported)
  };
}

/**
 * Structured cost parser and validator.
 * Returns { valid, amount, detectedCurrency, errorType, errorMessage, original }.
 * Does not perform cross-currency conversion.
 */
function parseAndValidateCost(costStr, currency = 'INR') {
  const expectedCurrency = currency === 'USD' ? 'USD' : 'INR';

  if (costStr === null || costStr === undefined || costStr === '') {
    return {
      valid: true,
      amount: 0,
      detectedCurrency: null,
      errorType: null,
      errorMessage: null,
      original: costStr
    };
  }

  if (typeof costStr === 'number') {
    if (!Number.isFinite(costStr)) {
      return {
        valid: false,
        amount: null,
        detectedCurrency: null,
        errorType: 'malformed_number',
        errorMessage: `Malformed numeric cost value (${costStr})`,
        original: costStr
      };
    }
    if (costStr < 0) {
      return {
        valid: false,
        amount: null,
        detectedCurrency: null,
        errorType: 'negative_cost',
        errorMessage: `Negative cost value (${costStr}) is not allowed`,
        original: costStr
      };
    }
    return {
      valid: true,
      amount: costStr,
      detectedCurrency: null,
      errorType: null,
      errorMessage: null,
      original: costStr
    };
  }

  const raw = String(costStr).trim();
  if (!raw) {
    return {
      valid: true,
      amount: 0,
      detectedCurrency: null,
      errorType: null,
      errorMessage: null,
      original: costStr
    };
  }

  const str = raw.toLowerCase();

  // 1. Detect negative cost values (e.g., "-50", "-₹100", "₹-100", "-$25", "INR -500")
  if (/(?:^|(?:₹|rs\.?|inr|us\$|\$|usd)\s*|(?:-|–|—|\bto\b|\/)\s*)-\s*(?:₹|rs\.?|inr|us\$|\$|usd)?\s*[0-9.,]/i.test(raw)) {
    return {
      valid: false,
      amount: null,
      detectedCurrency: null,
      errorType: 'negative_cost',
      errorMessage: `Negative cost "${raw}" is not allowed`,
      original: costStr
    };
  }

  // 2. Detect explicit currency indicators (INR, USD, mixed, or unsupported)
  const { detected, unsupported } = detectExplicitCurrencies(raw);

  if (unsupported.length > 0) {
    return {
      valid: false,
      amount: null,
      detectedCurrency: unsupported[0],
      errorType: 'unsupported_currency',
      errorMessage: `Unsupported currency indicator (${unsupported.join(', ')}) in "${raw}" for ${expectedCurrency} trip`,
      original: costStr
    };
  }

  if (detected.length > 1) {
    return {
      valid: false,
      amount: null,
      detectedCurrency: detected.join('/'),
      errorType: 'mixed_currency',
      errorMessage: `Mixed currencies (${detected.join(' and ')}) detected in "${raw}"`,
      original: costStr
    };
  }

  const detectedCurrency = detected.length === 1 ? detected[0] : null;
  if (detectedCurrency && detectedCurrency !== expectedCurrency) {
    return {
      valid: false,
      amount: null,
      detectedCurrency,
      errorType: 'currency_mismatch',
      errorMessage: `Currency mismatch: "${raw}" specifies ${detectedCurrency} inside a ${expectedCurrency} itinerary`,
      original: costStr
    };
  }

  // 3. Handle pure free / zero-cost labels (when no currency mismatch/unsupported error)
  if (/^(?:free(?:\s+(?:entry|admission|access|for\s+all))?(?:\s*\([^)]*\))?|nil|none|n\/a|complimentary)$/i.test(str)) {
    return {
      valid: true,
      amount: 0,
      detectedCurrency,
      errorType: null,
      errorMessage: null,
      original: costStr
    };
  }

  // 4. Handle explicit range formats (e.g., "₹500–₹1,200", "₹500 - 1,200", "$10 to $25", "500 - 1,200")
  const rangeRegex = /(?:^|[\s/])(?:free|(?:₹|rs\.?|inr|us\$|\$|usd)\s*([0-9.,]+)|([0-9.,]+)\s*(?:₹|rs\.?|inr|us\$|\$|usd)?)\s*(?:-|–|—|\bto\b|\/)\s*(?:₹|rs\.?|inr|us\$|\$|usd)?\s*([0-9.,]+)(?:\s*(?:₹|rs\.?|inr|us\$|\$|usd))?/i;
  const rangeMatch = raw.match(rangeRegex);
  if (rangeMatch) {
    const leftToken = rangeMatch[1] || rangeMatch[2] || null;
    const rightToken = rangeMatch[3];
    const bounds = [];

    if (leftToken !== null) {
      if (!isValidNumberToken(leftToken)) {
        return {
          valid: false,
          amount: null,
          detectedCurrency,
          errorType: 'malformed_number',
          errorMessage: `Malformed numeric value "${leftToken}" in range "${raw}"`,
          original: costStr
        };
      }
      bounds.push(parseFloat(leftToken.replace(/,/g, '')));
    }

    if (!isValidNumberToken(rightToken)) {
      return {
        valid: false,
        amount: null,
        detectedCurrency,
        errorType: 'malformed_number',
        errorMessage: `Malformed numeric value "${rightToken}" in range "${raw}"`,
        original: costStr
      };
    }
    bounds.push(parseFloat(rightToken.replace(/,/g, '')));

    return {
      valid: true,
      amount: Math.max(...bounds),
      detectedCurrency,
      errorType: null,
      errorMessage: null,
      original: costStr
    };
  }

  // 5. Extract currency-prefixed or currency-suffixed numbers
  const currencyNumericMatches = [];
  const prefixRegex = /(?:₹|rs\.?|inr|us\$|\$|usd)\s*([0-9.,]+)/gi;
  let m;
  while ((m = prefixRegex.exec(raw)) !== null) {
    currencyNumericMatches.push(m[1]);
  }
  const suffixRegex = /([0-9.,]+)\s*(?:₹|rs\.?|inr|us\$|\$|usd)\b/gi;
  while ((m = suffixRegex.exec(raw)) !== null) {
    currencyNumericMatches.push(m[1]);
  }

  if (currencyNumericMatches.length > 0) {
    const parsedValues = [];
    for (const tok of currencyNumericMatches) {
      if (!isValidNumberToken(tok)) {
        return {
          valid: false,
          amount: null,
          detectedCurrency,
          errorType: 'malformed_number',
          errorMessage: `Malformed numeric value "${tok}" in "${raw}"`,
          original: costStr
        };
      }
      parsedValues.push(parseFloat(tok.replace(/,/g, '')));
    }
    return {
      valid: true,
      amount: Math.max(...parsedValues),
      detectedCurrency,
      errorType: null,
      errorMessage: null,
      original: costStr
    };
  }

  // If explicit currency was given (e.g., "₹", "USD", "INR TBD") but no numeric value followed
  if (detectedCurrency) {
    return {
      valid: false,
      amount: null,
      detectedCurrency,
      errorType: 'malformed_number',
      errorMessage: `Currency indicator "${detectedCurrency}" in "${raw}" is missing a valid numeric amount`,
      original: costStr
    };
  }

  // 6. If string starts with "free" and had no currency indicators or ranges, treat as 0
  if (/^free\b/i.test(str)) {
    return {
      valid: true,
      amount: 0,
      detectedCurrency: null,
      errorType: null,
      errorMessage: null,
      original: costStr
    };
  }

  // 7. Numeric strings without explicit currency symbols (e.g., "500", "1,200", "25.50")
  const standaloneTokens = raw.match(/[0-9.,]+/g);
  if (standaloneTokens && standaloneTokens.length > 0) {
    for (const tok of standaloneTokens) {
      if (!isValidNumberToken(tok)) {
        return {
          valid: false,
          amount: null,
          detectedCurrency: null,
          errorType: 'malformed_number',
          errorMessage: `Malformed numeric value "${tok}" in "${raw}"`,
          original: costStr
        };
      }
    }
    return {
      valid: true,
      amount: parseFloat(standaloneTokens[0].replace(/,/g, '')),
      detectedCurrency: null,
      errorType: null,
      errorMessage: null,
      original: costStr
    };
  }

  // 8. Non-numeric invalid cost description (e.g., "Expensive", "TBD", "Market price")
  return {
    valid: false,
    amount: null,
    detectedCurrency: null,
    errorType: 'non_numeric_cost',
    errorMessage: `Non-numeric or unparseable cost "${raw}"`,
    original: costStr
  };
}

/**
 * Parses numeric cost from strings like "₹500", "$25", "Free", "₹1,200 (Boat)", "₹500 - ₹1,200".
 * Returns numeric amount for valid inputs, or null for invalid / currency-mismatched inputs
 * so mismatched or invalid values are never silently treated as 0 or opposite-currency 1:1.
 * Does not perform cross-currency conversion.
 */
function parseCostString(costStr, currency = 'INR') {
  const result = parseAndValidateCost(costStr, currency);
  return result.valid ? result.amount : null;
}

/**
 * Format a number as currency string
 */
function formatCost(amount, currency = 'INR') {
  const sym = currency === 'USD' ? '$' : '₹';
  return `${sym}${Math.round(amount).toLocaleString(currency === 'USD' ? 'en-US' : 'en-IN')}`;
}

/**
 * Determines whether an activity represents an ordinary meal or ordinary local transport
 * already covered by the daily food/transport allowance (to prevent double-counting).
 */
function isOrdinaryFoodOrTransport(act) {
  const text = `${act?.title || ''} ${act?.description || ''}`.toLowerCase();
  const isPremiumException = /\b(cruise|yacht|safari|helicopter|cable car|ropeway|tasting|cooking class|food walk|ferry|boat)\b/i.test(text);
  if (isPremiumException) return false;
  const isOrdinaryMeal = /\b(breakfast|lunch|dinner|thali|dhaba|street food|cafe|restaurant|meal)\b/i.test(text) &&
    !/\b(temple|fort|palace|museum|park|beach|waterfall|trek|market|bazaar)\b/i.test(text);
  const isOrdinaryTransit = /\b(auto-?rickshaw|local bus|state bus|metro|cab transfer|taxi transfer|airport transfer|commute)\b/i.test(text) &&
    !/\b(temple|fort|palace|museum|park|beach|waterfall|trek|market|bazaar)\b/i.test(text);
  return isOrdinaryMeal || isOrdinaryTransit;
}

/**
 * Computes total activity cost and collects per-activity currency/format validation errors.
 */
function calculateActivitiesTotal(itinerary, currCode, count) {
  if (!Array.isArray(itinerary)) {
    return {
      total: 0,
      hasCurrencyMismatch: false,
      hasInvalidCosts: false,
      errors: []
    };
  }

  let total = 0;
  let hasCurrencyMismatch = false;
  let hasInvalidCosts = false;
  const errors = [];

  itinerary.forEach((dayPlan, dayIdx) => {
    const dayNumber = dayPlan?.day ?? dayIdx + 1;
    if (Array.isArray(dayPlan?.activities)) {
      dayPlan.activities.forEach((act, actIdx) => {
        const parsed = parseAndValidateCost(act?.estimatedCost, currCode);
        if (!parsed.valid) {
          const isCurrencyErr = ['currency_mismatch', 'mixed_currency', 'unsupported_currency'].includes(parsed.errorType);
          if (isCurrencyErr) {
            hasCurrencyMismatch = true;
          } else {
            hasInvalidCosts = true;
          }
          errors.push({
            day: dayNumber,
            activityIndex: actIdx,
            time: act?.time || null,
            title: act?.title || `Activity ${actIdx + 1}`,
            originalCost: act?.estimatedCost,
            errorType: parsed.errorType,
            message: parsed.errorMessage
          });
        } else if (!isOrdinaryFoodOrTransport(act)) {
          total += parsed.amount * (act?.isPerPerson ? count : 1);
        }
      });
    }
  });

  return {
    total: Math.round(total),
    hasCurrencyMismatch,
    hasInvalidCosts,
    errors
  };
}

const MIN_FLOOR_RATES = {
  INR: {
    stayPerRoomNight: 600,
    foodPerPersonDay: 350,
    transportPerGroupDay: 250,
    miscBufferRatio: 0.05
  },
  USD: {
    stayPerRoomNight: 20,
    foodPerPersonDay: 12,
    transportPerGroupDay: 8,
    miscBufferRatio: 0.05
  }
};

function getTierRatesForComponent(currCode, tierName) {
  if (tierName === 'floor') {
    return MIN_FLOOR_RATES[currCode];
  }
  return TIER_RATES[currCode][tierName] || TIER_RATES[currCode].moderate;
}

function getServiceLabel(component, tierName) {
  const labels = {
    stay: {
      luxury: '5-Star Resort / Heritage Palace',
      moderate: '3-Star Boutique / Haveli',
      budget: 'Hostel / Homestay',
      floor: 'Essential Budget Guesthouse / Hostel'
    },
    food: {
      luxury: 'Fine Dining & Curations',
      moderate: 'Regional Cafes & Bistros',
      budget: 'Local Dhabas & Street Food',
      floor: 'Essential Local Eateries'
    },
    transport: {
      luxury: 'Private AC Chauffeur',
      moderate: 'Private Cabs / Scooter Rental',
      budget: 'Metro / Shared Autos / Buses',
      floor: 'Public Transit / Shared Autos'
    }
  };
  return labels[component]?.[tierName] || labels[component]?.moderate || tierName;
}

/**
 * Pre-generation minimum feasible cost analysis.
 * Computes the deterministic floor cost for destination-agnostic baseline rates
 * (stay + food + transport + minimum misc buffer, assuming free activities).
 */
function analyzeBudgetFeasibility({
  preferredTier = 'moderate',
  maxBudget = null,
  travelerCount = 1,
  duration = 3,
  currency = 'INR'
}) {
  const currCode = currency === 'USD' ? 'USD' : 'INR';
  const normalizedTier = TIER_RATES[currCode][preferredTier] ? preferredTier : 'moderate';
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const days = Math.max(parseInt(duration, 10) || 1, 1);
  const nights = Math.max(days - 1, 1);
  const roomsNeeded = Math.ceil(count / 2);

  const floor = MIN_FLOOR_RATES[currCode];
  const minStay = Math.round(floor.stayPerRoomNight * roomsNeeded * nights);
  const minFood = Math.round(floor.foodPerPersonDay * count * days);
  const minTransport = Math.round(floor.transportPerGroupDay * days);
  const minSubtotal = minStay + minFood + minTransport;
  const minMisc = Math.round(minSubtotal * floor.miscBufferRatio);
  const minimumFeasibleCost = minSubtotal + minMisc;

  const parsedMaxBudget =
    maxBudget !== null && maxBudget !== '' && !Number.isNaN(Number(maxBudget)) && Number(maxBudget) > 0
      ? Number(maxBudget)
      : null;

  if (parsedMaxBudget === null) {
    return {
      feasible: true,
      hasMaxBudget: false,
      maxBudget: null,
      preferredTier: normalizedTier,
      currency: currCode,
      travelerCount: count,
      duration: days,
      nights,
      roomsNeeded,
      minimumFeasibleCost,
      shortfall: 0,
      minComponents: { stay: minStay, food: minFood, transport: minTransport, misc: minMisc }
    };
  }

  const roundedMax = Math.round(parsedMaxBudget);
  const feasible = roundedMax >= minimumFeasibleCost;
  const shortfall = feasible ? 0 : minimumFeasibleCost - roundedMax;

  return {
    feasible,
    hasMaxBudget: true,
    maxBudget: parsedMaxBudget,
    preferredTier: normalizedTier,
    currency: currCode,
    travelerCount: count,
    duration: days,
    nights,
    roomsNeeded,
    minimumFeasibleCost,
    shortfall,
    minComponents: { stay: minStay, food: minFood, transport: minTransport, misc: minMisc }
  };
}

/**
 * Adaptive mixed-tier expense allocation.
 * Preserves as much of the user's preferred tier as fits within maxBudget,
 * stepping down transport -> food -> stay only as needed, and computes the
 * remaining activity allowance so total <= maxBudget is guaranteed.
 */
function allocateAdaptiveBudget({
  preferredTier = 'moderate',
  maxBudget = null,
  travelerCount = 1,
  duration = 3,
  currency = 'INR'
}) {
  const feasibility = analyzeBudgetFeasibility({
    preferredTier,
    maxBudget,
    travelerCount,
    duration,
    currency
  });

  if (!feasibility.feasible) {
    const tLabel = feasibility.travelerCount === 1 ? 'traveler' : 'travelers';
    const dLabel = feasibility.duration === 1 ? 'day' : 'days';
    return {
      ...feasibility,
      allocation: null,
      compromises: [
        `Provided maximum budget (${formatCost(feasibility.maxBudget, feasibility.currency)}) is below the minimum feasible cost (${formatCost(feasibility.minimumFeasibleCost, feasibility.currency)}) for ${feasibility.travelerCount} ${tLabel} and ${feasibility.duration} ${dLabel}.`
      ]
    };
  }

  const {
    currency: currCode,
    preferredTier: normTier,
    travelerCount: count,
    duration: days,
    nights,
    roomsNeeded,
    hasMaxBudget,
    maxBudget: parsedMaxBudget,
    minimumFeasibleCost
  } = feasibility;

  if (!hasMaxBudget) {
    const rates = getTierRatesForComponent(currCode, normTier);
    const stay = Math.round(rates.stayPerRoomNight * roomsNeeded * nights);
    const food = Math.round(rates.foodPerPersonDay * count * days);
    const transport = Math.round(rates.transportPerGroupDay * days);
    return {
      ...feasibility,
      stayTier: normTier,
      foodTier: normTier,
      transportTier: normTier,
      effectiveRates: { ...rates },
      components: { stay, food, transport, miscRatio: rates.miscBufferRatio },
      remainingActivityAllowance: null,
      compromises: [],
      effectiveChoices: {
        stay: getServiceLabel('stay', normTier),
        food: getServiceLabel('food', normTier),
        transport: getServiceLabel('transport', normTier)
      }
    };
  }

  const TIER_ORDER = ['luxury', 'moderate', 'budget', 'floor'];
  const startIdx = TIER_ORDER.indexOf(normTier);

  const computeCandidate = (sIdx, fIdx, tIdx) => {
    const sRates = getTierRatesForComponent(currCode, TIER_ORDER[sIdx]);
    const fRates = getTierRatesForComponent(currCode, TIER_ORDER[fIdx]);
    const tRates = getTierRatesForComponent(currCode, TIER_ORDER[tIdx]);
    const stay = Math.round(sRates.stayPerRoomNight * roomsNeeded * nights);
    const food = Math.round(fRates.foodPerPersonDay * count * days);
    const transport = Math.round(tRates.transportPerGroupDay * days);
    const miscRatio = Math.min(sRates.miscBufferRatio, fRates.miscBufferRatio, tRates.miscBufferRatio);
    const subtotal = stay + food + transport;
    const misc = Math.round(subtotal * miscRatio);
    const baseTotal = subtotal + misc;
    if (baseTotal > parsedMaxBudget) return null;

    let actAllow = Math.max(0, Math.floor(parsedMaxBudget / (1 + miscRatio) - subtotal));
    while (
      actAllow > 0 &&
      subtotal + actAllow + Math.round((subtotal + actAllow) * miscRatio) > parsedMaxBudget
    ) {
      actAllow--;
    }

    // Deterministic scoring:
    // 1. Prefer staying close to preferredTier (lower step-down penalty).
    // 2. Preserve balanced transport (penalize dropping transport >1 tier below stay/food).
    // 3. Preserve meaningful sightseeing allowance (>= 10% of maxBudget or >= 1500 INR / 40 USD).
    const minMeaningfulAct = currCode === 'USD' ? Math.min(40 * days, parsedMaxBudget * 0.1) : Math.min(1000 * days, parsedMaxBudget * 0.1);
    const stepPenalty = (sIdx - startIdx) * 18 + (fIdx - startIdx) * 16 + (tIdx - startIdx) * 14;
    const transportImbalance = Math.max(0, tIdx - Math.min(sIdx, fIdx) - 1) * 12;
    const activityBonus = actAllow >= minMeaningfulAct ? 25 : (actAllow > 0 ? 5 : -20);
    const score = 100 - stepPenalty - transportImbalance + activityBonus;

    return {
      sIdx, fIdx, tIdx,
      stay, food, transport, miscRatio, subtotal, total: baseTotal,
      sRates, fRates, tRates,
      actAllow,
      score
    };
  };

  let best = null;
  for (let s = startIdx; s <= 3; s++) {
    for (let f = startIdx; f <= 3; f++) {
      for (let t = startIdx; t <= 3; t++) {
        const cand = computeCandidate(s, f, t);
        if (!cand) continue;
        if (
          !best ||
          cand.score > best.score ||
          (cand.score === best.score && cand.actAllow > best.actAllow) ||
          (cand.score === best.score && cand.actAllow === best.actAllow && cand.sIdx < best.sIdx)
        ) {
          best = cand;
        }
      }
    }
  }

  // Fallback to floor if somehow no candidate matched (guaranteed feasible by analyzeBudgetFeasibility)
  if (!best) {
    best = computeCandidate(3, 3, 3);
  }

  const stayTier = TIER_ORDER[best.sIdx];
  const foodTier = TIER_ORDER[best.fIdx];
  const transportTier = TIER_ORDER[best.tIdx];
  const remainingActivityAllowance = best.actAllow;
  const current = best;

  const compromises = [];
  if (stayTier !== normTier) {
    compromises.push(`Accommodation adjusted from ${normTier} to ${stayTier} (${getServiceLabel('stay', stayTier)}) to fit budget.`);
  }
  if (foodTier !== normTier) {
    compromises.push(`Dining adjusted from ${normTier} to ${foodTier} (${getServiceLabel('food', foodTier)}) to fit budget.`);
  }
  if (transportTier !== normTier) {
    compromises.push(`Local transport adjusted from ${normTier} to ${transportTier} (${getServiceLabel('transport', transportTier)}) to fit budget.`);
  }

  return {
    ...feasibility,
    stayTier,
    foodTier,
    transportTier,
    effectiveRates: {
      stayPerRoomNight: current.sRates.stayPerRoomNight,
      foodPerPersonDay: current.fRates.foodPerPersonDay,
      transportPerGroupDay: current.tRates.transportPerGroupDay,
      miscBufferRatio: current.miscRatio
    },
    components: {
      stay: current.stay,
      food: current.food,
      transport: current.transport,
      miscRatio: current.miscRatio
    },
    remainingActivityAllowance,
    compromises,
    effectiveChoices: {
      stay: getServiceLabel('stay', stayTier),
      food: getServiceLabel('food', foodTier),
      transport: getServiceLabel('transport', transportTier)
    }
  };
}

/**
 * Selective Enhanced Allocation:
 * Starting from the primary plan's effective service tiers, enumerates supported
 * upgrade combinations and selects the closest meaningful upgrade targeting
 * ~25-50% additional expenditure above primaryTotal (soft planning target).
 */
function allocateSelectiveEnhancedBudget({
  primaryAllocation = null,
  primaryTotal = null,
  travelerCount = 1,
  duration = 3,
  currency = 'INR'
}) {
  const currCode = currency === 'USD' ? 'USD' : 'INR';
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const days = Math.max(parseInt(duration, 10) || 1, 1);
  const nights = Math.max(days - 1, 1);
  const roomsNeeded = Math.ceil(count / 2);

  const UPGRADE_ORDER = ['floor', 'budget', 'moderate', 'luxury'];
  const pStay = primaryAllocation?.stayTier || 'moderate';
  const pFood = primaryAllocation?.foodTier || 'moderate';
  const pTrans = primaryAllocation?.transportTier || 'moderate';

  const sStart = Math.max(0, UPGRADE_ORDER.indexOf(pStay));
  const fStart = Math.max(0, UPGRADE_ORDER.indexOf(pFood));
  const tStart = Math.max(0, UPGRADE_ORDER.indexOf(pTrans));

  const basePrimary = Number.isFinite(primaryTotal) && primaryTotal > 0 ? primaryTotal : null;
  const idealTarget = basePrimary ? basePrimary * 1.375 : null;

  let best = null;
  for (let s = sStart; s < UPGRADE_ORDER.length; s++) {
    for (let f = fStart; f < UPGRADE_ORDER.length; f++) {
      for (let t = tStart; t < UPGRADE_ORDER.length; t++) {
        const isSameAsPrimary = s === sStart && f === fStart && t === tStart;
        if (isSameAsPrimary && !(sStart === 3 && fStart === 3 && tStart === 3)) continue;

        const sTier = UPGRADE_ORDER[s];
        const fTier = UPGRADE_ORDER[f];
        const tTier = UPGRADE_ORDER[t];
        const sRates = getTierRatesForComponent(currCode, sTier);
        const fRates = getTierRatesForComponent(currCode, fTier);
        const tRates = getTierRatesForComponent(currCode, tTier);

        const stay = Math.round(sRates.stayPerRoomNight * roomsNeeded * nights);
        const food = Math.round(fRates.foodPerPersonDay * count * days);
        const transport = Math.round(tRates.transportPerGroupDay * days);
        const miscRatio = Math.max(sRates.miscBufferRatio, fRates.miscBufferRatio, tRates.miscBufferRatio);
        const subtotal = stay + food + transport;
        const estimatedBaseTotal = subtotal + Math.round(subtotal * miscRatio);

        let score = 0;
        if (idealTarget) {
          const dist = Math.abs(estimatedBaseTotal - idealTarget) / idealTarget;
          score = 100 - dist * 100;
          if (estimatedBaseTotal >= basePrimary * 1.25 && estimatedBaseTotal <= basePrimary * 1.5) {
            score += 30;
          }
        } else {
          score = 100 - (s - sStart + f - fStart + t - tStart) * 10;
        }

        if (!best || score > best.score) {
          best = {
            sTier, fTier, tTier, sRates, fRates, tRates,
            stay, food, transport, miscRatio, estimatedBaseTotal, score
          };
        }
      }
    }
  }

  const chosen = best || {
    sTier: 'luxury', fTier: 'luxury', tTier: 'luxury',
    sRates: getTierRatesForComponent(currCode, 'luxury'),
    fRates: getTierRatesForComponent(currCode, 'luxury'),
    tRates: getTierRatesForComponent(currCode, 'luxury'),
    miscRatio: 0.10
  };

  const serviceImprovements = [];
  if (chosen.sTier !== pStay) serviceImprovements.push(`Accommodation upgraded from ${pStay} to ${chosen.sTier} (${getServiceLabel('stay', chosen.sTier)})`);
  if (chosen.fTier !== pFood) serviceImprovements.push(`Dining upgraded from ${pFood} to ${chosen.fTier} (${getServiceLabel('food', chosen.fTier)})`);
  if (chosen.tTier !== pTrans) serviceImprovements.push(`Transport upgraded from ${pTrans} to ${chosen.tTier} (${getServiceLabel('transport', chosen.tTier)})`);
  if (serviceImprovements.length === 0) serviceImprovements.push('Curated premium experiences and priority access');

  const baseEst = chosen.estimatedBaseTotal || 0;
  const targetVal = idealTarget ? Math.round(idealTarget) : Math.round(baseEst * 1.15);
  const enhancedActivityAllowance = Math.max(
    currCode === 'USD' ? 25 * days : 500 * days,
    targetVal > baseEst ? targetVal - baseEst : Math.round(baseEst * 0.12)
  );

  return {
    feasible: true,
    stayTier: chosen.sTier,
    foodTier: chosen.fTier,
    transportTier: chosen.tTier,
    indicativeTarget: targetVal,
    enhancedActivityAllowance,
    effectiveRates: {
      stayPerRoomNight: chosen.sRates.stayPerRoomNight,
      foodPerPersonDay: chosen.fRates.foodPerPersonDay,
      transportPerGroupDay: chosen.tRates.transportPerGroupDay,
      miscBufferRatio: chosen.miscRatio
    },
    effectiveChoices: {
      stay: getServiceLabel('stay', chosen.sTier),
      food: getServiceLabel('food', chosen.fTier),
      transport: getServiceLabel('transport', chosen.tTier)
    },
    serviceImprovements
  };
}

/**
 * Validates and independently calculates itinerary costs.
 * If a strict-budget plan exceeds the user's budget ceiling, optimizes activities and
 * scales stay/food/transport down to minimum feasible floor rates without fabricating
 * an unrealistic total below feasible floor costs.
 */
const { estimateIntercityTransport, estimateIntercityTransportAsync } = require('./intercityTransportService');

function getDestinationLocalTransportDescription(destination = '', transportTier = 'moderate') {
  const tier = ['floor', 'budget', 'moderate', 'luxury'].includes(transportTier) ? transportTier : 'moderate';
  if (tier === 'luxury') return 'Private AC chauffeur vehicle';

  const dest = String(destination || '').trim().toLowerCase();
  const hasMetro = /\b(hyderabad|delhi|new delhi|mumbai|bangalore|bengaluru|chennai|kolkata|pune|jaipur|kochi|ahmedabad|lucknow|nagpur|paris|london|tokyo|singapore|new york|dubai|bangkok)\b/i.test(dest);

  if (/\bgoa\b/i.test(dest)) {
    return tier === 'moderate'
      ? 'App cabs, scooter rentals and local buses'
      : 'Local buses, shared transport and economical rentals';
  }
  if (/\b(manali|shimla|ladakh|leh|munnar|ooty|coorg|darjeeling|srisailam|tirupati)\b/i.test(dest)) {
    return tier === 'moderate'
      ? 'Local taxis, private cabs and hill buses'
      : 'Local buses and shared taxis';
  }
  if (hasMetro) {
    if (/\b(paris|london|tokyo|singapore|new york)\b/i.test(dest)) {
      return tier === 'moderate'
        ? 'Metro, public transit and rideshare cabs'
        : 'Metro, buses and public transit';
    }
    return tier === 'moderate'
      ? 'App cabs, metro and auto-rickshaws'
      : 'Metro, buses and shared autos';
  }
  return tier === 'moderate'
    ? 'Local taxis, app cabs and rentals'
    : 'Local public transit, buses and shared cabs';
}

function validateAndOptimizeBudget({
  plan,
  tier = 'moderate',
  maxBudget = null,
  travelerCount = 1,
  duration = 3,
  currency = 'INR',
  optimize = true,
  allocation = null,
  preferredTier = null,
  journeyContext = null,
  destination = ''
}) {
  const safePlan = plan && typeof plan === 'object' ? plan : {};
  const currCode = currency === 'USD' ? 'USD' : 'INR';
  const currSym = currCode === 'USD' ? '$' : '₹';
  const normalizedTier = TIER_RATES[currCode][tier] ? tier : 'moderate';
  const rates =
    allocation && allocation.feasible && allocation.effectiveRates
      ? allocation.effectiveRates
      : TIER_RATES[currCode][normalizedTier];
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const days = Math.max(parseInt(duration, 10) || 1, 1);
  const nights = Math.max(days - 1, 1);
  const roomsNeeded = Math.ceil(count / 2); // 2 persons per room average

  // 1. Calculate & validate Activities Total from Day-by-Day schedule
  const activityAudit = calculateActivitiesTotal(safePlan.itinerary, currCode, count);
  let totalActivitiesCost = activityAudit.total;

  // 2. Base Component Calculations (unit rates & integer totals)
  let effectiveStayRate = rates.stayPerRoomNight;
  let effectiveFoodRate = rates.foodPerPersonDay;
  let effectiveTransportRate = rates.transportPerGroupDay;

  let accommodationTotal = Math.round(effectiveStayRate * roomsNeeded * nights);
  let foodTotal = Math.round(effectiveFoodRate * count * days);
  let transportTotal = Math.round(effectiveTransportRate * days);

  const stayLabel =
    allocation?.effectiveChoices?.stay ||
    (normalizedTier === 'luxury'
      ? '5-Star Resort / Heritage Palace'
      : normalizedTier === 'moderate'
      ? '3-Star Boutique / Haveli'
      : 'Hostel / Homestay');
  const foodLabel =
    allocation?.effectiveChoices?.food ||
    (normalizedTier === 'luxury'
      ? 'Fine Dining & Chef Tastings'
      : normalizedTier === 'moderate'
      ? 'Cafes & Specialty Bistros'
      : 'Local Dhabas & Street Food');
  const transportLabel =
    allocation?.effectiveChoices?.transport ||
    (normalizedTier === 'luxury'
      ? 'Private AC Chauffeur Vehicle'
      : normalizedTier === 'moderate'
      ? 'Ola/Uber App Cabs & Scooty'
      : 'Auto-rickshaw, Metro & State Bus');

  // Abort budget optimization & withhold total if any activity has invalid cost or currency mismatch
  if (activityAudit.errors.length > 0) {
    const validationStatus =
      activityAudit.hasCurrencyMismatch && activityAudit.hasInvalidCosts
        ? 'currency_and_cost_validation_failed'
        : activityAudit.hasCurrencyMismatch
        ? 'currency_mismatch'
        : 'invalid_activity_costs';

    const errorNotes = [
      `Budget validation failed (${activityAudit.errors.length} invalid or currency-mismatched activity cost(s)). Final total withheld:`,
      ...activityAudit.errors.map((err) => `• Day ${err.day} (${err.title}): ${err.message}`)
    ];

    return {
      currency: currCode,
      currencySymbol: currSym,
      min: null,
      max: null,
      perPerson: null,
      isBudgetValidated: false,
      isBudgetFeasible: false,
      validationStatus,
      budgetShortfall: null,
      hasCurrencyMismatch: activityAudit.hasCurrencyMismatch,
      hasInvalidCosts: activityAudit.hasInvalidCosts,
      costValidationErrors: activityAudit.errors,
      isOptimized: false,
      optimizationNotes: errorNotes,
      components: {
        stay: accommodationTotal,
        food: foodTotal,
        transport: transportTotal,
        activities: null,
        misc: null,
        subtotal: null,
        total: null
      },
      breakdown: {
        stay: `${formatCost(effectiveStayRate, currCode)}/room/night (${stayLabel} • Total: ${formatCost(accommodationTotal, currCode)})`,
        food: `${formatCost(effectiveFoodRate, currCode)}/day/person (${foodLabel} • Total: ${formatCost(foodTotal, currCode)})`,
        transport: `${formatCost(effectiveTransportRate, currCode)}/day for group (${transportLabel} • Total: ${formatCost(transportTotal, currCode)})`,
        activities: `Validation failed: ${activityAudit.errors.length} invalid/mismatched activity cost(s) — total withheld`,
        misc: 'Withheld pending valid activity cost resolution'
      }
    };
  }

  let subtotal = accommodationTotal + foodTotal + transportTotal + totalActivitiesCost;
  let miscBuffer = Math.round(subtotal * rates.miscBufferRatio);
  let calculatedTotal = subtotal + miscBuffer;

  const rawParsedBudget = maxBudget !== null && maxBudget !== undefined && maxBudget !== ''
    ? parseFloat(maxBudget)
    : null;
  const parsedMaxBudget = Number.isFinite(rawParsedBudget) && rawParsedBudget > 0
    ? rawParsedBudget
    : null;

  const includeIntercity = Boolean(journeyContext && journeyContext.includeIntercityInBudget);
  const reservedJourneyCost = includeIntercity && Number.isFinite(Number(journeyContext?.reservedJourneyCost))
    ? Math.max(Math.round(Number(journeyContext.reservedJourneyCost)), 0)
    : 0;
  const originalMaxBudget = includeIntercity && Number.isFinite(Number(journeyContext?.originalMaxBudget)) && Number(journeyContext.originalMaxBudget) > 0
    ? Number(journeyContext.originalMaxBudget)
    : parsedMaxBudget;

  let isOptimized = false;
  let isBudgetFeasible = true;
  let isBudgetValidated = true;
  let validationStatus = parsedMaxBudget ? 'within_budget' : 'no_ceiling_provided';
  let budgetShortfall = 0;
  const optimizationNotes = [];

  // 3. Strict Plan Budget Ceiling Enforcement (only when optimize === true)
  if (optimize && (normalizedTier === 'budget' || (allocation && allocation.feasible)) && parsedMaxBudget && calculatedTotal > parsedMaxBudget) {
    isOptimized = true;
    const initialEstimate = calculatedTotal;
    optimizationNotes.push(
      `Initial estimate (${formatCost(initialEstimate, currCode)}) exceeded budget ceiling (${formatCost(parsedMaxBudget, currCode)}). Applied cost optimizations:`
    );

    // Note: Do not overwrite known paid activity prices with 'Free' or arbitrary lower prices.
    // Keep actual activity costs intact and scale core stay/food/transport rates if feasible.
    const minRoomRate = currCode === 'USD' ? 20 : 600;
    const minFoodRate = currCode === 'USD' ? 12 : 350;
    const minTransportRate = currCode === 'USD' ? 8 : 250;

    const minStayTotal = minRoomRate * roomsNeeded * nights;
    const minFoodTotal = minFoodRate * count * days;
    const minTransportTotal = minTransportRate * days;
    const minCoreTotal = minStayTotal + minFoodTotal + minTransportTotal;

    const origStayTotal = rates.stayPerRoomNight * roomsNeeded * nights;
    const origFoodTotal = rates.foodPerPersonDay * count * days;
    const origTransportTotal = rates.transportPerGroupDay * days;
    const origCoreTotal = origStayTotal + origFoodTotal + origTransportTotal;

    // Maximum subtotal that keeps subtotal + Math.round(subtotal * ratio) <= parsedMaxBudget
    const maxAllowedSubtotal = Math.floor((parsedMaxBudget - 0.5) / (1 + rates.miscBufferRatio));
    const availableCoreBudget = maxAllowedSubtotal - totalActivitiesCost;

    // Step B: Scale stay, food, and transport consistently between minimum floor and base tier rates
    if (availableCoreBudget < minCoreTotal) {
      // Budget ceiling is below minimum feasible floor costs: do NOT fabricate an artificial sub-floor total
      effectiveStayRate = minRoomRate;
      effectiveFoodRate = minFoodRate;
      effectiveTransportRate = minTransportRate;

      accommodationTotal = minStayTotal;
      foodTotal = minFoodTotal;
      transportTotal = minTransportTotal;
      subtotal = accommodationTotal + foodTotal + transportTotal + totalActivitiesCost;
      miscBuffer = Math.round(subtotal * rates.miscBufferRatio);
      calculatedTotal = subtotal + miscBuffer;

      isBudgetFeasible = false;
      isBudgetValidated = false;
      validationStatus = 'exceeds_budget_infeasible';
      budgetShortfall = Math.max(calculatedTotal - Math.round(parsedMaxBudget), 0);

      optimizationNotes.push('• Applied minimum feasible rates for hostels/homestays, local eateries, and public transit');
      optimizationNotes.push(
        `• Infeasible budget: Minimum feasible trip cost (${formatCost(calculatedTotal, currCode)}) exceeds your budget ceiling (${formatCost(parsedMaxBudget, currCode)}) by ${formatCost(budgetShortfall, currCode)}. Consider reducing trip duration, reducing travelers, or increasing budget.`
      );
    } else if (availableCoreBudget >= origCoreTotal) {
      // Activity optimization alone brought total within ceiling; keep standard budget tier rates
      subtotal = accommodationTotal + foodTotal + transportTotal + totalActivitiesCost;
      miscBuffer = Math.round(subtotal * rates.miscBufferRatio);
      calculatedTotal = subtotal + miscBuffer;
      validationStatus = 'optimized_within_budget';
      optimizationNotes.push('• Kept standard budget hostel, local dining, and public transit allocations within ceiling');
    } else {
      // Interpolate linearly between minimum feasible rates and standard budget tier rates
      const span = origCoreTotal - minCoreTotal;
      const ratio = span > 0 ? Math.min(Math.max((availableCoreBudget - minCoreTotal) / span, 0), 1) : 0;

      effectiveStayRate = Math.floor(minRoomRate + ratio * (rates.stayPerRoomNight - minRoomRate));
      effectiveFoodRate = Math.floor(minFoodRate + ratio * (rates.foodPerPersonDay - minFoodRate));
      effectiveTransportRate = Math.floor(minTransportRate + ratio * (rates.transportPerGroupDay - minTransportRate));

      accommodationTotal = effectiveStayRate * roomsNeeded * nights;
      foodTotal = effectiveFoodRate * count * days;
      transportTotal = effectiveTransportRate * days;
      subtotal = accommodationTotal + foodTotal + transportTotal + totalActivitiesCost;
      miscBuffer = Math.round(subtotal * rates.miscBufferRatio);
      calculatedTotal = subtotal + miscBuffer;

      // Guard against rare rounding boundary when parsedMaxBudget equals minFeasibleTotal
      if (calculatedTotal <= parsedMaxBudget) {
        isBudgetFeasible = true;
        isBudgetValidated = true;
        validationStatus = 'optimized_within_budget';
      } else {
        isBudgetFeasible = false;
        isBudgetValidated = false;
        validationStatus = 'exceeds_budget_infeasible';
        budgetShortfall = calculatedTotal - Math.round(parsedMaxBudget);
      }

      optimizationNotes.push('• Shifted accommodation to verified budget hostels / homestays');
      optimizationNotes.push('• Selected authentic local eateries and dhabas');
      optimizationNotes.push('• Prioritized metro, shared auto-rickshaws, and free landmark access');
    }
  } else if (parsedMaxBudget && calculatedTotal > parsedMaxBudget) {
    // Non-budget tier exceeded ceiling: report explicitly without silently claiming compliance
    isBudgetFeasible = false;
    isBudgetValidated = false;
    validationStatus = 'exceeds_budget_ceiling';
    budgetShortfall = Math.max(calculatedTotal - Math.round(parsedMaxBudget), 0);
    optimizationNotes.push(
      `Estimated ${normalizedTier} plan total (${formatCost(calculatedTotal, currCode)}) exceeds target ceiling (${formatCost(parsedMaxBudget, currCode)}) by ${formatCost(budgetShortfall, currCode)}.`
    );
  }

  const destinationTotal = calculatedTotal;
  const destinationMin = Math.round(destinationTotal * 0.92);
  const completeEstimatedTotal = includeIntercity ? reservedJourneyCost + destinationTotal : null;
  const journeyMin = includeIntercity && Number.isFinite(Number(journeyContext?.journeyEstimatedMin))
    ? Math.max(Math.round(Number(journeyContext.journeyEstimatedMin)), 0)
    : reservedJourneyCost;
  const completeEstimatedMin = includeIntercity ? journeyMin + destinationMin : null;

  if (includeIntercity && originalMaxBudget) {
    if (completeEstimatedTotal <= originalMaxBudget) {
      isBudgetFeasible = true;
      isBudgetValidated = true;
      budgetShortfall = 0;
      validationStatus = isOptimized ? 'optimized_within_budget' : 'within_budget';
    } else {
      isBudgetFeasible = false;
      isBudgetValidated = false;
      budgetShortfall = Math.max(completeEstimatedTotal - Math.round(originalMaxBudget), 0);
      validationStatus = isOptimized || (allocation && !allocation.feasible)
        ? 'exceeds_budget_infeasible'
        : 'exceeds_budget_ceiling';
    }
  }

  const minTotal = includeIntercity ? completeEstimatedMin : destinationMin;
  const maxTotal = includeIntercity ? completeEstimatedTotal : destinationTotal;
  const perPerson = Math.round(maxTotal / count);

  const resolvedEffectiveChoices = allocation?.effectiveChoices || {
    stay: stayLabel,
    food: foodLabel,
    transport: transportLabel
  };
  const resolvedTransportTier = SERVICE_LABEL_TO_TIER[String(resolvedEffectiveChoices.transport || '').toLowerCase()] || normalizedTier;
  const localTransportDescription = getDestinationLocalTransportDescription(destination || safePlan.destination, resolvedTransportTier);

  return {
    currency: currCode,
    currencySymbol: currSym,
    budgetScope: includeIntercity ? 'complete_journey' : 'destination_only',
    originalMaxBudget: originalMaxBudget ?? null,
    reservedJourneyCost: includeIntercity ? reservedJourneyCost : 0,
    availableDestinationBudget: includeIntercity && originalMaxBudget
      ? Math.max(originalMaxBudget - reservedJourneyCost, 0)
      : null,
    destinationEstimatedMin: destinationMin,
    destinationEstimatedTotal: destinationTotal,
    completeEstimatedMin,
    completeEstimatedTotal,
    journeyEstimateRange: journeyContext?.journeyEstimateRange || null,
    min: minTotal,
    max: maxTotal,
    perPerson,
    isBudgetValidated,
    isBudgetFeasible,
    validationStatus,
    budgetShortfall,
    hasCurrencyMismatch: false,
    hasInvalidCosts: false,
    costValidationErrors: [],
    isOptimized,
    optimizationNotes,
    preferredTier: preferredTier || allocation?.preferredTier || normalizedTier,
    effectiveChoices: {
      ...resolvedEffectiveChoices,
      transportDisplay: localTransportDescription
    },
    localTransportDescription,
    compromises: Array.isArray(allocation?.compromises) ? allocation.compromises : [],
    minimumFeasibleCost: allocation?.minimumFeasibleCost ?? null,
    components: {
      stay: accommodationTotal,
      food: foodTotal,
      transport: transportTotal,
      activities: totalActivitiesCost,
      misc: miscBuffer,
      ...(includeIntercity ? { intercity: reservedJourneyCost } : {}),
      subtotal,
      destinationTotal,
      total: maxTotal
    },
    breakdown: {
      stay: `${formatCost(effectiveStayRate, currCode)}/room/night (${stayLabel} • Total: ${formatCost(accommodationTotal, currCode)})`,
      food: `${formatCost(effectiveFoodRate, currCode)}/day/person (${foodLabel} • Total: ${formatCost(foodTotal, currCode)})`,
      transport: `${formatCost(effectiveTransportRate, currCode)}/day for group (${localTransportDescription} • Total: ${formatCost(transportTotal, currCode)})`,
      activities: `Curated ${normalizedTier} highlights & entries (Total: ${formatCost(totalActivitiesCost, currCode)})`,
      misc: `${Math.round(rates.miscBufferRatio * 100)}% buffer (Total: ${formatCost(miscBuffer, currCode)})`
    }
  };
}

function calculateBudgetOnly(params) {
  return validateAndOptimizeBudget({ ...params, optimize: false });
}

/**
 * Resolves authoritative journey cost reservation & pre-generation feasibility
 * for Stage 5 complete journey budgeting.
 */
function resolveJourneyBudgetContext(params = {}) {
  const transportEstimate = estimateIntercityTransport({
    source: params.source,
    destination: params.destination,
    travelerCount: params.travelerCount,
    transportPreference: params.transportPreference,
    journeyType: params.journeyType,
    currency: params.currency === 'USD' ? 'USD' : 'INR',
    destinationCoordinates: params.destinationCoordinates,
    selfArrangedJourneyCost: params.selfArrangedJourneyCost,
    confirmPrepaidZeroJourney: params.confirmPrepaidZeroJourney
  });
  return buildJourneyResolutionFromEstimate({ ...params, transportEstimate });
}

async function resolveJourneyBudgetContextAsync(params = {}) {
  const transportEstimate = await estimateIntercityTransportAsync({
    source: params.source,
    destination: params.destination,
    travelerCount: params.travelerCount,
    transportPreference: params.transportPreference,
    journeyType: params.journeyType,
    currency: params.currency === 'USD' ? 'USD' : 'INR',
    destinationCoordinates: params.destinationCoordinates,
    selfArrangedJourneyCost: params.selfArrangedJourneyCost,
    confirmPrepaidZeroJourney: params.confirmPrepaidZeroJourney,
    geocodeOptions: params.geocodeOptions || {}
  });
  return buildJourneyResolutionFromEstimate({ ...params, transportEstimate });
}

function buildJourneyResolutionFromEstimate({
  transportEstimate,
  source = null,
  destination = '',
  travelerCount = 1,
  duration = 3,
  preferredTier = 'moderate',
  currency = 'INR',
  maxBudget = null,
  transportPreference = 'recommend',
  journeyType = 'round_trip',
  includeIntercityInBudget = false
} = {}) {
  const currCode = currency === 'USD' ? 'USD' : 'INR';
  const rawMax = maxBudget !== null && maxBudget !== undefined && maxBudget !== '' ? parseFloat(maxBudget) : null;
  const originalMaxBudget = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : null;

  if (!includeIntercityInBudget) {
    return {
      includeIntercityInBudget: false,
      budgetScope: 'destination_only',
      feasible: true,
      journeyValidationFailed: false,
      originalMaxBudget,
      availableDestinationBudget: originalMaxBudget,
      reservedJourneyCost: 0,
      selectedTransportMode: transportPreference,
      transportEstimate,
      journeyContext: null
    };
  }

  const destFeasibility = analyzeBudgetFeasibility({
    preferredTier,
    maxBudget: originalMaxBudget,
    travelerCount,
    duration,
    currency: currCode
  });
  const minDestCost = destFeasibility.minimumFeasibleCost;

  // Handle self-arranged explicit manual or prepaid-zero cost
  if (transportPreference === 'self_arranged') {
    if (transportEstimate.status !== 'self_arranged_manual' && transportEstimate.status !== 'self_arranged_prepaid_zero') {
      return {
        includeIntercityInBudget: true,
        budgetScope: 'complete_journey',
        feasible: false,
        journeyValidationFailed: true,
        reason: transportEstimate.limitations?.[0] || 'Self-arranged transportation requires a valid non-negative journey cost or explicit prepaid-zero confirmation when complete budgeting is enabled.',
        minimumFeasibleCost: null,
        shortfall: null,
        originalMaxBudget,
        reservedJourneyCost: null,
        availableDestinationBudget: null,
        selectedTransportMode: 'self_arranged',
        transportEstimate,
        journeyContext: {
          includeIntercityInBudget: true,
          originalMaxBudget,
          reservedJourneyCost: reserved,
          journeyEstimatedMin: transportEstimate.estimatedMin,
          journeyEstimatedMax: transportEstimate.estimatedMax,
          journeyReferenceEstimate: transportEstimate.referenceEstimate,
          journeyEstimateRange: {
            min: transportEstimate.estimatedMin,
            max: transportEstimate.estimatedMax,
            reference: transportEstimate.referenceEstimate,
            basis: transportEstimate.estimationBasis
          },
          transportPreference: 'self_arranged',
          journeyType,
          source
        },
        adjustmentSuggestions: [
          'Enter your self-arranged journey cost in the selected currency.',
          'Check "Prepaid / externally covered (0 additional cost)" if already paid.',
          'Or uncheck "Include intercity expenses in total budget" for destination-only budgeting.'
        ]
      };
    }
    const reserved = transportEstimate.estimatedMax;
    const availDest = originalMaxBudget !== null ? originalMaxBudget - reserved : null;
    const remainingFeas = analyzeBudgetFeasibility({
      preferredTier,
      maxBudget: availDest !== null ? Math.max(availDest, 0) : null,
      travelerCount,
      duration,
      currency: currCode
    });
    const minComplete = reserved + minDestCost;
    if (originalMaxBudget !== null && (availDest <= 0 || !remainingFeas.feasible)) {
      const shortfall = Math.max(minComplete - Math.round(originalMaxBudget), 0);
      return {
        includeIntercityInBudget: true,
        budgetScope: 'complete_journey',
        feasible: false,
        journeyValidationFailed: false,
        errorType: 'budget_infeasible',
        reason: `Complete budget (${formatCost(originalMaxBudget, currCode)}) is below minimum feasible total (${formatCost(minComplete, currCode)} = ${formatCost(reserved, currCode)} journey + ${formatCost(minDestCost, currCode)} destination).`,
        minimumFeasibleCost: minComplete,
        minimumDestinationFeasibleCost: minDestCost,
        reservedJourneyCost: reserved,
        shortfall,
        originalMaxBudget,
        availableDestinationBudget: Math.max(availDest, 0),
        selectedTransportMode: 'self_arranged',
        transportEstimate,
        journeyContext: {
          includeIntercityInBudget: true,
          originalMaxBudget,
          reservedJourneyCost: reserved,
          journeyEstimatedMin: transportEstimate.estimatedMin,
          journeyEstimatedMax: transportEstimate.estimatedMax,
          journeyReferenceEstimate: transportEstimate.referenceEstimate,
          journeyEstimateRange: {
            min: transportEstimate.estimatedMin,
            max: transportEstimate.estimatedMax,
            reference: transportEstimate.referenceEstimate,
            basis: transportEstimate.estimationBasis
          },
          transportPreference: 'self_arranged',
          journeyType,
          source
        },
        adjustmentSuggestions: [
          `Increase maximum budget to at least ${formatCost(minComplete, currCode)}.`,
          'Reduce trip duration or traveler count.',
          'Exclude already arranged journey expenses from the total budget.'
        ]
      };
    }
    return {
      includeIntercityInBudget: true,
      budgetScope: 'complete_journey',
      feasible: true,
      journeyValidationFailed: false,
      originalMaxBudget,
      availableDestinationBudget: availDest,
      reservedJourneyCost: reserved,
      selectedTransportMode: 'self_arranged',
      transportEstimate,
      journeyContext: {
        includeIntercityInBudget: true,
        originalMaxBudget,
        reservedJourneyCost: reserved,
        journeyEstimatedMin: transportEstimate.estimatedMin,
        journeyEstimatedMax: transportEstimate.estimatedMax,
        journeyReferenceEstimate: transportEstimate.referenceEstimate,
        journeyEstimateRange: {
          min: transportEstimate.estimatedMin,
          max: transportEstimate.estimatedMax,
          reference: transportEstimate.referenceEstimate,
          basis: transportEstimate.estimationBasis
        },
        transportPreference: 'self_arranged',
        journeyType,
        source
      }
    };
  }

  // Non-self-arranged: must have a valid estimated route
  if (!['estimated'].includes(transportEstimate.status)) {
    const inferredErrorType =
      transportEstimate.errorType ||
      (transportEstimate.status === 'unsupported_route' || transportEstimate.status === 'connecting_required'
        ? 'unsupported_transport_mode'
        : 'transport_estimate_unavailable');
    return {
      includeIntercityInBudget: true,
      budgetScope: 'complete_journey',
      feasible: false,
      journeyValidationFailed: true,
      errorType: inferredErrorType,
      candidates: transportEstimate.candidates || null,
      reason: (transportEstimate.warnings?.[0] || transportEstimate.limitations?.[0] || 'Intercity journey estimate is unavailable for the selected route and mode.'),
      minimumFeasibleCost: null,
      shortfall: null,
      originalMaxBudget,
      reservedJourneyCost: null,
      availableDestinationBudget: null,
      selectedTransportMode: transportPreference,
      transportEstimate,
      adjustmentSuggestions: [
        transportEstimate.status === 'missing_source'
          ? 'Enter an origin (Traveling From) city.'
          : inferredErrorType === 'ambiguous_location'
          ? 'Include the state or country name (e.g., "Springfield, Illinois, USA") to disambiguate.'
          : (inferredErrorType === 'unresolved_source' || inferredErrorType === 'unresolved_destination')
          ? 'Verify the city spelling or add the state/country name, or uncheck intercity budgeting for destination-only planning.'
          : (transportEstimate.recommendedMode ? `Switch to a supported mode such as ${transportEstimate.recommendedMode}.` : 'Choose a supported origin/destination and transport mode.'),
        'Or uncheck "Include intercity expenses in total budget" to plan destination expenses only.'
      ]
    };
  }

  // Recommend mode: evaluate supported options against destination feasibility
  let chosenOption = transportEstimate.options.find((o) =>
    o.mode === (transportPreference === 'recommend' ? transportEstimate.recommendedMode : transportPreference)
  );
  let effectiveMode = chosenOption?.mode || transportEstimate.recommendedMode;
  let updatedEstimate = transportEstimate;

  if (transportPreference === 'recommend' && originalMaxBudget !== null) {
    const supported = transportEstimate.options.filter((o) => o.available);
    const defaultFits = chosenOption && (chosenOption.estimatedMax + minDestCost <= originalMaxBudget);
    if (!defaultFits) {
      // Deterministic affordability priority: train -> bus -> car -> flight, picking highest comfort/lowest cost that fits
      const fitting = supported
        .filter((o) => o.estimatedMax + minDestCost <= originalMaxBudget)
        .sort((a, b) => b.estimatedMax - a.estimatedMax); // highest-tier option that still fits within complete ceiling
      if (fitting.length > 0) {
        chosenOption = fitting[0];
        effectiveMode = chosenOption.mode;
        updatedEstimate = {
          ...transportEstimate,
          recommendedMode: effectiveMode,
          recommendationReason: `Selected ${effectiveMode} (${formatCost(chosenOption.estimatedMax, currCode)} reserved) so complete journey + minimum destination expenses fit within ${formatCost(originalMaxBudget, currCode)}.`,
          estimatedMin: chosenOption.estimatedMin,
          estimatedMax: chosenOption.estimatedMax,
          referenceEstimate: chosenOption.referenceEstimate,
          perPersonEstimate: chosenOption.perPersonEstimate
        };
      } else if (supported.length > 0) {
        chosenOption = [...supported].sort((a, b) => a.estimatedMax - b.estimatedMax)[0];
        effectiveMode = chosenOption.mode;
      }
    }
  }

  const reserved = chosenOption.estimatedMax;
  const availDest = originalMaxBudget !== null ? originalMaxBudget - reserved : null;
  const remainingFeas = analyzeBudgetFeasibility({
    preferredTier,
    maxBudget: availDest !== null ? Math.max(availDest, 0) : null,
    travelerCount,
    duration,
    currency: currCode
  });
  const minComplete = reserved + minDestCost;

  if (originalMaxBudget !== null && (availDest <= 0 || !remainingFeas.feasible)) {
    const shortfall = Math.max(minComplete - Math.round(originalMaxBudget), 0);
    const cheaperModes = updatedEstimate.options
      .filter((o) => o.available && o.estimatedMax < reserved)
      .map((o) => `${o.mode} (${formatCost(o.estimatedMax, currCode)})`);
    return {
      includeIntercityInBudget: true,
      budgetScope: 'complete_journey',
      feasible: false,
      journeyValidationFailed: false,
      errorType: 'budget_infeasible',
      reason: `Complete budget (${formatCost(originalMaxBudget, currCode)}) cannot cover reserved ${effectiveMode} journey (${formatCost(reserved, currCode)}) plus minimum destination expenses (${formatCost(minDestCost, currCode)}). Minimum complete budget required: ${formatCost(minComplete, currCode)}.`,
      minimumFeasibleCost: minComplete,
      minimumDestinationFeasibleCost: minDestCost,
      reservedJourneyCost: reserved,
      shortfall,
      originalMaxBudget,
      availableDestinationBudget: Math.max(availDest, 0),
      selectedTransportMode: effectiveMode,
      transportEstimate: updatedEstimate,
      journeyContext: {
        includeIntercityInBudget: true,
        originalMaxBudget,
        reservedJourneyCost: reserved,
        journeyEstimatedMin: chosenOption.estimatedMin,
        journeyEstimatedMax: chosenOption.estimatedMax,
        journeyReferenceEstimate: chosenOption.referenceEstimate,
        journeyEstimateRange: {
          min: chosenOption.estimatedMin,
          max: chosenOption.estimatedMax,
          reference: chosenOption.referenceEstimate,
          basis: updatedEstimate.estimationBasis
        },
        transportPreference: effectiveMode,
        journeyType,
        source
      },
      adjustmentSuggestions: [
        ...(cheaperModes.length > 0 ? [`Choose a cheaper supported transportation mode: ${cheaperModes.join(', ')}.`] : []),
        `Increase maximum budget to at least ${formatCost(minComplete, currCode)}.`,
        'Reduce trip duration or traveler count.',
        'Exclude intercity journey expenses from the budget ceiling.'
      ]
    };
  }

  return {
    includeIntercityInBudget: true,
    budgetScope: 'complete_journey',
    feasible: true,
    journeyValidationFailed: false,
    originalMaxBudget,
    availableDestinationBudget: availDest,
    reservedJourneyCost: reserved,
    selectedTransportMode: effectiveMode,
    transportEstimate: updatedEstimate,
    journeyContext: {
      includeIntercityInBudget: true,
      originalMaxBudget,
      reservedJourneyCost: reserved,
      journeyEstimatedMin: chosenOption.estimatedMin,
      journeyEstimatedMax: chosenOption.estimatedMax,
      journeyReferenceEstimate: chosenOption.referenceEstimate,
      journeyEstimateRange: {
        min: chosenOption.estimatedMin,
        max: chosenOption.estimatedMax,
        reference: chosenOption.referenceEstimate,
        basis: updatedEstimate.estimationBasis
      },
      transportPreference: effectiveMode,
      journeyType,
      source
    }
  };
}

const SERVICE_LABEL_TO_TIER = {
  'essential budget guesthouse / hostel': 'floor',
  'hostel / homestay': 'budget',
  '3-star boutique / haveli': 'moderate',
  '5-star resort / heritage palace': 'luxury',
  'essential local eateries': 'floor',
  'local dhabas & street food': 'budget',
  'regional cafes & bistros': 'moderate',
  'cafes & specialty bistros': 'moderate',
  'fine dining & curations': 'luxury',
  'fine dining & chef tastings': 'luxury',
  'public transit / shared autos': 'floor',
  'metro / shared autos / buses': 'budget',
  'auto-rickshaw, metro & state bus': 'budget',
  'private cabs / scooter rental': 'moderate',
  'ola/uber app cabs & scooty': 'moderate',
  'private ac chauffeur': 'luxury',
  'private ac chauffeur vehicle': 'luxury'
};

function buildAllocationFromEffectiveChoices(effectiveChoices, currency = 'INR', existingComponents = null, travelerCount = 1, duration = 3) {
  if (!effectiveChoices || typeof effectiveChoices !== 'object') return null;
  const currCode = currency === 'USD' ? 'USD' : 'INR';
  const stayTier = SERVICE_LABEL_TO_TIER[String(effectiveChoices.stay || '').toLowerCase()] || null;
  const foodTier = SERVICE_LABEL_TO_TIER[String(effectiveChoices.food || '').toLowerCase()] || null;
  const transportTier = SERVICE_LABEL_TO_TIER[String(effectiveChoices.transport || '').toLowerCase()] || null;
  if (!stayTier || !foodTier || !transportTier) return null;

  const sRates = getTierRatesForComponent(currCode, stayTier);
  const fRates = getTierRatesForComponent(currCode, foodTier);
  const tRates = getTierRatesForComponent(currCode, transportTier);
  const miscBufferRatio = Math.max(sRates.miscBufferRatio, fRates.miscBufferRatio, tRates.miscBufferRatio);

  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const days = Math.max(parseInt(duration, 10) || 1, 1);
  const nights = Math.max(days - 1, 1);
  const roomsNeeded = Math.ceil(count / 2);

  const floor = MIN_FLOOR_RATES[currCode];
  const minStayForClaimedTier = stayTier === 'floor' || stayTier === 'budget'
    ? Math.round(floor.stayPerRoomNight * roomsNeeded * nights)
    : Math.round(sRates.stayPerRoomNight * roomsNeeded * nights);
  const minFoodForClaimedTier = foodTier === 'floor' || foodTier === 'budget'
    ? Math.round(floor.foodPerPersonDay * count * days)
    : Math.round(fRates.foodPerPersonDay * count * days);
  const minTransportForClaimedTier = transportTier === 'floor' || transportTier === 'budget'
    ? Math.round(floor.transportPerGroupDay * days)
    : Math.round(tRates.transportPerGroupDay * days);

  const hasExactComp = existingComponents &&
    Number.isFinite(Number(existingComponents.stay)) &&
    Number.isFinite(Number(existingComponents.food)) &&
    Number.isFinite(Number(existingComponents.transport)) &&
    Number(existingComponents.stay) >= minStayForClaimedTier &&
    Number(existingComponents.food) >= minFoodForClaimedTier &&
    Number(existingComponents.transport) >= minTransportForClaimedTier;

  const hasExactMisc = hasExactComp &&
    Number.isFinite(Number(existingComponents.subtotal)) &&
    Number(existingComponents.subtotal) > 0 &&
    Number.isFinite(Number(existingComponents.misc)) &&
    Number(existingComponents.misc) >= Math.round(Number(existingComponents.subtotal) * 0.05) - 1;
  const exactMiscRatio = hasExactMisc
    ? Number(existingComponents.misc) / Number(existingComponents.subtotal)
    : miscBufferRatio;

  return {
    feasible: true,
    stayTier,
    foodTier,
    transportTier,
    effectiveRates: {
      stayPerRoomNight: hasExactComp ? Number(existingComponents.stay) / (roomsNeeded * nights) : sRates.stayPerRoomNight,
      foodPerPersonDay: hasExactComp ? Number(existingComponents.food) / (count * days) : fRates.foodPerPersonDay,
      transportPerGroupDay: hasExactComp ? Number(existingComponents.transport) / days : tRates.transportPerGroupDay,
      miscBufferRatio: exactMiscRatio
    },
    effectiveChoices: {
      stay: effectiveChoices.stay,
      food: effectiveChoices.food,
      transport: effectiveChoices.transport
    },
    compromises: []
  };
}

module.exports = {
  validateAndOptimizeBudget,
  calculateBudgetOnly,
  analyzeBudgetFeasibility,
  allocateAdaptiveBudget,
  allocateSelectiveEnhancedBudget,
  buildAllocationFromEffectiveChoices,
  getDestinationLocalTransportDescription,
  resolveJourneyBudgetContext,
  resolveJourneyBudgetContextAsync,
  parseCostString,
  parseAndValidateCost,
  formatCost,
  TIER_RATES,
  MIN_FLOOR_RATES
};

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
function validateAndOptimizeBudget({
  plan,
  tier = 'moderate',
  maxBudget = null,
  travelerCount = 1,
  duration = 3,
  currency = 'INR',
  optimize = true,
  allocation = null,
  preferredTier = null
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

  const minTotal = Math.round(calculatedTotal * 0.92);
  const maxTotal = calculatedTotal;
  const perPerson = Math.round(maxTotal / count);

  return {
    currency: currCode,
    currencySymbol: currSym,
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
    effectiveChoices: allocation?.effectiveChoices || {
      stay: stayLabel,
      food: foodLabel,
      transport: transportLabel
    },
    compromises: Array.isArray(allocation?.compromises) ? allocation.compromises : [],
    minimumFeasibleCost: allocation?.minimumFeasibleCost ?? null,
    components: {
      stay: accommodationTotal,
      food: foodTotal,
      transport: transportTotal,
      activities: totalActivitiesCost,
      misc: miscBuffer,
      subtotal,
      total: calculatedTotal
    },
    breakdown: {
      stay: `${formatCost(effectiveStayRate, currCode)}/room/night (${stayLabel} • Total: ${formatCost(accommodationTotal, currCode)})`,
      food: `${formatCost(effectiveFoodRate, currCode)}/day/person (${foodLabel} • Total: ${formatCost(foodTotal, currCode)})`,
      transport: `${formatCost(effectiveTransportRate, currCode)}/day for group (${transportLabel} • Total: ${formatCost(transportTotal, currCode)})`,
      activities: `Curated ${normalizedTier} highlights & entries (Total: ${formatCost(totalActivitiesCost, currCode)})`,
      misc: `${Math.round(rates.miscBufferRatio * 100)}% buffer (Total: ${formatCost(miscBuffer, currCode)})`
    }
  };
}

function calculateBudgetOnly(params) {
  return validateAndOptimizeBudget({ ...params, optimize: false });
}

module.exports = {
  validateAndOptimizeBudget,
  calculateBudgetOnly,
  analyzeBudgetFeasibility,
  allocateAdaptiveBudget,
  allocateSelectiveEnhancedBudget,
  parseCostString,
  parseAndValidateCost,
  formatCost,
  TIER_RATES,
  MIN_FLOOR_RATES
};

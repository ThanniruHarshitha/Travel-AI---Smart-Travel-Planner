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
        } else {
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
  currency = 'INR'
}) {
  const safePlan = plan && typeof plan === 'object' ? plan : {};
  const currCode = currency === 'USD' ? 'USD' : 'INR';
  const currSym = currCode === 'USD' ? '$' : '₹';
  const normalizedTier = TIER_RATES[currCode][tier] ? tier : 'moderate';
  const rates = TIER_RATES[currCode][normalizedTier];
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

  const stayLabel = normalizedTier === 'luxury'
    ? '5-Star Resort / Heritage Palace'
    : normalizedTier === 'moderate'
    ? '3-Star Boutique / Haveli'
    : 'Hostel / Homestay';
  const foodLabel = normalizedTier === 'luxury'
    ? 'Fine Dining & Chef Tastings'
    : normalizedTier === 'moderate'
    ? 'Cafes & Specialty Bistros'
    : 'Local Dhabas & Street Food';
  const transportLabel = normalizedTier === 'luxury'
    ? 'Private AC Chauffeur Vehicle'
    : normalizedTier === 'moderate'
    ? 'Ola/Uber App Cabs & Scooty'
    : 'Auto-rickshaw, Metro & State Bus';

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

  // 3. Strict Plan Budget Ceiling Enforcement
  if (normalizedTier === 'budget' && parsedMaxBudget && calculatedTotal > parsedMaxBudget) {
    isOptimized = true;
    const initialEstimate = calculatedTotal;
    optimizationNotes.push(
      `Initial estimate (${formatCost(initialEstimate, currCode)}) exceeded budget ceiling (${formatCost(parsedMaxBudget, currCode)}). Applied cost optimizations:`
    );

    const highActivityThreshold = currCode === 'USD' ? 25 : 800;
    const cappedActivityCost = currCode === 'USD' ? '$5' : '₹150';
    let modifiedActivityCount = 0;

    // Step A (Pass 1): Cap high-cost activities to low-cost alternatives
    if (Array.isArray(safePlan.itinerary)) {
      safePlan.itinerary.forEach((dayPlan) => {
        if (Array.isArray(dayPlan?.activities)) {
          dayPlan.activities.forEach((act) => {
            const currentCost = parseCostString(act?.estimatedCost, currCode);
            if (currentCost !== null && currentCost > highActivityThreshold) {
              act.estimatedCost = cappedActivityCost;
              const budgetTip = 'Budget tip: Avail student/group pass or self-guided morning entry.';
              if (!act.tips || !act.tips.includes('Budget tip:')) {
                act.tips = (act.tips ? `${act.tips} • ` : '') + budgetTip;
              }
              modifiedActivityCount += 1;
            }
          });
        }
      });
    }

    // Recalculate activity total from updated itinerary
    totalActivitiesCost = calculateActivitiesTotal(safePlan.itinerary, currCode, count).total;

    // Minimum feasible floor rates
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
    let availableCoreBudget = maxAllowedSubtotal - totalActivitiesCost;

    // Step A (Pass 2): If paid activities prevent core minimums from fitting, switch remaining paid activities to Free
    if (availableCoreBudget < minCoreTotal && totalActivitiesCost > 0 && Array.isArray(safePlan.itinerary)) {
      safePlan.itinerary.forEach((dayPlan) => {
        if (Array.isArray(dayPlan?.activities)) {
          dayPlan.activities.forEach((act) => {
            const currentCost = parseCostString(act?.estimatedCost, currCode);
            if (currentCost !== null && currentCost > 0) {
              act.estimatedCost = 'Free';
              const freeTip = 'Budget tip: Switched to free public access / self-guided walk.';
              if (!act.tips || !act.tips.includes('Budget tip:')) {
                act.tips = (act.tips ? `${act.tips} • ` : '') + freeTip;
              }
              modifiedActivityCount += 1;
            }
          });
        }
      });
      totalActivitiesCost = calculateActivitiesTotal(safePlan.itinerary, currCode, count).total;
      availableCoreBudget = maxAllowedSubtotal - totalActivitiesCost;
    }

    if (modifiedActivityCount > 0) {
      optimizationNotes.push('• Replaced high-cost paid activities with low-cost or free landmark access');
    }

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

module.exports = {
  validateAndOptimizeBudget,
  parseCostString,
  parseAndValidateCost,
  formatCost,
  TIER_RATES
};

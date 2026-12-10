/**
 * Currency formatting and budget validation status helpers for TravelAI frontend.
 * Does not perform currency conversion or duplicate backend budget calculations.
 */

export function isValidFiniteNumber(val) {
  return typeof val === 'number' && Number.isFinite(val);
}

export function getCurrencyCode(estimatedCost, fallbackCurrency = 'INR') {
  const code = estimatedCost?.currency || fallbackCurrency || 'INR';
  return code === 'USD' ? 'USD' : 'INR';
}

export function formatCurrency(amount, currency = 'INR', fallback = 'Unavailable') {
  if (!isValidFiniteNumber(amount)) {
    return fallback;
  }
  const curr = currency === 'USD' ? 'USD' : 'INR';
  const locale = curr === 'USD' ? 'en-US' : 'en-IN';
  const hasDecimals = Math.abs(amount % 1) > 0.001;

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: curr,
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2
  }).format(amount);
}

export function formatCostRange(min, max, currency = 'INR', fallback = 'Unavailable') {
  if (!isValidFiniteNumber(min) || !isValidFiniteNumber(max)) {
    return fallback;
  }
  return `${formatCurrency(min, currency, fallback)} – ${formatCurrency(max, currency, fallback)}`;
}

/**
 * Formats an individual activity's estimatedCost string consistently with the itinerary currency.
 * Converts bare numeric strings (e.g. "50") to "₹50" or "$50", while preserving "Free" and ranges.
 */
export function formatActivityCost(costStr, currency = 'INR') {
  if (costStr === null || costStr === undefined || costStr === '') return 'Free';
  if (typeof costStr === 'number') {
    return Number.isFinite(costStr) ? formatCurrency(costStr, currency, 'Unavailable') : 'Unavailable';
  }
  const raw = String(costStr).trim();
  if (!raw) return 'Free';
  if (/^(?:free|complimentary|nil|none|n\/a)$/i.test(raw)) return 'Free';
  if (/^\d+(?:,\d+)*(?:\.\d+)?$/.test(raw)) {
    const num = parseFloat(raw.replace(/,/g, ''));
    return Number.isFinite(num) ? formatCurrency(num, currency, raw) : raw;
  }
  return raw;
}

/**
 * Resolves human-readable status banner metadata from backend validation fields.
 */
export function getBudgetStatusInfo({
  estimatedCost,
  maxBudget = null,
  planType = null,
  isBudgetStale = false
}) {
  if (isBudgetStale) {
    return {
      tone: 'warning',
      badgeLabel: 'Recalculation Needed',
      title: 'Budget requires recalculation',
      message: 'Activities were manually modified. Re-run AI refinement or save the trip to recalculate the exact backend total.'
    };
  }

  const curr = getCurrencyCode(estimatedCost);
  const status = estimatedCost?.validationStatus || null;
  const maxTotal = estimatedCost?.max;
  const validMaxBudget = isValidFiniteNumber(maxBudget) && maxBudget > 0 ? maxBudget : null;

  switch (status) {
    case 'within_budget': {
      const remaining = validMaxBudget !== null && isValidFiniteNumber(maxTotal)
        ? Math.max(validMaxBudget - maxTotal, 0)
        : null;
      return {
        tone: 'success',
        badgeLabel: 'Within Budget',
        title: 'Within your maximum budget',
        message: remaining !== null
          ? `Estimated total fits within your ${formatCurrency(validMaxBudget, curr)} ceiling with ${formatCurrency(remaining, curr)} remaining.`
          : 'Estimated total fits within your specified budget ceiling.'
      };
    }

    case 'optimized_within_budget':
      return {
        tone: 'success',
        badgeLabel: 'Optimized to Fit',
        title: 'Optimized to fit your maximum budget',
        message: 'Estimated expenses were adjusted to fit your budget ceiling. Figures are planning estimates, not live booking or admission prices.'
      };

    case 'exceeds_budget_infeasible':
      return {
        tone: 'error',
        badgeLabel: 'Infeasible Budget',
        title: 'Cannot fit within specified budget',
        message: `Minimum feasible estimate (${formatCurrency(maxTotal, curr)}) exceeds your ${formatCurrency(validMaxBudget, curr)} ceiling by ${formatCurrency(estimatedCost?.budgetShortfall, curr)}.`
      };

    case 'exceeds_budget_ceiling':
      return {
        tone: 'warning',
        badgeLabel: 'Exceeds Budget',
        title: 'Estimated cost exceeds maximum budget',
        message: `Estimated total (${formatCurrency(maxTotal, curr)}) exceeds your ${formatCurrency(validMaxBudget, curr)} ceiling by ${formatCurrency(estimatedCost?.budgetShortfall, curr)}.`
      };

    case 'no_ceiling_provided': {
      if (planType === 'enhanced' && validMaxBudget !== null && isValidFiniteNumber(maxTotal)) {
        const diff = maxTotal - validMaxBudget;
        return {
          tone: diff > 0 ? 'info' : 'success',
          badgeLabel: 'Enhanced Upgrade',
          title: 'Optional upgraded experience',
          message: diff > 0
            ? `Calculated without a hard ceiling; this upgrade costs ${formatCurrency(diff, curr)} more than your ${formatCurrency(validMaxBudget, curr)} strict ceiling.`
            : `Calculated without a hard ceiling; estimated total is within your ${formatCurrency(validMaxBudget, curr)} budget.`
        };
      }
      return {
        tone: 'neutral',
        badgeLabel: 'No Max Budget',
        title: 'No maximum budget specified',
        message: 'Estimated trip cost is shown without a user-defined budget ceiling.'
      };
    }

    case 'currency_mismatch':
      return {
        tone: 'error',
        badgeLabel: 'Currency Mismatch',
        title: 'Currency mismatch detected',
        message: 'One or more activities specify a currency different from the itinerary currency. Final totals are withheld.'
      };

    case 'invalid_activity_costs':
      return {
        tone: 'error',
        badgeLabel: 'Invalid Costs',
        title: 'Invalid activity cost(s) detected',
        message: 'One or more activities contain invalid or unparseable costs. Final totals are withheld.'
      };

    case 'currency_and_cost_validation_failed':
      return {
        tone: 'error',
        badgeLabel: 'Validation Failed',
        title: 'Currency mismatch and invalid activity costs detected',
        message: 'Both currency mismatches and invalid activity costs were found. Final totals are withheld.'
      };

    default:
      return {
        tone: 'neutral',
        badgeLabel: 'Legacy Estimate',
        title: 'Estimated budget (legacy or unvalidated)',
        message: 'Detailed backend budget validation status is not available for this saved trip.'
      };
  }
}

/**
 * Lightweight client-side cost format validator for EditActivityModal.
 * Backend budgetService.js remains authoritative.
 */
export function validateActivityCostInput(costStr, currency = 'INR') {
  const expected = currency === 'USD' ? 'USD' : 'INR';
  const raw = String(costStr ?? '').trim();
  if (!raw) {
    return { valid: false, message: 'Estimated cost is required (enter a number, "Free", or "0").' };
  }
  if (/^-/.test(raw) || /(?:₹|rs\.?|inr|us\$|\$|usd)\s*-/i.test(raw)) {
    return { valid: false, message: 'Negative costs are not allowed.' };
  }
  if (/[€£¥₩₽฿₫]|\b(?:eur|gbp|jpy|aud|cad|chf|aed|sgd|thb)\b/i.test(raw) || /(?:^|[^a-z])(?:au?|ca?|sg?|nz|hk)\s*\$/i.test(raw)) {
    return { valid: false, message: `Unsupported currency. Use ${expected} only.` };
  }
  const hasInr = raw.includes('₹') || /(?:^|[^a-z])(?:inr|rs\.?)(?=\s*[0-9.,]|[^a-z]|$)/i.test(raw);
  const hasUsd = /(?:^|[^a-z])(?:us\$|usd|\$)/i.test(raw);
  if (hasInr && hasUsd) {
    return { valid: false, message: `Mixed currencies are not allowed. Use ${expected} only.` };
  }
  if (expected === 'INR' && hasUsd) {
    return { valid: false, message: 'Currency mismatch: this itinerary uses INR (₹), not USD ($).' };
  }
  if (expected === 'USD' && hasInr) {
    return { valid: false, message: 'Currency mismatch: this itinerary uses USD ($), not INR (₹).' };
  }
  if (/^(?:free(?:\s+(?:entry|admission|access))?|0|₹0|\$0|complimentary)$/i.test(raw)) {
    return { valid: true, message: null };
  }
  if (!/[0-9]/.test(raw)) {
    return { valid: false, message: 'Enter a valid numeric cost (e.g., 500, ₹1,200, $25.50) or "Free".' };
  }
  return { valid: true, message: null };
}

/**
 * Formats an activity's estimated cost into a clear, non-misleading label:
 * - "Free" for genuinely free activities
 * - "Included in food budget" for ordinary meals/cafes covered by food allowance
 * - "Included in transport budget" for ordinary local transit covered by transport allowance
 * - "<cost> estimated activity cost" for separately charged activities
 */
export function formatActivityCostLabel(act, currency = 'INR') {
  const raw = String(act?.estimatedCost ?? '').trim();
  const sym = currency === 'USD' ? '$' : '₹';
  const text = `${act?.title || ''} ${act?.description || ''}`.toLowerCase();
  const isZeroOrFree =
    !raw ||
    /^(?:free(?:\s+(?:entry|admission|access))?|0|₹0|\$0|complimentary)$/i.test(raw);

  if (isZeroOrFree) {
    const isPremium = /\b(fine dining|chef|tasting|luxury|cruise|tour|vip|buffet|curated|helicopter|yacht|safari|charter)\b/i.test(text);
    if (!isPremium && /\b(breakfast|lunch|dinner|meal|cafe|café|street food|dhaba|thali|snack|tea|coffee)\b/i.test(text)) {
      return 'Included in food budget';
    }
    if (!isPremium && /\b(auto|cab|taxi|bus|metro|rickshaw|transfer|commute|shuttle)\b/i.test(text)) {
      return 'Included in transport budget';
    }
    return 'Free';
  }

  const formatted = /^[0-9.,]+$/.test(raw) ? `${sym}${raw}` : raw;
  return `${formatted} estimated activity cost`;
}

import React from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, BedDouble, Utensils, Car, Ticket, ShieldCheck } from 'lucide-react';
import {
  formatCurrency,
  formatCostRange,
  getBudgetStatusInfo,
  getCurrencyCode,
  isValidFiniteNumber
} from '../utils/budgetFormatters';

const BudgetSummaryPanel = ({
  estimatedCost,
  maxBudget = null,
  planType = null,
  isBudgetStale = false,
  fallbackCurrency = 'INR',
  hasSource = false,
  includeIntercityInBudget = false
}) => {
  if (!estimatedCost) return null;

  const curr = getCurrencyCode(estimatedCost, fallbackCurrency);
  const statusInfo = getBudgetStatusInfo({ estimatedCost, maxBudget, planType, isBudgetStale });
  const components = estimatedCost.components || null;
  const breakdown = estimatedCost.breakdown || {};
  const notes = Array.isArray(estimatedCost.optimizationNotes) ? estimatedCost.optimizationNotes : [];
  const errors = Array.isArray(estimatedCost.costValidationErrors) ? estimatedCost.costValidationErrors : [];

  const StatusIcon =
    statusInfo.tone === 'success' ? CheckCircle2 :
    statusInfo.tone === 'error' ? ShieldAlert :
    statusInfo.tone === 'warning' ? AlertTriangle : Info;

  const componentCards = [
    ...(estimatedCost.budgetScope === 'complete_journey' ? [{
      key: 'intercity',
      label: 'Intercity Journey (Reserved)',
      icon: <Car size={14} color="#0F766E" />,
      numeric: components?.intercity ?? estimatedCost.reservedJourneyCost,
      text: estimatedCost.journeyEstimateRange
        ? `Range: ${formatCostRange(estimatedCost.journeyEstimateRange.min, estimatedCost.journeyEstimateRange.max, curr)} • Upper bound reserved`
        : 'Reserved conservative upper bound'
    }] : []),
    { key: 'stay', label: 'Accommodation', icon: <BedDouble size={14} color="#0F766E" />, numeric: components?.stay, text: breakdown.stay },
    { key: 'food', label: 'Food & Dining', icon: <Utensils size={14} color="#F59E0B" />, numeric: components?.food, text: breakdown.food },
    { key: 'transport', label: 'Local Transportation', icon: <Car size={14} color="#0284C7" />, numeric: components?.transport, text: breakdown.transport },
    { key: 'activities', label: 'Activities', icon: <Ticket size={14} color="#4F46E5" />, numeric: components?.activities, text: breakdown.activities },
    { key: 'misc', label: 'Miscellaneous', icon: <ShieldCheck size={14} color="#64748B" />, numeric: components?.misc, text: breakdown.misc }
  ];

  const totalForBar = isValidFiniteNumber(components?.total) && components.total > 0 ? components.total : 0;

  return (
    <div className="budget-summary-panel">
      {/* Validation Status Banner */}
      <div className={`budget-status-banner tone-${statusInfo.tone}`} id="budget-status-banner">
        <StatusIcon size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{statusInfo.title}</div>
          <div className="budget-status-subtitle" style={{ fontSize: '0.83rem', marginTop: '0.15rem' }}>{statusInfo.message}</div>
        </div>
      </div>

      {/* Visual Multi-Segment Proportional Cost Breakdown Bar */}
      {totalForBar > 0 && (
        <div className="budget-stacked-bar" aria-label="Proportional cost breakdown">
          {estimatedCost.budgetScope === 'complete_journey' && (
            <div style={{ background: '#0F766E', width: `${Math.max(0, ((components?.intercity ?? estimatedCost.reservedJourneyCost ?? 0) / totalForBar) * 100)}%` }} title={`Intercity Journey: ${formatCurrency(components?.intercity ?? estimatedCost.reservedJourneyCost, curr)}`} />
          )}
          <div className="budget-seg-stay" style={{ width: `${Math.max(0, ((components?.stay || 0) / totalForBar) * 100)}%` }} title={`Accommodation: ${formatCurrency(components?.stay, curr)}`} />
          <div className="budget-seg-food" style={{ width: `${Math.max(0, ((components?.food || 0) / totalForBar) * 100)}%` }} title={`Food: ${formatCurrency(components?.food, curr)}`} />
          <div className="budget-seg-transport" style={{ width: `${Math.max(0, ((components?.transport || 0) / totalForBar) * 100)}%` }} title={`Local Transportation: ${formatCurrency(components?.transport, curr)}`} />
          <div className="budget-seg-activities" style={{ width: `${Math.max(0, ((components?.activities || 0) / totalForBar) * 100)}%` }} title={`Activities: ${formatCurrency(components?.activities, curr)}`} />
          <div className="budget-seg-misc" style={{ width: `${Math.max(0, ((components?.misc || 0) / totalForBar) * 100)}%` }} title={`Misc: ${formatCurrency(components?.misc, curr)}`} />
        </div>
      )}

      {/* Primary Total & Per-Person Cards */}
      <div className="cost-grid">
        <div className="cost-card">
          <div className="cost-card-header">
            {estimatedCost.budgetScope === 'complete_journey'
              ? `Complete Estimated Total (${curr})`
              : (hasSource || includeIntercityInBudget ? `Destination Estimated Cost (${curr})` : `Total Estimated Cost (${curr})`)}
          </div>
          <div className="cost-card-val" id="budget-total-val">
            {formatCostRange(estimatedCost.min, estimatedCost.max, curr, 'Unavailable')}
          </div>
          {estimatedCost.budgetScope === 'complete_journey' && isValidFiniteNumber(estimatedCost.destinationEstimatedTotal) && (
            <div className="budget-component-sub" style={{ marginTop: '0.2rem' }}>
              Reserved Journey: <strong>{formatCurrency(estimatedCost.reservedJourneyCost, curr)}</strong> • Destination: <strong>{formatCurrency(estimatedCost.destinationEstimatedTotal, curr)}</strong>
            </div>
          )}
          {isValidFiniteNumber(maxBudget) && maxBudget > 0 && (
            <div className="budget-component-sub">
              Max Ceiling: {formatCurrency(maxBudget, curr)}
              {estimatedCost.budgetScope === 'complete_journey' && isValidFiniteNumber(estimatedCost.availableDestinationBudget) && (
                <> • Remaining Dest. Allocation: {formatCurrency(estimatedCost.availableDestinationBudget, curr)}</>
              )}
              {isValidFiniteNumber(estimatedCost.max) && (
                <>
                  {' '}• {Math.round((estimatedCost.max / maxBudget) * 100)}% used
                  {estimatedCost.max <= maxBudget && (
                    <> • {formatCurrency(Math.max(maxBudget - estimatedCost.max, 0), curr)} remaining</>
                  )}
                </>
              )}
            </div>
          )}
          {estimatedCost.preferredTier && (
            <div className="budget-component-sub" style={{ marginTop: '0.2rem' }}>
              Preferred Tier: <strong style={{ textTransform: 'capitalize' }}>{estimatedCost.preferredTier}</strong>
            </div>
          )}
        </div>

        <div className="cost-card">
          <div className="cost-card-header">
            {estimatedCost.budgetScope === 'complete_journey' ? 'Per Person (Complete)' : 'Per Person'}
          </div>
          <div className="cost-card-val" id="budget-per-person-val">
            {formatCurrency(estimatedCost.perPerson, curr, 'Unavailable')}
          </div>
          {isValidFiniteNumber(estimatedCost.budgetShortfall) && estimatedCost.budgetShortfall > 0 && (
            <div className="budget-component-sub" style={{ color: 'var(--color-error)' }}>
              Shortfall: {formatCurrency(estimatedCost.budgetShortfall, curr)}
            </div>
          )}
        </div>

        {/* 5 Budget Components */}
        {componentCards.map((item) => {
          const hasNumericField = components && Object.prototype.hasOwnProperty.call(components, item.key);
          const displayValue = hasNumericField
            ? formatCurrency(item.numeric, curr, 'Unavailable')
            : (item.text || 'Unavailable');
          return (
            <div className="cost-card" key={item.key}>
              <div className="cost-card-header" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                {item.icon}
                <span>{item.label}</span>
              </div>
              <div className="cost-card-val" style={{ fontSize: hasNumericField ? '1rem' : '0.85rem' }}>
                {displayValue}
              </div>
              {hasNumericField && item.text && (
                <div className="budget-component-sub">{item.text}</div>
              )}
            </div>
          );
        })}
      </div>

      {/* Optimization Notes */}
      {notes.length > 0 && (
        <div className="budget-notes-box" id="budget-optimization-notes">
          <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '0.35rem', color: 'var(--color-warning)' }}>
            Budget & Optimization Notes
          </div>
          <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            {notes.map((note, idx) => (
              <li key={idx} style={{ marginBottom: '0.2rem' }}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Effective Service Choices & Budget-Driven Compromises */}
      {estimatedCost.effectiveChoices && (
        <div className="budget-notes-box" id="budget-effective-choices">
          <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '0.3rem' }}>
            Effective Service Choices {estimatedCost.preferredTier ? `(Preferred: ${estimatedCost.preferredTier})` : ''}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Accommodation: <strong>{estimatedCost.effectiveChoices.stay}</strong> • Food: <strong>{estimatedCost.effectiveChoices.food}</strong> • Local Transportation: <strong>{estimatedCost.effectiveChoices.transportDisplay || estimatedCost.localTransportDescription || estimatedCost.effectiveChoices.transport}</strong>
          </div>
          {Array.isArray(estimatedCost.compromises) && estimatedCost.compromises.length > 0 && (
            <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.1rem', fontSize: '0.78rem', color: 'var(--color-warning)' }}>
              {estimatedCost.compromises.map((c, idx) => (
                <li key={idx}>{c}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Currency / Activity Cost Validation Errors */}
      {errors.length > 0 && (
        <div className="budget-errors-box" id="budget-validation-errors">
          <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: '0.4rem', color: 'var(--color-error)' }}>
            Activity Cost Validation Errors ({errors.length})
          </div>
          <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem', color: 'var(--color-error)' }}>
            {errors.map((err, idx) => (
              <li key={idx} style={{ marginBottom: '0.25rem' }}>
                <strong>Day {err.day ?? '?'}</strong>
                {err.time ? ` (${err.time})` : ''} — {err.title || 'Activity'}:{' '}
                <code>{String(err.originalCost ?? 'N/A')}</code> ({err.message})
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* Actionable suggestions when budget is exceeded */}
      {(estimatedCost.validationStatus === 'exceeds_budget_infeasible' ||
        estimatedCost.validationStatus === 'exceeds_budget_ceiling') && (
        <div className="budget-notes-box" id="budget-exceeded-suggestions">
          <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '0.3rem', color: 'var(--color-error)' }}>
            Suggested Ways to Fit Your Budget
          </div>
          <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            <li>Use <strong>Refine Trip</strong> to swap paid activities for lower-cost or free sights.</li>
            <li>Use <strong>Adjust Parameters</strong> to shorten trip duration or switch to a lower budget tier.</li>
            <li>Consider lower-cost accommodation, local dining, or shared public transport options.</li>
          </ul>
        </div>
      )}

      {/* AI & Price Verification Disclaimer */}
      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
        Note: AI-generated recommendations, attraction details, and estimated prices are for planning guidance only and require independent verification.
        {estimatedCost.budgetScope === 'complete_journey'
          ? ' Complete journey validation reserves the conservative upper intercity estimate; actual ticket fares may vary.'
          : hasSource || includeIntercityInBudget
          ? ' Above budget totals cover destination expenses only; intercity journey estimates are shown separately and are not included in this total.'
          : ''}
      </div>
    </div>
  );
};

export default BudgetSummaryPanel;

import React from 'react';
import {
  formatActivityCost,
  formatActivityCostLabel,
  formatCostRange,
  formatCurrency,
  getBudgetStatusInfo,
  getCurrencyCode,
  isValidFiniteNumber
} from '../utils/budgetFormatters';

const PrintableItinerary = ({
  plan,
  planType = 'strict',
  country = '',
  maxBudget = null,
  weather = null,
  packingChecklist = [],
  startDate = null,
  endDate = null
}) => {
  if (!plan) return null;

  const curr = getCurrencyCode(plan.estimatedCost);
  const statusInfo = getBudgetStatusInfo({
    estimatedCost: plan.estimatedCost,
    maxBudget,
    planType
  });
  const count = plan.travelerCount || 1;
  const travelerLabel = `${count} ${count === 1 ? 'Traveler' : 'Travelers'} (${plan.travelers || 'solo'})`;
  const planLabel = planType === 'enhanced'
    ? (plan.budget === 'luxury' ? 'Luxury Alternative' : 'Enhanced Travel Plan')
    : 'Primary Travel Plan';

  const ec = plan.estimatedCost || {};
  const comp = ec.components || {};
  const bd = ec.breakdown || {};
  const checklist = Array.isArray(packingChecklist) ? packingChecklist : [];

  return (
    <div className="print-only-document">
      {/* Header */}
      <div className="print-header">
        <div>
          <div className="print-brand">TravelAI • Smart Travel Planner</div>
          <h1 className="print-title">
            {plan.destination}{country ? `, ${country}` : ''}
          </h1>
        </div>
        <div className="print-meta-badge">{planLabel}</div>
      </div>

      {/* Trip Metadata */}
      <div className="print-meta-row">
        <span><strong>Duration:</strong> {plan.duration} {plan.duration === 1 ? 'Day' : 'Days'}</span>
        <span><strong>Travelers:</strong> {travelerLabel}</span>
        <span><strong>Budget Tier:</strong> {(plan.budget || 'moderate').toUpperCase()}</span>
        {isValidFiniteNumber(maxBudget) && maxBudget > 0 && (
          <span><strong>Max Budget:</strong> {formatCurrency(maxBudget, curr)}</span>
        )}
        {startDate && (
          <span><strong>Dates:</strong> {new Date(startDate).toLocaleDateString()}{endDate ? ` – ${new Date(endDate).toLocaleDateString()}` : ''}</span>
        )}
      </div>

      {plan.summary && <p className="print-summary">{plan.summary}</p>}

      {/* Budget Summary */}
      <div className="print-section">
        <h2 className="print-section-title">Budget Summary &amp; Expense Breakdown</h2>
        <div className="print-budget-status">
          <strong>Status:</strong> {statusInfo.title} — {statusInfo.message}
        </div>
        <div className="print-cost-grid">
          <div className="print-cost-box">
            <div className="print-cost-label">Total Estimated ({curr})</div>
            <div className="print-cost-val">{formatCostRange(ec.min, ec.max, curr, 'Unavailable')}</div>
          </div>
          <div className="print-cost-box">
            <div className="print-cost-label">Per Person</div>
            <div className="print-cost-val">{formatCurrency(ec.perPerson, curr, 'Unavailable')}</div>
          </div>
          <div className="print-cost-box">
            <div className="print-cost-label">Accommodation</div>
            <div className="print-cost-val">{isValidFiniteNumber(comp.stay) ? formatCurrency(comp.stay, curr) : (bd.stay || 'Unavailable')}</div>
          </div>
          <div className="print-cost-box">
            <div className="print-cost-label">Food &amp; Dining</div>
            <div className="print-cost-val">{isValidFiniteNumber(comp.food) ? formatCurrency(comp.food, curr) : (bd.food || 'Unavailable')}</div>
          </div>
          <div className="print-cost-box">
            <div className="print-cost-label">Transport</div>
            <div className="print-cost-val">{isValidFiniteNumber(comp.transport) ? formatCurrency(comp.transport, curr) : (bd.transport || 'Unavailable')}</div>
          </div>
          <div className="print-cost-box">
            <div className="print-cost-label">Activities &amp; Misc</div>
            <div className="print-cost-val">
              {isValidFiniteNumber(comp.activities) && isValidFiniteNumber(comp.misc)
                ? `${formatCurrency(comp.activities, curr)} + ${formatCurrency(comp.misc, curr)}`
                : (bd.activities || 'Unavailable')}
            </div>
          </div>
        </div>
        {(ec.preferredTier || ec.effectiveChoices || (isValidFiniteNumber(maxBudget) && maxBudget > 0)) && (
          <div style={{ marginTop: '0.6rem', fontSize: '0.82rem', lineHeight: 1.45 }}>
            {ec.preferredTier && (
              <div><strong>Preferred Tier:</strong> <span style={{ textTransform: 'capitalize' }}>{ec.preferredTier}</span></div>
            )}
            {ec.effectiveChoices && (
              <div>
                <strong>Effective Service Assumptions:</strong> Accommodation: {ec.effectiveChoices.stay} • Food: {ec.effectiveChoices.food} • Transport: {ec.effectiveChoices.transport}
              </div>
            )}
            {isValidFiniteNumber(maxBudget) && maxBudget > 0 && isValidFiniteNumber(ec.max) && (
              <div>
                <strong>Budget Utilization:</strong> {Math.round((ec.max / maxBudget) * 100)}% of {formatCurrency(maxBudget, curr)}
                {ec.max <= maxBudget && ` (${formatCurrency(Math.max(maxBudget - ec.max, 0), curr)} remaining)`}
              </div>
            )}
            {Array.isArray(ec.compromises) && ec.compromises.length > 0 && (
              <ul style={{ margin: '0.3rem 0 0', paddingLeft: '1.1rem' }}>
                {ec.compromises.map((c, idx) => <li key={idx}>{c}</li>)}
              </ul>
            )}
            <div style={{ marginTop: '0.3rem', fontStyle: 'italic', opacity: 0.85 }}>
              Note: All figures are planning estimates based on tier assumptions, not verified real-world booking or admission prices.
            </div>
          </div>
        )}
      </div>

      {/* Weather */}
      {weather && (
        <div className="print-section">
          <h2 className="print-section-title">Weather Information</h2>
          <p className="print-text">
            <strong>{weather.temp}</strong> ({weather.condition}) •{' '}
            <em>
              {weather.weatherType === 'forecast'
                ? '5-Day OpenWeatherMap Forecast'
                : weather.weatherType === 'current' || weather.source === 'live-api'
                ? 'Current Live Weather'
                : 'Estimated Seasonal Guidance'}
            </em>
            {weather.coverageNote ? ` — ${weather.coverageNote}` : ''}
          </p>
          {weather.advisory && <p className="print-text"><strong>Advisory:</strong> {weather.advisory}</p>}
        </div>
      )}

      {/* Day-wise Itinerary */}
      <div className="print-section">
        <h2 className="print-section-title">Day-Wise Itinerary</h2>
        {Array.isArray(plan.itinerary) && plan.itinerary.map((dayPlan) => {
          const cleanTitle = dayPlan.title ? dayPlan.title.replace(/^Day\s*\d+\s*:\s*/i, '') : dayPlan.theme;
          return (
            <div key={dayPlan.day} className="print-day-block">
              <h3 className="print-day-title">Day {dayPlan.day}: {cleanTitle}</h3>
              {Array.isArray(dayPlan.activities) && dayPlan.activities.map((act, idx) => (
                <div key={idx} className="print-activity-card">
                  <div className="print-act-top">
                    <span><strong>[{act.time}] {act.title}</strong></span>
                    <span className="print-act-cost">{formatActivityCostLabel(act)}</span>
                  </div>
                  {act.location && <div className="print-act-loc">Location: {act.location}</div>}
                  <div className="print-act-desc">{act.description}</div>
                  {act.tips && <div className="print-act-tip">Tip: {act.tips}</div>}
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {/* Complete Packing Checklist */}
      {checklist.length > 0 && (
        <div className="print-section">
          <h2 className="print-section-title">Packing Checklist ({checklist.length} items)</h2>
          <div className="print-packing-grid">
            {checklist.map((item, idx) => (
              <div key={item.id || idx} className="print-packing-item">
                <span>{item.completed ? '☑' : '☐'}</span>{' '}
                <span>{item.item}</span>{' '}
                <em style={{ color: '#64748b' }}>({item.category})</em>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Disclaimer */}
      <div className="print-disclaimer">
        <strong>Disclaimer:</strong> AI-generated recommendations, attraction details, and estimated prices are for planning guidance only and require independent verification before booking.
      </div>
    </div>
  );
};

export default PrintableItinerary;

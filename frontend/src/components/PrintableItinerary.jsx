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
  const rel = String(plan.travelers || 'solo').toLowerCase();
  const travelerLabel = count === 1 || rel === 'solo'
    ? '1 solo traveler'
    : rel === 'friends'
    ? `${count} friends`
    : rel === 'couple' && count === 2
    ? '2 travelers (couple)'
    : rel === 'family'
    ? `${count} family travelers`
    : `${count} travelers (${rel})`;
  const isGroupPlan = Boolean(plan.groupSnapshot) || rel === 'group';
  const gs = plan.groupSnapshot || null;
  const planLabel = isGroupPlan
    ? `Finalized Group Travel Plan${gs?.itineraryVersion ? ` (v${gs.itineraryVersion})` : ''}`
    : planType === 'enhanced'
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
            {plan.source ? `${plan.source} → ` : ''}{plan.destination}{country ? `, ${country}` : ''}
          </h1>
        </div>
        <div className="print-meta-badge">{planLabel}</div>
      </div>

      {/* Trip Metadata */}
      <div className="print-meta-row">
        {gs?.groupName && <span><strong>Group:</strong> {gs.groupName}</span>}
        <span><strong>Duration:</strong> {plan.duration} {plan.duration === 1 ? 'Day' : 'Days'}</span>
        <span><strong>Travelers:</strong> {travelerLabel}</span>
        {plan.transportPreference && (
          <span style={{ textTransform: 'capitalize' }}>
            <strong>Transport:</strong> {plan.transportPreference.replace('_', ' ')} ({plan.journeyType === 'one_way' ? 'One Way' : 'Round Trip'})
          </span>
        )}
        <span><strong>Budget Tier:</strong> {(plan.budget || 'moderate').toUpperCase()}</span>
        <span>
          <strong>Max Budget:</strong>{' '}
          {isValidFiniteNumber(maxBudget) && maxBudget > 0
            ? formatCurrency(maxBudget, curr)
            : gs?.budgetAllocation?.memberShares?.some((s) => s.budgetCap)
            ? 'Individual Member Caps Enforced'
            : 'Uncapped (No maximum budget)'}
        </span>
        {startDate && (
          <span><strong>Dates:</strong> {new Date(startDate).toLocaleDateString()}{endDate ? ` – ${new Date(endDate).toLocaleDateString()}` : ''}</span>
        )}
      </div>

      {plan.summary && <p className="print-summary">{plan.summary}</p>}
      {(plan.includeIntercityInBudget || plan.transportPreference === 'self_arranged') && ec.budgetScope !== 'complete_journey' && (
        <div className="print-budget-status" style={{ marginBottom: '0.75rem' }}>
          <strong>Note:</strong> Current itinerary estimates cover destination expenses only.
        </div>
      )}

      {/* Budget Summary */}
      <div className="print-section">
        <h2 className="print-section-title">Budget Summary &amp; Expense Breakdown</h2>
        <div className="print-budget-status">
          <strong>Scope:</strong> {ec.budgetScope === 'complete_journey' ? 'Complete Journey (Intercity + Destination)' : 'Destination Expenses Only'} •{' '}
          <strong>Status:</strong>{' '}
          {isGroupPlan && gs?.budgetAllocation
            ? (gs.budgetAllocation.isGroupFeasible ? 'Within Individual Member Caps' : 'Exceeds Member Budget Cap')
            : `${statusInfo.title} — ${statusInfo.message}`}
        </div>
        {isGroupPlan && gs?.budgetAllocation?.memberShares && (
          <div style={{ marginTop: '0.5rem', marginBottom: '0.65rem', fontSize: '9.5pt' }}>
            <strong>Member Budget Caps &amp; Reconciled Allocations:</strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.35rem', marginTop: '0.3rem' }}>
              {gs.budgetAllocation.memberShares.map((ms, i) => (
                <div key={ms.user || i} style={{ border: '1px solid #CBD5E1', borderRadius: '6px', padding: '0.3rem 0.5rem' }}>
                  <strong>{ms.name}:</strong> {formatCurrency(ms.allocatedShare, curr)}
                  {ms.budgetCap ? ` / Cap ${formatCurrency(ms.budgetCap, curr)}` : ' (No cap)'}
                  {ms.withinBudgetCap === false ? ' — Exceeds Cap' : ''}
                </div>
              ))}
            </div>
          </div>
        )}
        {isGroupPlan && gs?.fairness && (
          <div style={{ marginBottom: '0.65rem', fontSize: '9.5pt' }}>
            <strong>Fairness Summary:</strong> Avg {gs.fairness.averageSatisfaction}/100 • Min {gs.fairness.minimumSatisfaction}/100 ({gs.fairness.formula})
          </div>
        )}
        {isGroupPlan && Array.isArray(gs?.subgroupPlans) && gs.subgroupPlans.length > 0 && (
          <div style={{ marginBottom: '0.65rem', fontSize: '9.5pt' }}>
            <strong>Approved Subgroup Assignments &amp; Regroup Points:</strong>
            {gs.subgroupPlans.map((sp, idx) => (
              <div key={idx} style={{ marginTop: '0.25rem', paddingLeft: '0.5rem', borderLeft: '2px solid #0F766E' }}>
                <div><strong>Day {sp.day} ({sp.intervalLabel}):</strong> Regroup at {sp.regroupLocation} by {sp.regroupTime}</div>
                {(sp.subgroups || []).map((sg, sIdx) => (
                  <div key={sIdx}>
                    • {sg.label} ({(sg.memberNames || []).join(', ')}): {(sg.activities || []).map((a) => a.title).join(', ')} — Share {formatCurrency(sg.perMemberShare || 0, curr)}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        <div className="print-cost-grid">
          <div className="print-cost-box">
            <div className="print-cost-label">
              {ec.budgetScope === 'complete_journey'
                ? `Complete Estimated Total (${curr})`
                : (plan.source || plan.includeIntercityInBudget ? `Destination Estimated (${curr})` : `Total Estimated (${curr})`)}
            </div>
            <div className="print-cost-val">{formatCostRange(ec.min, ec.max, curr, 'Unavailable')}</div>
          </div>
          {ec.budgetScope === 'complete_journey' && (
            <div className="print-cost-box">
              <div className="print-cost-label">Reserved Intercity Journey</div>
              <div className="print-cost-val">
                {formatCurrency(ec.reservedJourneyCost, curr)}
                {ec.journeyEstimateRange && isValidFiniteNumber(ec.journeyEstimateRange.min) ? ` (Range: ${formatCostRange(ec.journeyEstimateRange.min, ec.journeyEstimateRange.max, curr)})` : ''}
              </div>
            </div>
          )}
          <div className="print-cost-box">
            <div className="print-cost-label">{ec.budgetScope === 'complete_journey' ? 'Per Person (Complete)' : 'Per Person'}</div>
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
            <div className="print-cost-label">Local Transportation</div>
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
            {ec.budgetScope === 'complete_journey' && isValidFiniteNumber(ec.availableDestinationBudget) && (
              <div><strong>Remaining Destination Allocation:</strong> {formatCurrency(ec.availableDestinationBudget, curr)}</div>
            )}
            {ec.preferredTier && (
              <div><strong>Preferred Tier:</strong> <span style={{ textTransform: 'capitalize' }}>{ec.preferredTier}</span></div>
            )}
            {ec.effectiveChoices && (ec.effectiveChoices.stay || ec.effectiveChoices.food || ec.effectiveChoices.transport) && (
              <div>
                <strong>Effective Service Assumptions:</strong> Accommodation: {ec.effectiveChoices.stay} • Food: {ec.effectiveChoices.food} • Local Transportation: {ec.effectiveChoices.transport}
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
          {weather.weatherType === 'undecided' ? (
            <p className="print-text">
              Travel dates not finalized. Select your travel dates or approximate travel month to receive relevant weather guidance.
              {weather.currentWeather?.temp !== null && weather.currentWeather?.temp !== undefined && (
                <> (Current destination observation: {weather.currentWeather.temp}°C, {weather.currentWeather.condition})</>
              )}
            </p>
          ) : weather.weatherType === 'seasonal-month' ? (
            <p className="print-text">
              <strong>{weather.seasonalSummary?.temp || weather.temp || 'Seasonal Estimate'}</strong>
              {weather.seasonalSummary?.condition ? ` (${weather.seasonalSummary.condition})` : ''} •{' '}
              <em>Seasonal Climate Guidance ({weather.travelMonth || 'Selected Month'})</em>
              {weather.coverageNote ? ` — ${weather.coverageNote}` : ''}
            </p>
          ) : (
            <p className="print-text">
              <strong>{weather.temp && !String(weather.temp).includes('undefined') ? weather.temp : 'Unavailable'}</strong>{' '}
              ({weather.condition || 'Unavailable'}) •{' '}
              <em>
                {weather.weatherType === 'forecast'
                  ? '5-Day OpenWeatherMap Forecast'
                  : weather.weatherType === 'current' || weather.source === 'live-api'
                  ? 'Current Live Weather'
                  : 'Estimated Seasonal Guidance'}
              </em>
              {weather.coverageNote ? ` — ${weather.coverageNote}` : ''}
            </p>
          )}
          {weather.weatherType !== 'undecided' && weather.advisory && (
            <p className="print-text"><strong>Advisory:</strong> {weather.advisory}</p>
          )}
          {Array.isArray(weather.tripWeather) && weather.tripWeather.length > 0 && (
            <div style={{ marginTop: '0.4rem', fontSize: '0.78rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '0.35rem' }}>
              {weather.tripWeather.map((d) => (
                <div key={d.day} style={{ border: '1px solid #CBD5E1', borderRadius: '4px', padding: '0.25rem 0.4rem' }}>
                  <strong>Day {d.day} ({d.date})</strong><br />
                  {d.minTemp !== null && d.maxTemp !== null ? `${d.minTemp}°C–${d.maxTemp}°C` : 'N/A'} • {d.condition}
                  {d.pop !== null && d.pop !== undefined ? ` • ${d.pop}% precip` : ''}
                  <br />
                  <em>{d.dataClassification === 'forecast' ? 'Forecast' : d.dataClassification === 'seasonal_estimate' ? 'Seasonal Estimate' : 'Unavailable'}</em>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Budget-Aware Accommodation Guidance */}
      {plan.accommodationRecommendations && (
        <div className="print-section">
          <h2 className="print-section-title">Accommodation Guidance (Advisory)</h2>
          <p className="print-text">
            <strong>Category:</strong> {plan.accommodationRecommendations.accommodationType} ({plan.accommodationRecommendations.effectiveStayLabel}) •{' '}
            <strong>Allocation:</strong> {plan.accommodationRecommendations.roomCount}{' '}
            {plan.accommodationRecommendations.roomCount === 1 ? 'room' : 'rooms'},{' '}
            {plan.accommodationRecommendations.nightCount}{' '}
            {plan.accommodationRecommendations.nightCount === 1 ? 'night' : 'nights'} •{' '}
            <strong>Target / Room / Night:</strong>{' '}
            {isValidFiniteNumber(plan.accommodationRecommendations.budgetPerRoomPerNight)
              ? formatCurrency(plan.accommodationRecommendations.budgetPerRoomPerNight, curr)
              : 'Unavailable'}{' '}
            (Total Stay: {isValidFiniteNumber(plan.accommodationRecommendations.totalAccommodationBudget)
              ? formatCurrency(plan.accommodationRecommendations.totalAccommodationBudget, curr)
              : 'Unavailable'}, included in budget breakdown)
          </p>
          {Array.isArray(plan.accommodationRecommendations.suggestedAreas) &&
            plan.accommodationRecommendations.suggestedAreas.length > 0 && (
              <ul style={{ margin: '0.3rem 0 0.4rem 1.2rem', padding: 0, fontSize: '0.82rem' }}>
                {plan.accommodationRecommendations.suggestedAreas.slice(0, 3).map((area, idx) => (
                  <li key={idx} style={{ marginBottom: '0.2rem' }}>
                    <strong>{area.areaName}:</strong> {area.suitability || area.suitabilityReason}
                    {Array.isArray(area.advantages) && area.advantages.length > 0
                      ? ` (${area.advantages.join(', ')})`
                      : area.transitNote
                      ? ` (${area.transitNote})`
                      : ''}
                  </li>
                ))}
              </ul>
            )}
          <p className="print-text" style={{ fontSize: '0.75rem', color: '#475569' }}>
            Advisory guidance only. Verify live room rates, taxes, and availability before booking.
          </p>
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
              {Array.isArray(dayPlan.activities) && dayPlan.activities.map((act, idx) => {
                const cleanActTitle = String(act.title || '')
                  .replace(/^\[(?:Morning|Afternoon|Evening)\]\s*/i, '')
                  .replace(/^(?:Morning|Afternoon|Evening)\s*:\s*/i, '')
                  .trim();
                return (
                <div key={idx} className="print-activity-card">
                  <div className="print-act-top">
                    <span><strong>[{act.time}] {cleanActTitle}</strong></span>
                    <span className="print-act-cost">
                      {(act.type === 'meal' || /\b(breakfast|lunch|dinner|local transport|check-in|check-out)\b/i.test(`${act.title || ''} ${act.description || ''}`))
                        ? 'Included in food/transport allocation'
                        : formatActivityCostLabel(act, curr)}
                    </span>
                  </div>
                  {act.location && <div className="print-act-loc">Location: {act.location}</div>}
                  <div className="print-act-desc">{act.description}</div>
                  {act.tips && <div className="print-act-tip">Tip: {act.tips}</div>}
                </div>
                );
              })}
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
                <span>{item.completed || item.checked ? '☑' : '☐'}</span>{' '}
                <span>{item.item || item.name}{item.quantity > 1 ? ` ×${item.quantity} ${item.quantityScope === 'group' ? 'per group' : 'per person'}` : ''}</span>{' '}
                <em style={{ color: '#64748b' }}>({item.category})</em>
                {Array.isArray(item.reasons) && item.reasons.length > 0 && (
                  <div style={{ fontSize: '0.72rem', color: '#475569', marginLeft: '1.1rem' }}>
                    {item.reasons[0]}
                  </div>
                )}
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

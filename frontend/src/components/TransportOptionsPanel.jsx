import React, { useState } from 'react';
import {
  Plane,
  Train,
  Bus,
  Car,
  Briefcase,
  ExternalLink,
  Info,
  AlertTriangle,
  Navigation,
  Search
} from 'lucide-react';
import { formatCurrency, formatCostRange } from '../utils/budgetFormatters';
import { searchFlightsAPI, estimateTransportAPI } from '../services/api';
import { isIndiaSupportedTransportRoute } from '../utils/transportRouteAvailability';

const MODE_META = {
  flight: { label: 'Flight', Icon: Plane },
  train: { label: 'Train', Icon: Train },
  bus: { label: 'Bus', Icon: Bus },
  car: { label: 'Car / Drive', Icon: Car },
  self_arranged: { label: 'Self-Arranged', Icon: Briefcase }
};

const CITY_IATA_HINTS = {
  delhi: 'DEL',
  'new delhi': 'DEL',
  mumbai: 'BOM',
  bengaluru: 'BLR',
  bangalore: 'BLR',
  hyderabad: 'HYD',
  chennai: 'MAA',
  kolkata: 'CCU',
  goa: 'GOI',
  manali: 'KUU',
  tirupati: 'TIR',
  pune: 'PNQ',
  ahmedabad: 'AMD',
  jaipur: 'JAI',
  udaipur: 'UDR',
  varanasi: 'VNS',
  kochi: 'COK',
  kerala: 'COK',
  amritsar: 'ATQ',
  srinagar: 'SXR',
  kashmir: 'SXR',
  ladakh: 'IXL',
  leh: 'IXL',
  paris: 'CDG',
  london: 'LHR',
  'new york': 'JFK',
  dubai: 'DXB',
  singapore: 'SIN',
  tokyo: 'HND',
  bangkok: 'BKK',
  bali: 'DPS'
};

function guessIata(city) {
  if (!city) return '';
  const norm = String(city).trim().toLowerCase();
  return CITY_IATA_HINTS[norm] || '';
}

function futureDateISO(offsetDays) {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  return dt.toISOString().slice(0, 10);
}

const TransportOptionsPanel = ({
  initialEstimate,
  source,
  destination,
  travelerCount = 1,
  transportPreference = 'recommend',
  journeyType = 'round_trip',
  currency = 'INR',
  startDate,
  endDate,
  includeIntercityInBudget = false,
  onSelectMode = null,
  token
}) => {
  const [estimate, setEstimate] = useState(initialEstimate || null);
  const [loadingEstimate, setLoadingEstimate] = useState(false);
  const [estimateError, setEstimateError] = useState(null);

  const [flightResults, setFlightResults] = useState(null);
  const [loadingFlights, setLoadingFlights] = useState(false);
  const [flightError, setFlightError] = useState(null);
  const [originIata, setOriginIata] = useState(() => guessIata(source));
  const [destIata, setDestIata] = useState(() => guessIata(destination));

  // Keep estimate synced when a new itinerary is generated
  React.useEffect(() => {
    setEstimate(initialEstimate || null);
    setFlightResults(null);
    setFlightError(null);
    setOriginIata(guessIata(source));
    setDestIata(guessIata(destination));
  }, [initialEstimate, source, destination]);

  const activeEst = estimate || initialEstimate;
  const routeCheck = source && destination ? isIndiaSupportedTransportRoute(source, destination) : null;

  const handleSelectMode = async (selectedOpt) => {
    if (!selectedOpt || !selectedOpt.available) return;
    const mode = selectedOpt.mode;
    setEstimateError(null);

    if (activeEst && Array.isArray(activeEst.options)) {
      const updated = {
        ...activeEst,
        requestedMode: mode,
        status: 'estimated',
        estimationBasis: 'deterministic_rate_model',
        distanceKm: selectedOpt.distanceKm ?? activeEst.distanceKm,
        distanceMethodology: selectedOpt.distanceType === 'great_circle_air_km'
          ? 'haversine_great_circle'
          : (activeEst.distanceMethodology === 'curated_corridor_road_km' ? 'curated_corridor_road_km' : 'haversine_with_road_approximation'),
        estimatedMin: selectedOpt.estimatedMin,
        estimatedMax: selectedOpt.estimatedMax,
        referenceEstimate: selectedOpt.referenceEstimate,
        perPersonEstimate: selectedOpt.perPersonEstimate,
        providerInfo: null,
        warnings: [
          'Estimates are planning approximations only and do not represent live booking prices, schedules, or seat availability.'
        ]
      };
      setEstimate(updated);
      if (typeof onSelectMode === 'function') {
        onSelectMode(mode, updated);
      }
      return;
    }

    if (!destination) return;
    setLoadingEstimate(true);
    try {
      const updated = await estimateTransportAPI(
        {
          source: source || null,
          destination,
          travelerCount,
          transportPreference: mode,
          journeyType,
          currency
        },
        token
      );
      setEstimate(updated);
      if (typeof onSelectMode === 'function') {
        onSelectMode(mode, updated);
      }
    } catch (err) {
      setEstimateError(err.message || 'Could not refresh transportation estimate.');
    } finally {
      setLoadingEstimate(false);
    }
  };

  const handleSearchFlights = async () => {
    const dep = startDate && /^\d{4}-\d{2}-\d{2}$/.test(String(startDate)) ? String(startDate).slice(0, 10) : futureDateISO(7);
    const ret = endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(endDate)) && String(endDate).slice(0, 10) >= dep
      ? String(endDate).slice(0, 10)
      : futureDateISO(10);

    setLoadingFlights(true);
    setFlightError(null);
    try {
      const res = await searchFlightsAPI(
        {
          origin: originIata.trim().toUpperCase(),
          destination: destIata.trim().toUpperCase(),
          departureDate: dep,
          returnDate: journeyType === 'round_trip' ? ret : undefined,
          tripType: journeyType,
          adults: Math.min(Math.max(Number(travelerCount) || 1, 1), 9),
          currency
        },
        token
      );
      setFlightResults(res);
    } catch (err) {
      setFlightError(err.message || 'Flight discovery failed.');
      if (err.externalSearchUrl) {
        setFlightResults({ fallbackOnly: true, externalSearchUrl: err.externalSearchUrl, best_flights: [], other_flights: [] });
      }
    } finally {
      setLoadingFlights(false);
    }
  };

  if (!destination) return null;

  const currCode = activeEst?.currency || currency || 'INR';
  const links = activeEst?.externalSearchLinks || {};

  return (
    <section
      id="transport-options-panel"
      style={{
        marginTop: '1.25rem',
        background: '#FFFFFF',
        border: '1px solid #E2E8F0',
        borderRadius: '16px',
        padding: '1.25rem 1.35rem',
        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#0F172A', fontWeight: 700, fontSize: '1.05rem' }}>
            <Navigation size={18} color="#0F766E" />
            <span>Intercity Transportation Options &amp; Estimate</span>
          </div>
          <div style={{ fontSize: '0.84rem', color: '#475569', marginTop: '0.25rem' }}>
            {source ? (
              <>
                <strong>{source}</strong> → <strong>{destination}</strong> • {journeyType === 'one_way' ? 'One Way' : 'Round Trip'} •{' '}
                {travelerCount} {travelerCount === 1 ? 'Traveler' : 'Travelers'} • Mode:{' '}
                <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{transportPreference.replace('_', ' ')}</span>
              </>
            ) : (
              'Destination-only itinerary: no origin city provided.'
            )}
          </div>
        </div>

        {activeEst?.status === 'estimated' && (
          <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
            <div style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600, textTransform: 'uppercase' }}>
              Estimated Journey Cost ({currCode})
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0F766E' }}>
              {formatCostRange(activeEst.estimatedMin, activeEst.estimatedMax, currCode, 'Unavailable')}
            </div>
            {activeEst.perPersonEstimate != null && (
              <div style={{ fontSize: '0.76rem', color: '#475569' }}>
                Ref: {formatCurrency(activeEst.referenceEstimate, currCode)} ({formatCurrency(activeEst.perPersonEstimate, currCode)}/person)
              </div>
            )}
          </div>
        )}
      </div>

      {loadingEstimate && (
        <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: '#0F766E', fontWeight: 600 }}>
          Updating intercity estimate...
        </div>
      )}
      {estimateError && (
        <div className="alert alert-error" style={{ marginTop: '0.75rem' }}>{estimateError}</div>
      )}

      {/* Missing source state */}
      {(!source || activeEst?.status === 'missing_source') && (
        <div style={{ marginTop: '0.85rem', padding: '0.75rem 0.9rem', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0', color: '#475569', fontSize: '0.84rem' }}>
          Origin city was not provided. Enter a <strong>Traveling From</strong> city in the planner form to calculate intercity distance and fare estimates.
        </div>
      )}

      {/* Self-arranged state */}
      {activeEst?.status === 'self_arranged' && (
        <div style={{ marginTop: '0.85rem', padding: '0.75rem 0.9rem', borderRadius: '10px', background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', fontSize: '0.84rem' }}>
          Transportation is marked as <strong>Self-Arranged</strong>. Intercity fares are excluded from estimation.
        </div>
      )}

      {/* Unsupported, connecting-required, or unknown route warnings */}
      {(activeEst?.status === 'unsupported_route' || activeEst?.status === 'connecting_required' || activeEst?.status === 'unavailable') && (
        <div style={{ marginTop: '0.85rem', padding: '0.75rem 0.9rem', borderRadius: '10px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '0.84rem', display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            {(activeEst.warnings || activeEst.limitations || []).join(' ')}
            {activeEst.recommendedMode && activeEst.status !== 'unavailable' && (
              <span> Select a supported mode below (such as <strong>{activeEst.recommendedMode}</strong>) to view its estimate.</span>
            )}
          </div>
        </div>
      )}

      {/* Distance & Recommendation Explanation */}
      {activeEst?.distanceKm != null && (
        <div style={{ marginTop: '0.85rem', padding: '0.7rem 0.9rem', borderRadius: '10px', background: '#F0FDFA', border: '1px solid #CCFBF1', color: '#115E59', fontSize: '0.83rem' }}>
          <div>
            <strong>Distance:</strong> ~{activeEst.distanceKm.toLocaleString()} km ({activeEst.distanceMethodology?.replace(/_/g, ' ')})
            {activeEst.recommendedMode && (
              <> • <strong>Recommended Mode:</strong> <span style={{ textTransform: 'capitalize' }}>{activeEst.recommendedMode}</span></>
            )}
          </div>
          {activeEst.recommendationReason && (
            <div style={{ marginTop: '0.25rem', color: '#0F766E' }}>{activeEst.recommendationReason}</div>
          )}
        </div>
      )}

      {/* Mode Comparison Grid */}
      {Array.isArray(activeEst?.options) && activeEst.options.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.65rem', marginTop: '0.9rem' }}>
          {activeEst.options.map((opt) => {
            const meta = MODE_META[opt.mode] || { label: opt.mode, Icon: Navigation };
            const Icon = meta.Icon;
            const effectiveSelectedMode = transportPreference === 'recommend' ? activeEst.recommendedMode : transportPreference;
            const isSelected = opt.available && effectiveSelectedMode === opt.mode;
            return (
              <button
                type="button"
                key={opt.mode}
                id={`transport-card-${opt.mode}`}
                aria-pressed={isSelected}
                disabled={!opt.available}
                onClick={() => handleSelectMode(opt)}
                style={{
                  textAlign: 'left',
                  border: isSelected ? '2px solid #0F766E' : '1px solid #E2E8F0',
                  background: !opt.available ? '#F8FAFC' : isSelected ? '#F0FDFA' : '#FFFFFF',
                  borderRadius: '12px',
                  padding: '0.75rem',
                  cursor: opt.available ? 'pointer' : 'not-allowed',
                  opacity: opt.available ? 1 : 0.72,
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem', width: '100%' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, fontSize: '0.85rem', color: '#0F172A' }}>
                    <Icon size={15} color={isSelected ? '#0F766E' : '#475569'} />
                    {meta.label}
                  </span>
                  {activeEst.recommendedMode === opt.mode && (
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, background: '#CCFBF1', color: '#0F766E', padding: '0.12rem 0.45rem', borderRadius: '999px' }}>
                      Best Fit
                    </span>
                  )}
                </div>
                {opt.available ? (
                  <>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0F766E', fontVariantNumeric: 'tabular-nums' }}>
                      {formatCostRange(opt.estimatedMin, opt.estimatedMax, currCode)}
                    </div>
                    <div style={{ fontSize: '0.73rem', color: '#64748B', marginTop: '0.2rem' }}>{opt.notes}</div>
                  </>
                ) : (
                  <div style={{ fontSize: '0.74rem', color: '#B42318', lineHeight: 1.35 }}>
                    {opt.availabilityStatus === 'connecting_required'
                      ? `Connecting travel required — ${opt.reason || 'not a direct single-leg service.'}`
                      : (opt.reason || 'Not supported on this route')}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Optional Live Flight Discovery + External Search Links */}
      {source && (
        <div style={{ marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid #E2E8F0', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
          {activeEst?.options?.some((o) => o.mode === 'flight' && o.available) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <input
                type="text"
                aria-label="Origin Airport IATA"
                placeholder="Origin IATA (e.g. HYD)"
                maxLength={3}
                value={originIata}
                onChange={(e) => setOriginIata(e.target.value.toUpperCase())}
                style={{ width: '130px', padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem', textTransform: 'uppercase' }}
              />
              <input
                type="text"
                aria-label="Destination Airport IATA"
                placeholder="Dest IATA (e.g. GOI)"
                maxLength={3}
                value={destIata}
                onChange={(e) => setDestIata(e.target.value.toUpperCase())}
                style={{ width: '130px', padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem', textTransform: 'uppercase' }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={loadingFlights || !/^[A-Z]{3}$/.test(originIata) || !/^[A-Z]{3}$/.test(destIata) || originIata === destIata}
                onClick={handleSearchFlights}
                style={{ width: 'auto', padding: '0.4rem 0.85rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Search size={14} />
                <span>{loadingFlights ? 'Searching...' : 'Search Live Flights'}</span>
              </button>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {links.googleFlights && (
              <a href={links.googleFlights} target="_blank" rel="noopener noreferrer" className="btn btn-secondary" style={{ width: 'auto', padding: '0.38rem 0.75rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'none' }}>
                Google Flights <ExternalLink size={12} />
              </a>
            )}
            {(links.irctc || routeCheck?.supported) && (
              <a href={links.irctc || 'https://www.irctc.co.in/nget/train-search'} target="_blank" rel="noopener noreferrer" className="btn btn-secondary" style={{ width: 'auto', padding: '0.38rem 0.75rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'none' }}>
                IRCTC Trains <ExternalLink size={12} />
              </a>
            )}
            {(links.redBus || routeCheck?.supported) && (
              <a href={links.redBus || 'https://www.redbus.in/'} target="_blank" rel="noopener noreferrer" className="btn btn-secondary" style={{ width: 'auto', padding: '0.38rem 0.75rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'none' }}>
                redBus <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>
      )}

      {flightError && (
        <div style={{ marginTop: '0.65rem', fontSize: '0.8rem', color: '#B42318' }}>{flightError}</div>
      )}

      {flightResults && (
        <div style={{ marginTop: '0.75rem', padding: '0.75rem', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '0.82rem' }}>
          {flightResults.fallbackOnly ? (
            <div style={{ color: '#475569' }}>
              {flightResults.message}{' '}
              {flightResults.externalSearchUrl && (
                <a href={flightResults.externalSearchUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#0F766E', fontWeight: 600 }}>
                  Open Google Flights →
                </a>
              )}
            </div>
          ) : (
            <div>
              <strong>Live Flight Discovery ({flightResults.provider}):</strong>{' '}
              {(flightResults.best_flights?.length || 0) + (flightResults.other_flights?.length || 0)} option(s) returned.
            </div>
          )}
        </div>
      )}

      {/* Transportation Scope & Estimation Disclaimers */}
      <div style={{ marginTop: '0.85rem', padding: '0.65rem 0.85rem', borderRadius: '10px', background: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E', fontSize: '0.78rem', display: 'flex', alignItems: 'flex-start', gap: '0.45rem' }}>
        <Info size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          Intercity estimates and external links are for planning discovery only—not confirmed schedules or live booking fares.
          Intercity travel time is not automatically deducted from sightseeing days.
          {activeEst?.status === 'self_arranged_prepaid_zero'
            ? ' Confirmed prepaid / externally covered journey with zero additional intercity cost.'
            : includeIntercityInBudget && activeEst?.status === 'estimated'
            ? ' Complete journey budgeting active: the upper-bound intercity estimate is reserved within your total budget ceiling.'
            : !includeIntercityInBudget && activeEst?.status === 'estimated'
            ? ' Destination-only budgeting active: intercity expenses are estimated separately and excluded from the destination budget ceiling.'
            : ''}
          {activeEst?.currencyNote ? ` ${activeEst.currencyNote}` : ''}
        </div>
      </div>
    </section>
  );
};

export default TransportOptionsPanel;

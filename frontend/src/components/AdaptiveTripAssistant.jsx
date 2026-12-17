import React, { useState } from 'react';
import {
  CloudRain, ShieldCheck, CheckCircle2, XCircle, RefreshCw, History, FlaskConical, AlertTriangle
} from 'lucide-react';
import {
  toggleCompletedDayAPI,
  runAdaptiveCheckAPI,
  approveAdaptiveProposalAPI,
  rejectAdaptiveProposalAPI
} from '../services/api';
import { formatCurrency } from '../utils/budgetFormatters';

const AdaptiveTripAssistant = ({ trip, token, onTripUpdated }) => {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [simType, setSimType] = useState('heavy_rain');
  const [simDay, setSimDay] = useState(2);
  const [reportType, setReportType] = useState('attraction_closure');
  const [reportTarget, setReportTarget] = useState('');

  if (!trip || !trip._id) return null;

  const completedDays = Array.isArray(trip.completedDays) ? trip.completedDays : [];
  const proposals = Array.isArray(trip.adaptiveProposals) ? trip.adaptiveProposals : [];
  const pendingProposal = proposals.find((p) => p.status === 'pending') || null;
  const history = Array.isArray(trip.adaptiveRevisionHistory) ? trip.adaptiveRevisionHistory : [];
  const curr = trip.estimatedCost?.currency || 'INR';

  const handleToggleDay = async (dayNum) => {
    setBusy(`day-${dayNum}`);
    setError(null);
    try {
      const isDone = completedDays.includes(dayNum);
      const res = await toggleCompletedDayAPI(trip._id, dayNum, !isDone, token);
      if (res?.data && onTripUpdated) onTripUpdated(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const handleCheck = async ({ simulation = null, userReportedDisruption = null } = {}) => {
    setBusy(simulation ? 'sim' : userReportedDisruption ? 'report' : 'live');
    setError(null);
    setInfo(null);
    try {
      const res = await runAdaptiveCheckAPI(trip._id, { simulation, userReportedDisruption, refreshWeather: true }, token);
      if (res?.data?.trip && onTripUpdated) onTripUpdated(res.data.trip);
      if (!res?.data?.hasDisruption) {
        setInfo('No active weather or disruption triggers found for upcoming days.');
      } else if (res?.data?.message && !res?.data?.proposal) {
        setInfo(res.data.message);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const handleApprove = async (proposalId) => {
    setBusy('approve');
    setError(null);
    try {
      const res = await approveAdaptiveProposalAPI(trip._id, proposalId, token);
      if (res?.data && onTripUpdated) onTripUpdated(res.data);
      setInfo('Proposal approved and applied with authoritative budget recalculation.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const handleReject = async (proposalId) => {
    setBusy('reject');
    setError(null);
    try {
      const res = await rejectAdaptiveProposalAPI(trip._id, proposalId, token);
      if (res?.data && onTripUpdated) onTripUpdated(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      id="adaptive-trip-assistant"
      style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '1.25rem',
        marginTop: '1.25rem',
        marginBottom: '1.25rem',
        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.9rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#E0F2FE', color: '#0284C7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CloudRain size={19} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0F172A' }}>Adaptive Trip Assistant</h3>
            <div style={{ fontSize: '0.8rem', color: '#475569' }}>
              Version v{trip.itineraryVersion || 1} • Completed days remain locked during replanning
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => handleCheck()}
          disabled={Boolean(busy)}
          style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.45rem 0.85rem', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
        >
          <RefreshCw size={14} /> {busy === 'live' ? 'Checking...' : 'Check Live Weather'}
        </button>
      </div>

      {trip.dateMode !== 'exact' && (
        <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E', borderRadius: '10px', padding: '0.55rem 0.8rem', fontSize: '0.8rem', marginBottom: '0.85rem' }}>
          Live 5-day weather disruption forecasts are unavailable when travel dates are undecided or month-only. You can still report local closures or test weather-simulation scenarios below.
        </div>
      )}

      {/* Day Progress Lock Controls */}
      <div style={{ marginBottom: '0.9rem' }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '0.4rem' }}>
          Trip Progress (Click to mark completed &amp; lock):
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
          {(trip.itinerary || []).map((d) => {
            const done = completedDays.includes(d.day);
            return (
              <button
                key={d.day}
                type="button"
                onClick={() => handleToggleDay(d.day)}
                disabled={busy === `day-${d.day}`}
                style={{
                  padding: '0.3rem 0.7rem', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                  border: done ? '1px solid #10B981' : '1px solid #CBD5E1',
                  background: done ? '#ECFDF5' : '#F8FAFC',
                  color: done ? '#065F46' : '#334155',
                  display: 'inline-flex', alignItems: 'center', gap: '0.3rem'
                }}
              >
                {done && <ShieldCheck size={13} />} Day {d.day} {done ? '(Completed)' : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* User Report & Demonstration Simulation Controls */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.75rem', marginBottom: '0.9rem' }}>
        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <AlertTriangle size={14} color="#D97706" /> Report Real Disruption
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <select value={reportType} onChange={(e) => setReportType(e.target.value)} style={{ padding: '0.35rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.78rem' }}>
              <option value="attraction_closure">Attraction Closure</option>
              <option value="road_closure">Road Closure</option>
              <option value="transport_disruption">Transport Disruption</option>
            </select>
            <input placeholder="Attraction/area (optional)" value={reportTarget} onChange={(e) => setReportTarget(e.target.value)} style={{ flex: 1, minWidth: '120px', padding: '0.35rem 0.5rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.78rem' }} />
            <button type="button" onClick={() => handleCheck({ userReportedDisruption: { type: reportType, day: simDay, targetAttraction: reportTarget || null } })} disabled={Boolean(busy)} style={{ background: '#D97706', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.35rem 0.7rem', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
              Report
            </button>
          </div>
        </div>

        <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '10px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#92400E', marginBottom: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <FlaskConical size={14} /> Demonstration Simulation (Not Live Data)
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <select value={simType} onChange={(e) => setSimType(e.target.value)} style={{ padding: '0.35rem', borderRadius: '8px', border: '1px solid #FCD34D', fontSize: '0.78rem' }}>
              <option value="heavy_rain">Simulated Heavy Rain</option>
              <option value="snowfall">Simulated Snowfall</option>
              <option value="attraction_closure">Simulated Attraction Closure</option>
              <option value="road_closure">Simulated Road Closure</option>
            </select>
            <input type="number" min={1} max={trip.duration || 14} value={simDay} onChange={(e) => setSimDay(Number(e.target.value))} style={{ width: '56px', padding: '0.35rem', borderRadius: '8px', border: '1px solid #FCD34D', fontSize: '0.78rem' }} title="Day" />
            <button type="button" onClick={() => handleCheck({ simulation: { type: simType, day: simDay } })} disabled={Boolean(busy)} style={{ background: '#92400E', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.35rem 0.7rem', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
              Simulate
            </button>
          </div>
        </div>
      </div>

      {error && <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', padding: '0.55rem 0.75rem', borderRadius: '8px', fontSize: '0.8rem', marginBottom: '0.75rem' }}>{error}</div>}
      {info && <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', padding: '0.55rem 0.75rem', borderRadius: '8px', fontSize: '0.8rem', marginBottom: '0.75rem' }}>{info}</div>}

      {/* Pending Proposal Comparison */}
      {pendingProposal && (
        <div style={{ background: '#F0FDFA', border: '1px solid #99F6E4', borderRadius: '12px', padding: '0.95rem', marginBottom: '0.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
            <strong style={{ fontSize: '0.92rem', color: '#0F172A' }}>
              Pending Revision Proposal {pendingProposal.isSimulated ? '(Demonstration Simulation)' : ''}
            </strong>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: pendingProposal.budgetImpact?.withinMaxBudget ? '#065F46' : '#B91C1C' }}>
              {formatCurrency(pendingProposal.budgetImpact?.previousTotal, curr)} → {formatCurrency(pendingProposal.budgetImpact?.proposedTotal, curr)}
            </span>
          </div>
          <p style={{ margin: '0 0 0.6rem', fontSize: '0.82rem', color: '#334155' }}>{pendingProposal.explanation}</p>
          <div style={{ display: 'grid', gap: '0.4rem', marginBottom: '0.75rem' }}>
            {pendingProposal.affectedActivities?.map((a, idx) => (
              <div key={idx} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '8px', padding: '0.5rem 0.65rem', fontSize: '0.79rem' }}>
                <strong>Day {a.day} ({a.time}):</strong> <span style={{ textDecoration: 'line-through', color: '#64748B' }}>{a.originalTitle}</span> → <strong style={{ color: '#0F766E' }}>{a.proposedTitle}</strong>
                <div style={{ color: '#475569', marginTop: '0.15rem' }}>Exposure: {a.exposure} • {a.reason}</div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" onClick={() => handleApprove(pendingProposal.proposalId)} disabled={Boolean(busy)} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.45rem 0.85rem', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <CheckCircle2 size={14} /> {busy === 'approve' ? 'Applying...' : 'Approve & Apply'}
            </button>
            <button type="button" onClick={() => handleReject(pendingProposal.proposalId)} disabled={Boolean(busy)} style={{ background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', borderRadius: '8px', padding: '0.45rem 0.85rem', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <XCircle size={14} /> Reject
            </button>
          </div>
        </div>
      )}

      {/* Revision History */}
      {history.length > 0 && (
        <div style={{ fontSize: '0.78rem', color: '#475569' }}>
          <div style={{ fontWeight: 700, marginBottom: '0.3rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <History size={13} /> Adaptive Revision History ({history.length})
          </div>
          {history.slice(-3).reverse().map((h, i) => (
            <div key={i} style={{ padding: '0.2rem 0' }}>
              • v{h.fromVersion} → v{h.toVersion} ({h.disruptionSource}): {h.explanation}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AdaptiveTripAssistant;

import React, { useState } from 'react';
import { Users, GitBranch, AlertTriangle, CheckCircle2, XCircle, Sparkles, Clock } from 'lucide-react';
import {
  submitChangeRequestAPI,
  updateChangeRequestAPI,
  withdrawChangeRequestAPI,
  suggestDaySubgroupsAPI,
  respondSubgroupPlanAPI,
  approveSubgroupPlanAPI,
  proposeGroupAdaptiveAPI,
  approveGroupAdaptiveAPI,
  rejectGroupAdaptiveAPI
} from '../services/api';
import { formatCurrency } from '../utils/budgetFormatters';

const REQUEST_TYPE_OPTIONS = [
  { value: 'interested', label: 'Interested' },
  { value: 'not_interested', label: 'Not interested' },
  { value: 'request_alternative', label: 'Request alternative' },
  { value: 'prefer_rest', label: 'Prefer rest' },
  { value: 'different_pace', label: 'Prefer different pace' },
  { value: 'accessibility', label: 'Accessibility alternative' }
];

const INTEREST_CHIPS = ['Beaches', 'Heritage', 'Photography', 'Adventure', 'Relaxation', 'Food', 'Nature', 'Culture'];

const GroupSubgroupPanel = ({ groupTrip, itinerary = [], currentUserId, isOrganizer, token, onGroupUpdated }) => {
  const [targetDay, setTargetDay] = useState(2);
  const [targetActivityKey, setTargetActivityKey] = useState('');
  const [requestType, setRequestType] = useState('request_alternative');
  const [preferredInterests, setPreferredInterests] = useState([]);
  const [preferredPace, setPreferredPace] = useState('');
  const [reason, setReason] = useState('');
  const [maxAdditionalExpense, setMaxAdditionalExpense] = useState('');
  const [editingRequestId, setEditingRequestId] = useState(null);
  const [disruptionSummary, setDisruptionSummary] = useState('');
  const [viewMode, setViewMode] = useState('group');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!groupTrip) return null;
  const duration = Math.max(Number(groupTrip.duration) || 3, 1);
  const currency = groupTrip.currency || 'INR';
  const completedSet = new Set((groupTrip.completedDays || []).map(Number));
  const pendingRequests = (groupTrip.changeRequests || []).filter((r) => r.status === 'pending');
  const subgroupPlans = Array.isArray(groupTrip.subgroupPlans) ? groupTrip.subgroupPlans : [];
  const adaptiveProposals = Array.isArray(groupTrip.adaptiveProposals) ? groupTrip.adaptiveProposals : [];
  const revisionHistory = Array.isArray(groupTrip.adaptiveRevisionHistory) ? groupTrip.adaptiveRevisionHistory : [];

  const runAction = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      if (res?.data && onGroupUpdated) onGroupUpdated(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const dayPlanForSelect = (Array.isArray(itinerary) ? itinerary : []).find((d) => Number(d.day) === Number(targetDay));
  const dayActivities = Array.isArray(dayPlanForSelect?.activities) ? dayPlanForSelect.activities : [];

  const handleSubmitRequest = (e) => {
    e.preventDefault();
    runAction(async () => {
      const selectedAct = dayActivities.find((a, idx) => (a.id || String(idx)) === targetActivityKey) || null;
      const payload = {
        targetDay: Number(targetDay),
        targetActivityId: selectedAct?.id || null,
        targetActivityTitle: selectedAct?.title || '',
        requestType,
        preferredInterests,
        preferredPace: preferredPace || null,
        reason: reason.trim(),
        maxAdditionalExpense: maxAdditionalExpense ? Number(maxAdditionalExpense) : 0
      };
      const res = editingRequestId
        ? await updateChangeRequestAPI(groupTrip._id, editingRequestId, payload, token)
        : await submitChangeRequestAPI(groupTrip._id, payload, token);
      setReason('');
      setMaxAdditionalExpense('');
      setTargetActivityKey('');
      setPreferredInterests([]);
      setEditingRequestId(null);
      return res;
    });
  };

  return (
    <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '16px', padding: '1.25rem', marginBottom: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.85rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ background: '#F0FDFA', color: '#0F766E', padding: '0.4rem', borderRadius: '10px', display: 'inline-flex' }}>
            <GitBranch size={18} />
          </span>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: '#0F172A' }}>
              Change Requests, Subgroups &amp; Group Adaptive Revisions
            </h3>
            <div style={{ fontSize: '0.78rem', color: '#64748B' }}>
              Itinerary Version v{groupTrip.itineraryVersion || 1} • Deterministic preference-aware splitting &amp; cap-checked reconciliation
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <button type="button" onClick={() => setViewMode('group')} style={{ padding: '0.3rem 0.65rem', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer', border: '1px solid #CBD5E1', background: viewMode === 'group' ? '#0F766E' : '#F8FAFC', color: viewMode === 'group' ? '#fff' : '#334155' }}>
            Entire Group
          </button>
          <button type="button" onClick={() => setViewMode('mine')} style={{ padding: '0.3rem 0.65rem', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer', border: '1px solid #CBD5E1', background: viewMode === 'mine' ? '#0F766E' : '#F8FAFC', color: viewMode === 'mine' ? '#fff' : '#334155' }}>
            My Subgroup
          </button>
        </div>
      </div>

      {error && (
        <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', padding: '0.55rem 0.75rem', borderRadius: '10px', fontSize: '0.8rem', marginBottom: '0.8rem' }}>
          {error}
        </div>
      )}

      {/* 1. Member Change Requests */}
      <form onSubmit={handleSubmitRequest} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.85rem', marginBottom: '0.9rem' }}>
        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0F172A', marginBottom: '0.5rem' }}>
          {editingRequestId ? 'Edit Pending Change Request' : 'Submit Day / Activity Change Request'}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem', marginBottom: '0.5rem' }}>
          <select value={targetDay} onChange={(e) => { setTargetDay(Number(e.target.value)); setTargetActivityKey(''); }} style={{ minWidth: 0, padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}>
            {Array.from({ length: duration }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d} disabled={completedSet.has(d)}>
                Day {d} {completedSet.has(d) ? '(Completed)' : ''}
              </option>
            ))}
          </select>
          <select value={targetActivityKey} onChange={(e) => setTargetActivityKey(e.target.value)} style={{ minWidth: 0, padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}>
            <option value="">Whole Day {targetDay}</option>
            {dayActivities.map((a, idx) => (
              <option key={a.id || idx} value={a.id || String(idx)}>
                [{a.time}] {a.title}
              </option>
            ))}
          </select>
          <select value={requestType} onChange={(e) => setRequestType(e.target.value)} style={{ minWidth: 0, padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}>
            {REQUEST_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <select value={preferredPace} onChange={(e) => setPreferredPace(e.target.value)} style={{ minWidth: 0, padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}>
            <option value="">Any pace</option>
            <option value="relaxed">Relaxed</option>
            <option value="balanced">Balanced</option>
            <option value="active">Active</option>
          </select>
          <input type="number" min="0" placeholder={`Extra cap (${currency})`} value={maxAdditionalExpense} onChange={(e) => setMaxAdditionalExpense(e.target.value)} style={{ minWidth: 0, padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }} />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center', marginBottom: '0.5rem' }}>
          <span style={{ fontSize: '0.74rem', fontWeight: 600, color: '#475569' }}>Preferred interests:</span>
          {INTEREST_CHIPS.map((tag) => {
            const active = preferredInterests.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setPreferredInterests((prev) => active ? prev.filter((x) => x !== tag) : [...prev, tag])}
                style={{
                  padding: '0.16rem 0.5rem', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer',
                  border: active ? '1px solid #0F766E' : '1px solid #CBD5E1',
                  background: active ? '#0F766E' : '#fff',
                  color: active ? '#fff' : '#334155'
                }}
              >
                {tag}
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <input placeholder="Optional reason (e.g., prefer quiet museum or step-free access)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ flex: 1, minWidth: '180px', padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }} />
          <button type="submit" disabled={busy || completedSet.has(Number(targetDay))} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.42rem 0.85rem', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
            {editingRequestId ? 'Update Request' : 'Submit Request'}
          </button>
          {editingRequestId && (
            <button type="button" onClick={() => { setEditingRequestId(null); setReason(''); setPreferredInterests([]); }} style={{ background: '#fff', color: '#334155', border: '1px solid #CBD5E1', borderRadius: '8px', padding: '0.42rem 0.7rem', fontSize: '0.8rem', cursor: 'pointer' }}>
              Cancel Edit
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => runAction(() => suggestDaySubgroupsAPI(groupTrip._id, Number(targetDay), token))} style={{ background: '#ECFDF5', color: '#0F766E', border: '1px solid #A7F3D0', borderRadius: '8px', padding: '0.42rem 0.85rem', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <Sparkles size={13} /> Suggest Day {targetDay} Subgroups
          </button>
        </div>

        {pendingRequests.length > 0 && (
          <div style={{ marginTop: '0.65rem', display: 'grid', gap: '0.35rem' }}>
            {pendingRequests.map((r) => (
              <div key={r.id} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '0.4rem 0.65rem', fontSize: '0.77rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span>
                  <strong>{r.userName}</strong> • Day {r.targetDay}{r.targetActivityTitle ? ` (${r.targetActivityTitle})` : ''} • <span style={{ color: '#0F766E', fontWeight: 600 }}>{r.requestType.replace(/_/g, ' ')}</span>
                  {r.reason ? ` — "${r.reason}"` : ''}
                </span>
                {currentUserId && String(r.user) === String(currentUserId) && (
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditingRequestId(r.id);
                        setTargetDay(r.targetDay);
                        setRequestType(r.requestType);
                        setPreferredPace(r.preferredPace || '');
                        setPreferredInterests(r.preferredInterests || []);
                        setReason(r.reason || '');
                        setMaxAdditionalExpense(r.maxAdditionalExpense ? String(r.maxAdditionalExpense) : '');
                      }}
                      style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', color: '#334155', borderRadius: '6px', padding: '0.18rem 0.5rem', fontSize: '0.72rem', cursor: 'pointer' }}
                    >
                      Edit
                    </button>
                    <button type="button" disabled={busy} onClick={() => runAction(() => withdrawChangeRequestAPI(groupTrip._id, r.id, token))} style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', borderRadius: '6px', padding: '0.18rem 0.5rem', fontSize: '0.72rem', cursor: 'pointer' }}>
                      Withdraw
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </form>

      {/* 2. Subgroup Plans & Reconciliation */}
      {subgroupPlans.map((plan) => {
        const visibleSubgroups = viewMode === 'mine' && currentUserId
          ? (plan.subgroups || []).filter((sg) => (sg.memberIds || []).includes(String(currentUserId)))
          : (plan.subgroups || []);
        const rec = plan.reconciliation;
        return (
          <div key={plan.id} style={{ border: '1px solid #CBD5E1', borderRadius: '12px', padding: '0.9rem', marginBottom: '0.85rem', background: '#FFFFFF' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
              <div>
                <strong style={{ fontSize: '0.92rem', color: '#0F172A' }}>
                  Day {plan.day} — {plan.intervalLabel} ({(plan.status || 'suggested').toUpperCase()})
                </strong>
                <div style={{ fontSize: '0.75rem', color: '#475569' }}>
                  Regroup at <strong>{plan.regroupLocation}</strong> by <strong>{plan.regroupTime}</strong>
                </div>
              </div>
              {isOrganizer && plan.status !== 'approved' && (
                <button type="button" disabled={busy || rec?.allWithinCap === false} onClick={() => runAction(() => approveSubgroupPlanAPI(groupTrip._id, plan.id, token))} style={{ background: rec?.allWithinCap === false ? '#CBD5E1' : '#0F766E', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.35rem 0.8rem', fontSize: '0.78rem', fontWeight: 700, cursor: rec?.allWithinCap === false ? 'not-allowed' : 'pointer' }}>
                  Approve Subgroup Plan
                </button>
              )}
            </div>

            {Array.isArray(plan.commonBefore) && plan.commonBefore.length > 0 && (
              <div style={{ fontSize: '0.77rem', color: '#334155', background: '#F8FAFC', borderRadius: '8px', padding: '0.45rem 0.65rem', marginBottom: '0.55rem' }}>
                <strong>Common Morning Plan:</strong> {plan.commonBefore.map((a) => a.title).join(' • ')}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.65rem', marginBottom: '0.65rem' }}>
              {visibleSubgroups.map((sg) => {
                const isMine = currentUserId && (sg.memberIds || []).includes(String(currentUserId));
                const myResp = (sg.memberResponses || []).find((r) => String(r.user) === String(currentUserId));
                return (
                  <div key={sg.subgroupId} style={{ background: isMine ? '#F0FDFA' : '#F8FAFC', border: `1px solid ${isMine ? '#99F6E4' : '#E2E8F0'}`, borderRadius: '10px', padding: '0.7rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.84rem', color: '#0F172A', marginBottom: '0.2rem' }}>{sg.label}</div>
                    <div style={{ fontSize: '0.74rem', color: '#475569', marginBottom: '0.35rem' }}>
                      <Users size={12} style={{ verticalAlign: 'middle' }} /> {(sg.memberNames || []).join(', ')}
                    </div>
                    {(sg.activities || []).map((a) => (
                      <div key={a.id} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: '6px', padding: '0.35rem 0.5rem', fontSize: '0.76rem', marginBottom: '0.3rem' }}>
                        <strong>{a.title}</strong> ({a.estimatedCost || 'Free'})
                        <div style={{ color: '#64748B', fontSize: '0.72rem' }}>{a.location}</div>
                      </div>
                    ))}
                    <div style={{ fontSize: '0.72rem', color: '#64748B', marginTop: '0.25rem' }}>
                      {sg.transportMode} • Share: <strong>{formatCurrency(sg.perMemberShare || 0, currency)}/person</strong>
                    </div>
                    {isMine && myResp && (
                      <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.45rem' }}>
                        <span style={{ fontSize: '0.71rem', fontWeight: 700, color: '#0F766E' }}>Your status: {myResp.status}</span>
                        <button type="button" disabled={busy} onClick={() => runAction(() => respondSubgroupPlanAPI(groupTrip._id, plan.id, 'accepted', token))} style={{ fontSize: '0.71rem', padding: '0.15rem 0.45rem', borderRadius: '6px', border: '1px solid #A7F3D0', background: '#ECFDF5', color: '#065F46', cursor: 'pointer' }}>Accept</button>
                        <button type="button" disabled={busy} onClick={() => runAction(() => respondSubgroupPlanAPI(groupTrip._id, plan.id, 'declined', token))} style={{ fontSize: '0.71rem', padding: '0.15rem 0.45rem', borderRadius: '6px', border: '1px solid #FECACA', background: '#FEF2F2', color: '#991B1B', cursor: 'pointer' }}>Decline</button>
                        <button type="button" disabled={busy} onClick={() => runAction(() => respondSubgroupPlanAPI(groupTrip._id, plan.id, 'solo', token))} style={{ fontSize: '0.71rem', padding: '0.15rem 0.45rem', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#fff', color: '#334155', cursor: 'pointer' }}>Solo Opt-in</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {rec && Array.isArray(rec.memberTotals) && (
              <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '0.6rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.77rem', fontWeight: 700, marginBottom: '0.35rem', color: '#0F172A' }}>
                  <span>Authoritative Member Reconciliation (Group Total: {formatCurrency(rec.groupTotal, currency)})</span>
                  <span style={{ color: rec.allWithinCap ? '#065F46' : '#991B1B' }}>
                    {rec.allWithinCap ? 'All members within cap' : 'Cap violation blocks approval'}
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.35rem' }}>
                  {rec.memberTotals.map((mt) => (
                    <div key={mt.userId} style={{ background: '#fff', border: `1px solid ${mt.withinCap ? '#E2E8F0' : '#FECACA'}`, borderRadius: '6px', padding: '0.35rem 0.5rem', fontSize: '0.73rem' }}>
                      <strong>{mt.name}</strong>: <strong>{formatCurrency(mt.total, currency)}</strong>
                      <div style={{ color: '#64748B' }}>
                        Shared {formatCurrency(mt.sharedCost, currency)} + Subgroup {formatCurrency(mt.subgroupCost, currency)} + Misc {formatCurrency(mt.miscCost, currency)}
                      </div>
                      {mt.budgetCap && (
                        <div style={{ color: mt.withinCap ? '#065F46' : '#991B1B', fontWeight: 600 }}>
                          Cap: {formatCurrency(mt.budgetCap, currency)} ({mt.withinCap ? `${formatCurrency(mt.remainingBudget, currency)} left` : 'Exceeds cap'})
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* 3. Group Adaptive Revisions */}
      <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.85rem' }}>
        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0F172A', marginBottom: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <AlertTriangle size={15} color="#D97706" /> Group Adaptive Replanning (Preserves Unaffected IDs &amp; Votes)
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
          <input placeholder={`Report disruption for Day ${targetDay} (e.g., rain, attraction closed, fatigue)`} value={disruptionSummary} onChange={(e) => setDisruptionSummary(e.target.value)} style={{ flex: 1, minWidth: '220px', padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }} />
          <button type="button" disabled={busy || !disruptionSummary.trim()} onClick={() => runAction(async () => { const r = await proposeGroupAdaptiveAPI(groupTrip._id, { affectedDays: [Number(targetDay)], disruptionSummary: disruptionSummary.trim() }, token); setDisruptionSummary(''); return r; })} style={{ background: '#D97706', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.4rem 0.85rem', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
            Propose Adaptive Revision
          </button>
        </div>

        {adaptiveProposals.filter((p) => p.status === 'pending').map((p) => (
          <div key={p.proposalId} style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '8px', padding: '0.6rem 0.75rem', fontSize: '0.78rem', marginBottom: '0.45rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div>
              <strong>Pending Revision (v{p.baseItineraryVersion}):</strong> {p.disruptionSummary} • Days: {(p.affectedDays || []).join(', ')}
              {p.votesInvalidatedActivityIds?.length > 0 && (
                <span style={{ color: '#92400E', marginLeft: '0.4rem' }}>({p.votesInvalidatedActivityIds.length} changed-activity votes will reset)</span>
              )}
            </div>
            {isOrganizer && (
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                <button type="button" disabled={busy} onClick={() => runAction(() => approveGroupAdaptiveAPI(groupTrip._id, p.proposalId, token))} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '6px', padding: '0.25rem 0.6rem', fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                  <CheckCircle2 size={12} /> Approve
                </button>
                <button type="button" disabled={busy} onClick={() => runAction(() => rejectGroupAdaptiveAPI(groupTrip._id, p.proposalId, token))} style={{ background: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA', borderRadius: '6px', padding: '0.25rem 0.6rem', fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                  <XCircle size={12} /> Reject
                </button>
              </div>
            )}
          </div>
        ))}

        {revisionHistory.length > 0 && (
          <div style={{ fontSize: '0.74rem', color: '#475569', marginTop: '0.4rem', display: 'grid', gap: '0.2rem' }}>
            {revisionHistory.slice(0, 3).map((h) => (
              <div key={h.revisionId} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <Clock size={12} /> v{h.fromVersion} → v{h.toVersion}: {h.disruptionSummary}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default GroupSubgroupPanel;

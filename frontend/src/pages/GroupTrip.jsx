import React, { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  Users, Plus, KeyRound, Sparkles, ThumbsUp, ThumbsDown, Scale, ShieldAlert,
  CheckCircle2, AlertTriangle, Trash2, LogOut, Compass, Loader2, MapPin
} from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { LanguageContext } from '../context/LanguageContext';
import LanguageSelector from '../components/LanguageSelector';
import ProfileMenu from '../components/ProfileMenu';
import {
  listGroupTripsAPI,
  createGroupTripAPI,
  joinGroupTripAPI,
  updateGroupPreferencesAPI,
  generateGroupProposalsAPI,
  voteGroupProposalAPI,
  mediateGroupAPI,
  finalizeGroupTripAPI,
  leaveGroupTripAPI,
  deleteGroupTripAPI
} from '../services/api';
import { formatCurrency } from '../utils/budgetFormatters';
import SafetyLocalPulse from '../components/SafetyLocalPulse';

const SOCKET_URL = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '')
  : 'http://localhost:5000';

const DIETARY_OPTIONS = ['vegetarian', 'vegan', 'halal', 'kosher', 'gluten-free', 'dairy-free', 'nut-free', 'jain'];

const GroupTrip = () => {
  const { user, token, logout } = useContext(AuthContext);
  const { t } = useContext(LanguageContext);
  const [groups, setGroups] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(null);
  const [error, setError] = useState(null);
  const [activeProposalKey, setActiveProposalKey] = useState('recommended');
  const [socketClient, setSocketClient] = useState(null);

  // Create & Join forms
  const [createForm, setCreateForm] = useState({
    name: '', source: '', destination: '', duration: 4, budget: 'moderate',
    currency: 'INR', memberLimit: 6, includeIntercityInBudget: false
  });
  const [inviteCodeInput, setInviteCodeInput] = useState('');

  // Member preference editor
  const [prefForm, setPrefForm] = useState({
    budgetCap: '', pace: 'balanced', mustVisitText: '', interestsText: '', dietaryNeeds: []
  });

  const loadGroups = async () => {
    try {
      setLoading(true);
      const res = await listGroupTripsAPI(token);
      setGroups(res.data || []);
      if (selectedGroup) {
        const refreshed = (res.data || []).find((g) => g._id === selectedGroup._id);
        if (refreshed) setSelectedGroup(refreshed);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadGroups();
  }, [token]);

  // Real-time Socket.IO room synchronization
  useEffect(() => {
    if (!token || !selectedGroup?._id) return;
    const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });
    setSocketClient(socket);
    const gid = selectedGroup._id;
    socket.emit('group-trip:join', gid, () => {});
    socket.on('group-trip:updated', (payload) => {
      if (payload?.group?._id === gid) {
        setSelectedGroup(payload.group);
        setGroups((prev) => prev.map((g) => (g._id === gid ? payload.group : g)));
      }
    });
    socket.on('group-trip:safety-alert', (alert) => {
      setSelectedGroup((prev) =>
        prev && prev._id === gid
          ? { ...prev, safetyAlerts: [alert, ...(prev.safetyAlerts || [])].slice(0, 50) }
          : prev
      );
    });
    return () => {
      socket.emit('group-trip:leave', gid);
      socket.disconnect();
      setSocketClient(null);
    };
  }, [token, selectedGroup?._id]);

  // Sync preference form with current member
  useEffect(() => {
    if (!selectedGroup || !user) return;
    const me = selectedGroup.members?.find((m) => String(m.user) === String(user._id || user.id));
    if (me?.preferences) {
      setPrefForm({
        budgetCap: me.preferences.budgetCap || '',
        pace: me.preferences.pace || 'balanced',
        mustVisitText: (me.preferences.mustVisit || []).join(', '),
        interestsText: (me.preferences.interests || []).join(', '),
        dietaryNeeds: me.preferences.dietaryNeeds || []
      });
    }
  }, [selectedGroup?._id, user]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setBusyAction('create');
    setError(null);
    try {
      const res = await createGroupTripAPI(createForm, token);
      setGroups((prev) => [res.data, ...prev]);
      setSelectedGroup(res.data);
      setCreateForm({ ...createForm, name: '', destination: '', source: '' });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    setBusyAction('join');
    setError(null);
    try {
      const res = await joinGroupTripAPI(inviteCodeInput, token);
      setSelectedGroup(res.data);
      setInviteCodeInput('');
      await loadGroups();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePrefs = async (e) => {
    e.preventDefault();
    if (!selectedGroup) return;
    setBusyAction('prefs');
    setError(null);
    try {
      const res = await updateGroupPreferencesAPI(
        selectedGroup._id,
        {
          budgetCap: prefForm.budgetCap === '' ? null : Number(prefForm.budgetCap),
          pace: prefForm.pace,
          mustVisit: prefForm.mustVisitText.split(',').map((s) => s.trim()).filter(Boolean),
          interests: prefForm.interestsText.split(',').map((s) => s.trim()).filter(Boolean),
          dietaryNeeds: prefForm.dietaryNeeds
        },
        token
      );
      setSelectedGroup(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerate = async () => {
    if (!selectedGroup) return;
    setBusyAction('generate');
    setError(null);
    try {
      const res = await generateGroupProposalsAPI(selectedGroup._id, token);
      setSelectedGroup(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleVote = async (proposalKey, vote) => {
    if (!selectedGroup) return;
    setBusyAction(`vote-${proposalKey}`);
    try {
      const res = await voteGroupProposalAPI(selectedGroup._id, { proposalKey, vote }, token);
      setSelectedGroup(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleMediate = async () => {
    if (!selectedGroup) return;
    setBusyAction('mediate');
    try {
      const res = await mediateGroupAPI(selectedGroup._id, { proposalKey: activeProposalKey }, token);
      setSelectedGroup(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleFinalize = async () => {
    if (!selectedGroup) return;
    setBusyAction('finalize');
    setError(null);
    try {
      const res = await finalizeGroupTripAPI(selectedGroup._id, { proposalKey: activeProposalKey }, token);
      setSelectedGroup(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const activeProposal = selectedGroup?.proposals?.[activeProposalKey] || null;
  const isOrganizer = selectedGroup?.members?.some(
    (m) => String(m.user) === String(user?._id || user?.id) && m.role === 'organizer'
  );
  const curr = selectedGroup?.currency || 'INR';

  return (
    <div style={{ minHeight: '100vh', background: '#EEF2F6', color: '#0F172A' }}>
      <header className="glass-navbar" style={{ padding: '0.85rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <Link to="/dashboard" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', textDecoration: 'none', color: '#0F172A', fontWeight: 800, fontSize: '1.15rem' }}>
          <span style={{ background: '#0F766E', color: '#fff', padding: '0.35rem', borderRadius: '8px', display: 'inline-flex' }}><Compass size={18} /></span>
          TravelAI
        </Link>
        <nav style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <Link to="/dashboard" className="nav-pill">{t('nav.home', 'Home')}</Link>
          <Link to="/plan-trip" className="nav-pill">{t('nav.planTrip', 'Plan Trip')}</Link>
          <Link to="/explore-destinations" className="nav-pill">{t('nav.explore', 'Explore')}</Link>
          <Link to="/travel-search" className="nav-pill">{t('nav.search', 'Search')}</Link>
          <Link to="/group-trips" className="nav-pill active">{t('nav.groupTrips', 'Group Trips')}</Link>
          <Link to="/my-trips" className="nav-pill">{t('nav.myTrips', 'My Trips')}</Link>
          <LanguageSelector />
          <ProfileMenu />
          <button type="button" onClick={logout} className="btn-secondary" style={{ padding: '0.35rem 0.75rem', fontSize: '0.82rem' }}>{t('nav.logout', 'Logout')}</button>
        </nav>
      </header>

      <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.6rem', fontWeight: 800 }}>Collaborative Group Planning</h1>
            <p style={{ margin: '0.25rem 0 0', color: '#475569', fontSize: '0.92rem' }}>
              Plan together with deterministic budget cap enforcement, weighted fairness scoring, and real-time voting.
            </p>
          </div>
        </div>

        {error && (
          <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', padding: '0.75rem 1rem', borderRadius: '12px', marginBottom: '1rem', fontSize: '0.88rem' }}>
            {error}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
          {/* Create Group Card */}
          <form onSubmit={handleCreate} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '1.15rem' }}>
            <h3 style={{ margin: '0 0 0.75rem', display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '1rem' }}>
              <Plus size={18} color="#0F766E" /> Create Group Trip
            </h3>
            <div style={{ display: 'grid', gap: '0.6rem' }}>
              <input placeholder="Group Name (optional)" value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} style={{ padding: '0.5rem 0.75rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <input placeholder="Source (optional)" value={createForm.source} onChange={(e) => setCreateForm({ ...createForm, source: e.target.value })} style={{ padding: '0.5rem 0.75rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
                <input required placeholder="Destination *" value={createForm.destination} onChange={(e) => setCreateForm({ ...createForm, destination: e.target.value })} style={{ padding: '0.5rem 0.75rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
                <input type="number" min={1} max={14} value={createForm.duration} onChange={(e) => setCreateForm({ ...createForm, duration: Number(e.target.value) })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} title="Days" />
                <select value={createForm.budget} onChange={(e) => setCreateForm({ ...createForm, budget: e.target.value })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                  <option value="budget">Budget</option>
                  <option value="moderate">Moderate</option>
                  <option value="luxury">Luxury</option>
                </select>
                <select value={createForm.currency} onChange={(e) => setCreateForm({ ...createForm, currency: e.target.value })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
              <button type="submit" disabled={busyAction === 'create'} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '10px', padding: '0.6rem', fontWeight: 600, cursor: 'pointer' }}>
                {busyAction === 'create' ? 'Creating...' : 'Create Group'}
              </button>
            </div>
          </form>

          {/* Join Group Card */}
          <form onSubmit={handleJoin} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '1.15rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <h3 style={{ margin: '0 0 0.75rem', display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '1rem' }}>
                <KeyRound size={18} color="#0F766E" /> Join with Invite Code
              </h3>
              <input required placeholder="Enter 6-character Invite Code (e.g. A1B2C3)" value={inviteCodeInput} onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())} style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '10px', border: '1px solid #CBD5E1', marginBottom: '0.75rem', textTransform: 'uppercase' }} />
            </div>
            <button type="submit" disabled={busyAction === 'join'} style={{ background: '#0F172A', color: '#fff', border: 'none', borderRadius: '10px', padding: '0.6rem', fontWeight: 600, cursor: 'pointer' }}>
              {busyAction === 'join' ? 'Joining...' : 'Join Group'}
            </button>
          </form>
        </div>

        {/* Group Selector List */}
        {loading ? (
          <div style={{ padding: '2rem', textAlign: 'center' }}><Loader2 className="spin" /> Loading groups...</div>
        ) : groups.length > 0 && (
          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
            {groups.map((g) => (
              <button
                key={g._id}
                type="button"
                onClick={() => setSelectedGroup(g)}
                style={{
                  padding: '0.55rem 0.95rem',
                  borderRadius: '12px',
                  border: selectedGroup?._id === g._id ? '2px solid #0F766E' : '1px solid #CBD5E1',
                  background: selectedGroup?._id === g._id ? '#ECFDF5' : '#fff',
                  color: '#0F172A',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {g.name} ({g.members?.length}/{g.memberLimit}) • Code: {g.inviteCode}
              </button>
            ))}
          </div>
        )}

        {/* Selected Group Workspace */}
        {selectedGroup && (
          <div style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '1.35rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', paddingBottom: '1rem', borderBottom: '1px solid #E2E8F0' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: '1.3rem' }}>{selectedGroup.name}</h2>
                  <span style={{ background: '#ECFDF5', color: '#0F766E', padding: '0.2rem 0.65rem', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 700 }}>
                    Invite: {selectedGroup.inviteCode}
                  </span>
                  <span style={{ background: selectedGroup.status === 'finalized' ? '#DCFCE7' : '#FEF3C7', color: selectedGroup.status === 'finalized' ? '#166534' : '#92400E', padding: '0.2rem 0.65rem', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 700 }}>
                    {selectedGroup.status.toUpperCase()}
                  </span>
                </div>
                <div style={{ fontSize: '0.85rem', color: '#475569', marginTop: '0.3rem' }}>
                  {selectedGroup.source ? `${selectedGroup.source} → ` : ''}{selectedGroup.destination} • {selectedGroup.duration} Days • {selectedGroup.budget.toUpperCase()} • {curr}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={handleGenerate} disabled={busyAction === 'generate'} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '10px', padding: '0.5rem 0.9rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Sparkles size={15} /> {busyAction === 'generate' ? 'Generating...' : 'Generate Proposals'}
                </button>
                {!isOrganizer && (
                  <button type="button" onClick={async () => { await leaveGroupTripAPI(selectedGroup._id, token); setSelectedGroup(null); loadGroups(); }} style={{ background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', borderRadius: '10px', padding: '0.5rem 0.85rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <LogOut size={15} /> Leave
                  </button>
                )}
                {isOrganizer && (
                  <button type="button" onClick={async () => { await deleteGroupTripAPI(selectedGroup._id, token); setSelectedGroup(null); loadGroups(); }} style={{ background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', borderRadius: '10px', padding: '0.5rem 0.85rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <Trash2 size={15} /> Delete
                  </button>
                )}
              </div>
            </div>

            {selectedGroup.isProposalStale && (
              <div style={{ marginTop: '0.9rem', background: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E', padding: '0.6rem 0.9rem', borderRadius: '10px', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <AlertTriangle size={16} /> Group settings or member preferences changed since the last proposal. Regenerate proposals to refresh fairness and budget shares.
              </div>
            )}

            {/* Members & Own Preferences */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginTop: '1.15rem' }}>
              <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '1rem' }}>
                <h3 style={{ margin: '0 0 0.7rem', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Users size={16} color="#0F766E" /> Group Members ({selectedGroup.members?.length}/{selectedGroup.memberLimit})
                </h3>
                <div style={{ display: 'grid', gap: '0.5rem' }}>
                  {selectedGroup.members?.map((m) => (
                    <div key={String(m.user)} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '0.6rem 0.75rem', fontSize: '0.82rem' }}>
                      <div style={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between' }}>
                        <span>{m.name}</span>
                        <span style={{ color: '#0F766E', textTransform: 'capitalize' }}>{m.role}</span>
                      </div>
                      <div style={{ color: '#475569', marginTop: '0.2rem' }}>
                        Cap: {m.preferences?.budgetCap ? formatCurrency(m.preferences.budgetCap, curr) : 'No cap'} • Pace: {m.preferences?.pace || 'balanced'}
                      </div>
                      {m.preferences?.mustVisit?.length > 0 && (
                        <div style={{ color: '#64748B', marginTop: '0.15rem' }}>Must-visit: {m.preferences.mustVisit.join(', ')}</div>
                      )}
                      {m.preferences?.dietaryNeeds?.length > 0 && (
                        <div style={{ color: '#64748B', marginTop: '0.15rem' }}>Dietary: {m.preferences.dietaryNeeds.join(', ')}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <form onSubmit={handleSavePrefs} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '1rem' }}>
                <h3 style={{ margin: '0 0 0.7rem', fontSize: '0.95rem' }}>My Preferences</h3>
                <div style={{ display: 'grid', gap: '0.55rem' }}>
                  <input type="number" min={1} placeholder={`Max Individual Budget (${curr})`} value={prefForm.budgetCap} onChange={(e) => setPrefForm({ ...prefForm, budgetCap: e.target.value })} style={{ padding: '0.45rem 0.7rem', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                  <select value={prefForm.pace} onChange={(e) => setPrefForm({ ...prefForm, pace: e.target.value })} style={{ padding: '0.45rem 0.7rem', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                    <option value="relaxed">Relaxed Pace</option>
                    <option value="balanced">Balanced Pace</option>
                    <option value="active">Active Pace</option>
                  </select>
                  <input placeholder="Must-visit spots (comma-separated)" value={prefForm.mustVisitText} onChange={(e) => setPrefForm({ ...prefForm, mustVisitText: e.target.value })} style={{ padding: '0.45rem 0.7rem', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                  <input placeholder="Interests (comma-separated)" value={prefForm.interestsText} onChange={(e) => setPrefForm({ ...prefForm, interestsText: e.target.value })} style={{ padding: '0.45rem 0.7rem', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                    {DIETARY_OPTIONS.map((d) => {
                      const active = prefForm.dietaryNeeds.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setPrefForm((p) => ({ ...p, dietaryNeeds: active ? p.dietaryNeeds.filter((x) => x !== d) : [...p.dietaryNeeds, d] }))}
                          style={{
                            padding: '0.2rem 0.55rem', borderRadius: '999px', fontSize: '0.74rem', cursor: 'pointer',
                            border: active ? '1px solid #0F766E' : '1px solid #CBD5E1',
                            background: active ? '#0F766E' : '#fff',
                            color: active ? '#fff' : '#334155'
                          }}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>
                  <button type="submit" disabled={busyAction === 'prefs'} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.5rem', fontWeight: 600, cursor: 'pointer' }}>
                    {busyAction === 'prefs' ? 'Saving...' : 'Save My Preferences'}
                  </button>
                </div>
              </form>
            </div>

            {/* Proposals, Fairness, Budget Allocation, Voting & Mediation */}
            {activeProposal && (
              <div style={{ marginTop: '1.5rem', borderTop: '1px solid #E2E8F0', paddingTop: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button type="button" onClick={() => setActiveProposalKey('recommended')} style={{ padding: '0.45rem 0.9rem', borderRadius: '10px', border: '1px solid #CBD5E1', background: activeProposalKey === 'recommended' ? '#0F766E' : '#F8FAFC', color: activeProposalKey === 'recommended' ? '#fff' : '#0F172A', fontWeight: 600, cursor: 'pointer' }}>
                      Recommended Plan
                    </button>
                    <button type="button" onClick={() => setActiveProposalKey('compromise')} style={{ padding: '0.45rem 0.9rem', borderRadius: '10px', border: '1px solid #CBD5E1', background: activeProposalKey === 'compromise' ? '#0F766E' : '#F8FAFC', color: activeProposalKey === 'compromise' ? '#fff' : '#0F172A', fontWeight: 600, cursor: 'pointer' }}>
                      Compromise Alternative
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button type="button" onClick={() => handleVote(activeProposalKey, 'upvote')} style={{ padding: '0.4rem 0.75rem', borderRadius: '8px', border: '1px solid #A7F3D0', background: '#ECFDF5', color: '#065F46', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                      <ThumbsUp size={14} /> {(selectedGroup.votes?.[activeProposalKey] || []).filter((v) => v.vote === 'upvote').length}
                    </button>
                    <button type="button" onClick={() => handleVote(activeProposalKey, 'downvote')} style={{ padding: '0.4rem 0.75rem', borderRadius: '8px', border: '1px solid #FECACA', background: '#FEF2F2', color: '#991B1B', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                      <ThumbsDown size={14} /> {(selectedGroup.votes?.[activeProposalKey] || []).filter((v) => v.vote === 'downvote').length}
                    </button>
                    <button type="button" onClick={handleMediate} disabled={busyAction === 'mediate'} style={{ padding: '0.4rem 0.8rem', borderRadius: '8px', border: '1px solid #CBD5E1', background: '#F8FAFC', color: '#0F172A', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                      <Scale size={14} /> AI Mediate
                    </button>
                    {isOrganizer && (
                      <button type="button" onClick={handleFinalize} disabled={busyAction === 'finalize' || !activeProposal.budgetAllocation?.isGroupFeasible} style={{ padding: '0.45rem 0.9rem', borderRadius: '8px', border: 'none', background: activeProposal.budgetAllocation?.isGroupFeasible ? '#0F766E' : '#94A3B8', color: '#fff', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                        <CheckCircle2 size={14} /> Finalize & Save
                      </button>
                    )}
                  </div>
                </div>

                {/* Budget & Fairness Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                  <div style={{ background: activeProposal.budgetAllocation?.isGroupFeasible ? '#ECFDF5' : '#FEF2F2', border: `1px solid ${activeProposal.budgetAllocation?.isGroupFeasible ? '#A7F3D0' : '#FECACA'}`, borderRadius: '12px', padding: '0.9rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem', marginBottom: '0.35rem' }}>
                      Authoritative Group Total: {formatCurrency(activeProposal.estimatedCost?.max, curr)}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#334155', marginBottom: '0.5rem' }}>
                      {activeProposal.budgetAllocation?.allocationPolicy}
                    </div>
                    {activeProposal.budgetAllocation?.memberShares?.map((s) => (
                      <div key={s.user} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', padding: '0.25rem 0', borderTop: '1px solid rgba(15,23,42,0.08)' }}>
                        <span>{s.name}</span>
                        <span style={{ fontWeight: 700, color: s.withinBudgetCap ? '#065F46' : '#B91C1C' }}>
                          {formatCurrency(s.allocatedShare, curr)} {s.budgetCap ? `/ ${formatCurrency(s.budgetCap, curr)}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.9rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem', marginBottom: '0.35rem' }}>
                      Fairness Score: Avg {activeProposal.fairness?.averageSatisfaction}/100 • Min {activeProposal.fairness?.minimumSatisfaction}/100
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748B', marginBottom: '0.45rem' }}>
                      {activeProposal.fairness?.formula}
                    </div>
                    {activeProposal.fairness?.memberScores?.map((m) => (
                      <div key={m.user} style={{ fontSize: '0.8rem', padding: '0.25rem 0', borderTop: '1px solid #E2E8F0' }}>
                        <strong>{m.name}: {m.fairnessScore}/100</strong>{' '}
                        <span style={{ color: '#475569' }}>({m.reasons.join(' ')})</span>
                      </div>
                    ))}
                  </div>
                </div>

                {selectedGroup.mediationSummary && (
                  <div style={{ background: '#F0FDFA', border: '1px solid #99F6E4', borderRadius: '12px', padding: '0.85rem', marginBottom: '1rem', fontSize: '0.84rem' }}>
                    <strong>AI Mediator:</strong> {selectedGroup.mediationSummary.mediatorNote}
                  </div>
                )}

                {((Array.isArray(activeProposal.splitUpOptions) && activeProposal.splitUpOptions.length > 0) ||
                  (Array.isArray(activeProposal.meetingPoints) && activeProposal.meetingPoints.length > 0)) && (
                  <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.85rem', marginBottom: '1rem', fontSize: '0.82rem' }}>
                    {Array.isArray(activeProposal.meetingPoints) && activeProposal.meetingPoints.length > 0 && (
                      <div style={{ marginBottom: '0.35rem' }}>
                        <strong>Group Regrouping Points:</strong> {activeProposal.meetingPoints.join(' • ')}
                      </div>
                    )}
                    {Array.isArray(activeProposal.splitUpOptions) && activeProposal.splitUpOptions.length > 0 && (
                      <div>
                        <strong>Optional Split-Up Windows:</strong>{' '}
                        {activeProposal.splitUpOptions.map((s, idx) => `Day ${s.day} (${s.slot}): ${s.optionA} / ${s.optionB} → regroup at ${s.regroupPoint}`).join(' | ')}
                      </div>
                    )}
                  </div>
                )}

                {/* Day-wise Itinerary */}
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  {activeProposal.itinerary?.map((day) => (
                    <div key={day.day} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.85rem' }}>
                      <div style={{ fontWeight: 700, marginBottom: '0.4rem' }}>Day {day.day}: {day.title}</div>
                      {day.activities?.map((act, idx) => (
                        <div key={idx} style={{ fontSize: '0.82rem', padding: '0.3rem 0', borderTop: idx > 0 ? '1px solid #E2E8F0' : 'none' }}>
                          <strong>[{act.time}] {act.title}</strong> ({act.estimatedCost || 'Free'}) — <span style={{ color: '#475569' }}>{act.description}</span>
                          {act.location && <span style={{ color: '#64748B' }}> <MapPin size={12} style={{ display: 'inline' }} /> {act.location}</span>}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <SafetyLocalPulse
              destination={selectedGroup.destination}
              country={selectedGroup.country || 'India'}
              weather={selectedGroup.weatherSnapshot || null}
              itinerary={activeProposal?.itinerary || []}
              groupTrip={selectedGroup}
              socket={socketClient}
              token={token}
              onGroupUpdated={(updated) => setSelectedGroup(updated)}
            />
          </div>
        )}
      </main>
    </div>
  );
};

export default GroupTrip;

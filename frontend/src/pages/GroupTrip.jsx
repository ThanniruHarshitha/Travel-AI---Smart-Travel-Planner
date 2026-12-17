import React, { useContext, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  Users, Plus, KeyRound, Sparkles, ThumbsUp, ThumbsDown, Scale, ShieldAlert,
  CheckCircle2, AlertTriangle, Trash2, LogOut, Compass, Loader2, MapPin, Settings, UserMinus
} from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { LanguageContext } from '../context/LanguageContext';
import LanguageSelector from '../components/LanguageSelector';
import NotificationBell from '../components/NotificationBell';
import ProfileMenu from '../components/ProfileMenu';
import {
  listGroupTripsAPI,
  createGroupTripAPI,
  joinGroupTripAPI,
  updateGroupSettingsAPI,
  updateGroupPreferencesAPI,
  generateGroupProposalsAPI,
  voteGroupProposalAPI,
  mediateGroupAPI,
  finalizeGroupTripAPI,
  leaveGroupTripAPI,
  removeGroupMemberAPI,
  deleteGroupTripAPI
} from '../services/api';
import { formatCurrency } from '../utils/budgetFormatters';
import { getRepresentativeDestinationImage } from '../utils/itineraryImages';
import SafetyLocalPulse from '../components/SafetyLocalPulse';
import GroupSubgroupPanel from '../components/GroupSubgroupPanel';
import PrintableItinerary from '../components/PrintableItinerary';

function isOrdinaryMealOrTransit(act = {}) {
  const text = `${act.title || ''} ${act.description || ''}`.toLowerCase();
  return act.type === 'meal' || /\b(breakfast|lunch|dinner|local transport|check-in|check-out|hotel transfer|airport transfer)\b/.test(text);
}

const SOCKET_URL = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '')
  : 'http://localhost:5000';

const DIETARY_OPTIONS = ['vegetarian', 'vegan', 'halal', 'kosher', 'gluten-free', 'dairy-free', 'nut-free', 'jain'];

const GroupTrip = () => {
  const { user, token, logout } = useContext(AuthContext);
  const { t } = useContext(LanguageContext);
  const [searchParams] = useSearchParams();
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
    currency: 'INR', memberLimit: 6, includeIntercityInBudget: false,
    dateMode: 'undecided', startDate: '', endDate: '', travelMonth: '',
    transportPreference: 'recommend', journeyType: 'round_trip'
  });
  const [showSettings, setShowSettings] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    source: '', duration: 4, budget: 'moderate', currency: 'INR',
    memberLimit: 6, includeIntercityInBudget: false,
    dateMode: 'undecided', startDate: '', endDate: '', travelMonth: '',
    transportPreference: 'recommend', journeyType: 'round_trip'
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
      const paramId = searchParams.get('id');
      if (paramId && !selectedGroup) {
        const target = (res.data || []).find((g) => g._id === paramId);
        if (target) {
          setSelectedGroup(target);
          setTimeout(() => {
            document.getElementById('safety-local-pulse')?.scrollIntoView({ behavior: 'smooth' });
          }, 150);
        }
      } else if (selectedGroup) {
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
    const joinRoom = () => {
      socket.emit('group-trip:join', gid, () => {});
    };
    socket.on('connect', joinRoom);
    if (socket.connected) joinRoom();
    socket.on('group-trip:updated', (payload) => {
      if (payload?.group?._id === gid) {
        setSelectedGroup(payload.group);
        setGroups((prev) => prev.map((g) => (g._id === gid ? payload.group : g)));
      }
    });
    socket.on('group-trip:safety-alert', (alert) => {
      setSelectedGroup((prev) =>
        prev && prev._id === gid
          ? {
              ...prev,
              safetyAlerts: [
                alert,
                ...(prev.safetyAlerts || []).filter((a) => a.id !== alert.id)
              ].slice(0, 50)
            }
          : prev
      );
    });
    socket.on('group-trip:sos-location', (loc) => {
      if (loc?.groupTripId !== gid) return;
      setSelectedGroup((prev) =>
        prev && prev._id === gid
          ? {
              ...prev,
              safetyAlerts: (prev.safetyAlerts || []).map((a) =>
                a.id === loc.alertId
                  ? { ...a, coordinates: loc.coordinates, accuracy: loc.accuracy, lastUpdatedAt: loc.lastUpdatedAt, status: loc.status || a.status }
                  : a
              )
            }
          : prev
      );
    });
    socket.on('group-trip:sos-status', (st) => {
      if (st?.groupTripId !== gid) return;
      setSelectedGroup((prev) =>
        prev && prev._id === gid
          ? {
              ...prev,
              safetyAlerts: (prev.safetyAlerts || []).map((a) =>
                a.id === st.alertId
                  ? { ...a, status: st.status, isLive: st.isLive, expiresAt: st.expiresAt ?? a.expiresAt, stoppedAt: st.stoppedAt ?? a.stoppedAt, resolvedAt: st.resolvedAt ?? a.resolvedAt }
                  : a
              )
            }
          : prev
      );
    });
    return () => {
      socket.off('connect', joinRoom);
      socket.emit('group-trip:leave', gid);
      socket.disconnect();
      setSocketClient(null);
    };
  }, [token, selectedGroup?._id]);

  // Sync preference form & organizer settings form with selected group
  useEffect(() => {
    if (!selectedGroup || !user) return;
    setSettingsForm({
      source: selectedGroup.source || '',
      duration: selectedGroup.duration || 4,
      budget: selectedGroup.budget || 'moderate',
      currency: selectedGroup.currency || 'INR',
      memberLimit: selectedGroup.memberLimit || 6,
      includeIntercityInBudget: Boolean(selectedGroup.includeIntercityInBudget),
      dateMode: selectedGroup.dateMode || 'undecided',
      startDate: selectedGroup.startDate || '',
      endDate: selectedGroup.endDate || '',
      travelMonth: selectedGroup.travelMonth || '',
      transportPreference: selectedGroup.transportPreference || 'recommend',
      journeyType: selectedGroup.journeyType || 'round_trip'
    });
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

  const computeExactDuration = (start, end) => {
    if (!start || !end) return null;
    const s = new Date(start);
    const e = new Date(end);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return null;
    return Math.min(14, Math.max(1, Math.round((e - s) / 86400000) + 1));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setBusyAction('create');
    setError(null);
    try {
      const payload = { ...createForm };
      if (payload.dateMode === 'exact') {
        const d = computeExactDuration(payload.startDate, payload.endDate);
        if (!d) {
          setError('Please select a valid start and end date (end date must be on or after start date).');
          setBusyAction(null);
          return;
        }
        payload.duration = d;
      }
      const res = await createGroupTripAPI(payload, token);
      setGroups((prev) => [res.data, ...prev]);
      setSelectedGroup(res.data);
      setCreateForm({
        ...createForm,
        name: '', destination: '', source: '', startDate: '', endDate: '', travelMonth: ''
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!selectedGroup) return;
    setBusyAction('settings');
    setError(null);
    try {
      const payload = { ...settingsForm };
      if (payload.dateMode === 'exact') {
        const d = computeExactDuration(payload.startDate, payload.endDate);
        if (!d) {
          setError('Please select a valid start and end date.');
          setBusyAction(null);
          return;
        }
        payload.duration = d;
      }
      const res = await updateGroupSettingsAPI(selectedGroup._id, payload, token);
      setSelectedGroup(res.data);
      setGroups((prev) => prev.map((g) => (g._id === res.data._id ? res.data : g)));
      setShowSettings(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveMember = async (memberId) => {
    if (!selectedGroup) return;
    setBusyAction(`remove-${memberId}`);
    setError(null);
    try {
      const res = await removeGroupMemberAPI(selectedGroup._id, memberId, token);
      setSelectedGroup(res.data);
      setGroups((prev) => prev.map((g) => (g._id === res.data._id ? res.data : g)));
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
          <NotificationBell />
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

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginBottom: '1.5rem', width: '100%' }}>
          {/* Create Group Card */}
          <form onSubmit={handleCreate} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '1.15rem', minWidth: 0, boxSizing: 'border-box' }}>
            <h3 style={{ margin: '0 0 0.75rem', display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '1rem' }}>
              <Plus size={18} color="#0F766E" /> Create Group Trip
            </h3>
            <div style={{ display: 'grid', gap: '0.6rem', minWidth: 0 }}>
              <input placeholder="Group Name (optional)" value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem 0.75rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '0.5rem', minWidth: 0 }}>
                <input placeholder="Source (optional)" value={createForm.source} onChange={(e) => setCreateForm({ ...createForm, source: e.target.value })} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem 0.75rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
                <input required placeholder="Destination *" value={createForm.destination} onChange={(e) => setCreateForm({ ...createForm, destination: e.target.value })} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem 0.75rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(95px, 1fr))', gap: '0.5rem', minWidth: 0 }}>
                <input type="number" min={1} max={14} value={createForm.duration} disabled={createForm.dateMode === 'exact' && Boolean(createForm.startDate && createForm.endDate)} onChange={(e) => setCreateForm({ ...createForm, duration: Number(e.target.value) })} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} title="Days (1-14)" />
                <select value={createForm.budget} onChange={(e) => setCreateForm({ ...createForm, budget: e.target.value })} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                  <option value="budget">Budget</option>
                  <option value="moderate">Moderate</option>
                  <option value="luxury">Luxury</option>
                </select>
                <select value={createForm.currency} onChange={(e) => setCreateForm({ ...createForm, currency: e.target.value })} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.5rem', minWidth: 0 }}>
                <select value={createForm.dateMode} onChange={(e) => setCreateForm({ ...createForm, dateMode: e.target.value })} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} title="Date Mode">
                  <option value="undecided">Dates Undecided</option>
                  <option value="exact">Exact Dates</option>
                  <option value="month">Travel Month</option>
                </select>
                <select value={createForm.transportPreference} onChange={(e) => setCreateForm({ ...createForm, transportPreference: e.target.value })} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} title="Intercity Transport">
                  <option value="recommend">Transport: Recommend</option>
                  <option value="flight">Flight</option>
                  <option value="train">Train</option>
                  <option value="bus">Bus</option>
                  <option value="car">Car</option>
                  <option value="self_arranged">Self-arranged</option>
                </select>
                <select value={createForm.journeyType} onChange={(e) => setCreateForm({ ...createForm, journeyType: e.target.value })} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} title="Journey Type">
                  <option value="round_trip">Round-Trip</option>
                  <option value="one_way">One-Way</option>
                </select>
              </div>
              {createForm.dateMode === 'exact' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  <input type="date" value={createForm.startDate} onChange={(e) => {
                    const startDate = e.target.value;
                    const d = computeExactDuration(startDate, createForm.endDate);
                    setCreateForm({ ...createForm, startDate, ...(d ? { duration: d } : {}) });
                  }} style={{ padding: '0.45rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} title="Start Date" />
                  <input type="date" value={createForm.endDate} min={createForm.startDate || undefined} onChange={(e) => {
                    const endDate = e.target.value;
                    const d = computeExactDuration(createForm.startDate, endDate);
                    setCreateForm({ ...createForm, endDate, ...(d ? { duration: d } : {}) });
                  }} style={{ padding: '0.45rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} title="End Date" />
                </div>
              )}
              {createForm.dateMode === 'month' && (
                <input type="month" value={createForm.travelMonth} onChange={(e) => setCreateForm({ ...createForm, travelMonth: e.target.value })} style={{ padding: '0.45rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} title="Travel Month" />
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.82rem' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#334155' }}>
                  Max members:
                  <input type="number" min={2} max={12} value={createForm.memberLimit} onChange={(e) => setCreateForm({ ...createForm, memberLimit: Number(e.target.value) })} style={{ width: '56px', padding: '0.3rem 0.45rem', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#334155', cursor: 'pointer' }}>
                  <input type="checkbox" checked={createForm.includeIntercityInBudget} onChange={(e) => setCreateForm({ ...createForm, includeIntercityInBudget: e.target.checked })} />
                  Include intercity in group budget
                </label>
              </div>
              <button type="submit" disabled={busyAction === 'create'} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '10px', padding: '0.6rem', fontWeight: 600, cursor: 'pointer' }}>
                {busyAction === 'create' ? 'Creating...' : 'Create Group'}
              </button>
            </div>
          </form>

          {/* Join Group Card */}
          <form onSubmit={handleJoin} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '1.15rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0, boxSizing: 'border-box' }}>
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
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
                {(() => {
                  const media = getRepresentativeDestinationImage(selectedGroup.destination);
                  if (!media?.url) return null;
                  return (
                    <img
                      src={media.url}
                      alt={media.caption}
                      loading="lazy"
                      style={{ width: '64px', height: '46px', objectFit: 'cover', borderRadius: '10px', border: '1px solid #CBD5E1' }}
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                  );
                })()}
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
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <a href="#safety-local-pulse" style={{ background: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA', borderRadius: '10px', padding: '0.45rem 0.75rem', fontSize: '0.8rem', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <ShieldAlert size={14} /> SOS &amp; Safety
                  {(selectedGroup.safetyAlerts || []).filter((a) => a.type === 'sos' && (a.status || 'active') === 'active').length > 0 && (
                    <span style={{ background: '#DC2626', color: '#fff', borderRadius: '999px', padding: '0.05rem 0.4rem', fontSize: '0.7rem' }}>
                      {(selectedGroup.safetyAlerts || []).filter((a) => a.type === 'sos' && (a.status || 'active') === 'active').length}
                    </span>
                  )}
                </a>
                {activeProposal && (
                  <button type="button" onClick={() => window.print()} style={{ background: '#F8FAFC', color: '#0F172A', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '0.45rem 0.75rem', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
                    Export Group PDF
                  </button>
                )}
                {isOrganizer ? (
                  <>
                    <button type="button" onClick={handleGenerate} disabled={busyAction === 'generate'} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '10px', padding: '0.5rem 0.9rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Sparkles size={15} /> {busyAction === 'generate' ? 'Generating...' : 'Generate Proposals'}
                    </button>
                    <button type="button" onClick={() => setShowSettings((s) => !s)} style={{ background: '#F8FAFC', color: '#0F172A', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '0.5rem 0.8rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Settings size={15} /> {showSettings ? 'Close Settings' : 'Trip Settings'}
                    </button>
                    <button type="button" onClick={async () => { await deleteGroupTripAPI(selectedGroup._id, token); setSelectedGroup(null); loadGroups(); }} style={{ background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', borderRadius: '10px', padding: '0.5rem 0.85rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                      <Trash2 size={15} /> Delete
                    </button>
                  </>
                ) : (
                  <>
                    <span style={{ fontSize: '0.78rem', color: '#475569', background: '#F1F5F9', padding: '0.35rem 0.65rem', borderRadius: '8px' }}>
                      Organizer generates &amp; finalizes proposals
                    </span>
                    <button type="button" onClick={async () => { await leaveGroupTripAPI(selectedGroup._id, token); setSelectedGroup(null); loadGroups(); }} style={{ background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', borderRadius: '10px', padding: '0.5rem 0.85rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                      <LogOut size={15} /> Leave
                    </button>
                  </>
                )}
              </div>
            </div>

            {isOrganizer && showSettings && (
              <form onSubmit={handleSaveSettings} style={{ marginTop: '1rem', background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '1rem' }}>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.65rem' }}>Organizer Journey &amp; Group Settings</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.55rem' }}>
                  <input placeholder="Source city" value={settingsForm.source} onChange={(e) => setSettingsForm({ ...settingsForm, source: e.target.value })} style={{ padding: '0.45rem 0.65rem', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                  <select value={settingsForm.dateMode} onChange={(e) => setSettingsForm({ ...settingsForm, dateMode: e.target.value })} style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                    <option value="undecided">Dates Undecided</option>
                    <option value="exact">Exact Dates</option>
                    <option value="month">Travel Month</option>
                  </select>
                  {settingsForm.dateMode === 'exact' && (
                    <>
                      <input type="date" value={settingsForm.startDate} onChange={(e) => {
                        const startDate = e.target.value;
                        const d = computeExactDuration(startDate, settingsForm.endDate);
                        setSettingsForm({ ...settingsForm, startDate, ...(d ? { duration: d } : {}) });
                      }} style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      <input type="date" value={settingsForm.endDate} min={settingsForm.startDate || undefined} onChange={(e) => {
                        const endDate = e.target.value;
                        const d = computeExactDuration(settingsForm.startDate, endDate);
                        setSettingsForm({ ...settingsForm, endDate, ...(d ? { duration: d } : {}) });
                      }} style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                    </>
                  )}
                  {settingsForm.dateMode === 'month' && (
                    <input type="month" value={settingsForm.travelMonth} onChange={(e) => setSettingsForm({ ...settingsForm, travelMonth: e.target.value })} style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                  )}
                  <input type="number" min={1} max={14} value={settingsForm.duration} disabled={settingsForm.dateMode === 'exact' && Boolean(settingsForm.startDate && settingsForm.endDate)} onChange={(e) => setSettingsForm({ ...settingsForm, duration: Number(e.target.value) })} style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #CBD5E1' }} title="Duration (days)" />
                  <select value={settingsForm.budget} onChange={(e) => setSettingsForm({ ...settingsForm, budget: e.target.value })} style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                    <option value="budget">Budget</option>
                    <option value="moderate">Moderate</option>
                    <option value="luxury">Luxury</option>
                  </select>
                  <select value={settingsForm.transportPreference} onChange={(e) => setSettingsForm({ ...settingsForm, transportPreference: e.target.value })} style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                    <option value="recommend">Transport: Recommend</option>
                    <option value="flight">Flight</option>
                    <option value="train">Train</option>
                    <option value="bus">Bus</option>
                    <option value="car">Car</option>
                    <option value="self_arranged">Self-arranged</option>
                  </select>
                  <select value={settingsForm.journeyType} onChange={(e) => setSettingsForm({ ...settingsForm, journeyType: e.target.value })} style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                    <option value="round_trip">Round-Trip</option>
                    <option value="one_way">One-Way</option>
                  </select>
                  <input type="number" min={Math.max(2, selectedGroup.members?.length || 2)} max={12} value={settingsForm.memberLimit} onChange={(e) => setSettingsForm({ ...settingsForm, memberLimit: Number(e.target.value) })} style={{ padding: '0.45rem', borderRadius: '8px', border: '1px solid #CBD5E1' }} title="Max Members" />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.65rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem', color: '#334155', cursor: 'pointer' }}>
                    <input type="checkbox" checked={settingsForm.includeIntercityInBudget} onChange={(e) => setSettingsForm({ ...settingsForm, includeIntercityInBudget: e.target.checked })} />
                    Include intercity transport in group budget
                  </label>
                  <button type="submit" disabled={busyAction === 'settings'} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.45rem 0.9rem', fontWeight: 600, cursor: 'pointer' }}>
                    {busyAction === 'settings' ? 'Saving...' : 'Save Settings'}
                  </button>
                </div>
              </form>
            )}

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
                      <div style={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                        <span>{m.name}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{ color: '#0F766E', textTransform: 'capitalize' }}>{m.role}</span>
                          {isOrganizer && m.role !== 'organizer' && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(m.user)}
                              disabled={busyAction === `remove-${m.user}`}
                              title={`Remove ${m.name}`}
                              style={{ background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', borderRadius: '6px', padding: '0.15rem 0.45rem', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                            >
                              <UserMinus size={11} /> Remove
                            </button>
                          )}
                        </div>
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
                    <div style={{ fontWeight: 700, fontSize: '0.92rem', marginBottom: '0.2rem' }}>
                      Authoritative Group Total: {formatCurrency(activeProposal.estimatedCost?.max, curr)}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#0F766E', fontWeight: 600, marginBottom: '0.25rem' }}>
                      Equal Baseline Per-Person Share: {formatCurrency(Math.round((activeProposal.estimatedCost?.max || 0) / Math.max(selectedGroup.members?.length || 1, 1)), curr)} • {activeProposal.estimatedCost?.budgetScope === 'complete_journey' ? 'Complete Journey' : 'Destination Only'}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#334155', marginBottom: '0.5rem' }}>
                      {activeProposal.budgetAllocation?.allocationPolicy}
                    </div>
                    {activeProposal.budgetAllocation?.memberShares?.map((s) => (
                      <div key={s.user} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem', fontSize: '0.8rem', padding: '0.3rem 0', borderTop: '1px solid rgba(15,23,42,0.08)' }}>
                        <div>
                          <span>{s.name}</span>
                          {(s.sharedPortion !== undefined || s.optionalPortion !== undefined) && (
                            <div style={{ fontSize: '0.72rem', color: '#475569' }}>
                              Shared: {formatCurrency(s.sharedPortion || 0, curr)} • Optional: {formatCurrency(s.optionalPortion || 0, curr)}
                            </div>
                          )}
                        </div>
                        <span style={{ fontWeight: 700, color: s.withinBudgetCap ? '#065F46' : '#B91C1C' }}>
                          {formatCurrency(s.allocatedShare, curr)} {s.budgetCap ? `/ ${formatCurrency(s.budgetCap, curr)}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.9rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem', marginBottom: '0.2rem' }}>
                      Calculated Heuristic Fairness: Avg {activeProposal.fairness?.averageSatisfaction}/100 • Min {activeProposal.fairness?.minimumSatisfaction}/100
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#475569', marginBottom: '0.3rem' }}>
                      Calculated from member constraints &amp; preferences (separate from actual member upvotes/downvotes above).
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
                      {day.activities?.map((act, idx) => {
                        const included = isOrdinaryMealOrTransit(act);
                        return (
                          <div key={idx} style={{ fontSize: '0.82rem', padding: '0.3rem 0', borderTop: idx > 0 ? '1px solid #E2E8F0' : 'none' }}>
                            <strong>[{act.time}] {act.title}</strong>{' '}
                            <span style={{ color: included ? '#0F766E' : '#334155', fontWeight: 600 }}>
                              ({included ? 'Included in food/transport allocation' : (act.estimatedCost || 'Free')})
                            </span>{' '}
                            — <span style={{ color: '#475569' }}>{act.description}</span>
                            {act.location && <span style={{ color: '#64748B' }}> <MapPin size={12} style={{ display: 'inline' }} /> {act.location}</span>}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <GroupSubgroupPanel
              groupTrip={selectedGroup}
              itinerary={activeProposal?.itinerary || []}
              currentUserId={user?._id || user?.id}
              isOrganizer={Boolean(isOrganizer)}
              token={token}
              onGroupUpdated={(updated) => setSelectedGroup(updated)}
            />

            <SafetyLocalPulse
              destination={selectedGroup.destination}
              country={selectedGroup.country || 'India'}
              weather={selectedGroup.weatherSnapshot || null}
              itinerary={activeProposal?.itinerary || []}
              startDate={selectedGroup.startDate}
              endDate={selectedGroup.endDate}
              travelMonth={selectedGroup.travelMonth}
              groupTrip={selectedGroup}
              currentUserId={user?._id || user?.id}
              socket={socketClient}
              token={token}
              onGroupUpdated={(updated) => setSelectedGroup(updated)}
            />
            {activeProposal && (
              <PrintableItinerary
                plan={{
                  ...activeProposal,
                  source: selectedGroup.source,
                  destination: selectedGroup.destination,
                  duration: selectedGroup.duration,
                  budget: selectedGroup.budget,
                  travelers: 'group',
                  travelerCount: selectedGroup.members?.length || 1,
                  transportPreference: selectedGroup.transportPreference,
                  journeyType: selectedGroup.journeyType,
                  includeIntercityInBudget: selectedGroup.includeIntercityInBudget,
                  groupSnapshot: {
                    groupName: selectedGroup.name,
                    itineraryVersion: selectedGroup.itineraryVersion || 1,
                    budgetAllocation: activeProposal.budgetAllocation || null,
                    fairness: activeProposal.fairness || null,
                    subgroupPlans: (selectedGroup.subgroupPlans || []).filter((sp) => sp.status === 'approved')
                  }
                }}
                planType="strict"
                country={selectedGroup.country || 'India'}
                weather={selectedGroup.weatherSnapshot || null}
                startDate={selectedGroup.startDate}
                endDate={selectedGroup.endDate}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default GroupTrip;

import React, { useContext, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Compass, MapPin, Sparkles, ArrowRight, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { LanguageContext } from '../context/LanguageContext';
import LanguageSelector from '../components/LanguageSelector';
import ProfileMenu from '../components/ProfileMenu';
import { recommendDestinationsAPI } from '../services/api';
import { formatCostRange, formatCurrency } from '../utils/budgetFormatters';

const INTEREST_OPTIONS = ['Nature', 'Culture', 'Heritage', 'Beaches', 'Adventure', 'Food', 'Spiritual', 'Photography', 'Relaxation'];

const ExploreDestinations = () => {
  const { token, logout } = useContext(AuthContext);
  const { t } = useContext(LanguageContext);
  const navigate = useNavigate();

  const [form, setForm] = useState({
    source: '',
    maxBudget: '20000',
    currency: 'INR',
    duration: 3,
    travelerCount: 2,
    travelers: 'friends',
    interests: ['Nature', 'Culture'],
    preferredClimate: 'any',
    transportPreference: 'recommend',
    includeIntercityInBudget: false,
    travelMonth: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const toggleInterest = (tag) => {
    setForm((prev) => ({
      ...prev,
      interests: prev.interests.includes(tag)
        ? prev.interests.filter((x) => x !== tag)
        : [...prev.interests, tag]
    }));
  };

  const handleExplore = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await recommendDestinationsAPI(
        {
          ...form,
          maxBudget: form.maxBudget ? Number(form.maxBudget) : null,
          dateMode: form.travelMonth ? 'month' : 'undecided'
        },
        token
      );
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handlePlanThisTrip = (dest) => {
    navigate('/plan-trip', {
      state: {
        prefill: {
          source: form.source,
          destination: dest.destination,
          duration: form.duration,
          maxBudget: form.maxBudget,
          currency: form.currency,
          travelerCount: form.travelerCount,
          travelers: form.travelers,
          interests: form.interests,
          transportPreference: form.transportPreference,
          includeIntercityInBudget: form.includeIntercityInBudget,
          dateMode: form.travelMonth ? 'month' : 'undecided',
          travelMonth: form.travelMonth || ''
        }
      }
    });
  };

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
          <Link to="/explore-destinations" className="nav-pill active">{t('nav.explore', 'Explore')}</Link>
          <Link to="/travel-search" className="nav-pill">{t('nav.search', 'Search')}</Link>
          <Link to="/group-trips" className="nav-pill">{t('nav.groupTrips', 'Group Trips')}</Link>
          <Link to="/my-trips" className="nav-pill">{t('nav.myTrips', 'My Trips')}</Link>
          <LanguageSelector />
          <ProfileMenu />
          <button type="button" onClick={logout} className="btn-secondary" style={{ padding: '0.35rem 0.75rem', fontSize: '0.82rem' }}>{t('nav.logout', 'Logout')}</button>
        </nav>
      </header>

      <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '1.5rem' }}>
        <h1 style={{ margin: '0 0 0.25rem', fontSize: '1.6rem', fontWeight: 800 }}>Destination Explorer</h1>
        <p style={{ margin: '0 0 1.25rem', color: '#475569', fontSize: '0.92rem' }}>
          Undecided where to go? Enter your budget, origin, and interests for budget-validated destination matches.
        </p>

        <form onSubmit={handleExplore} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '1.25rem', marginBottom: '1.5rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', marginBottom: '0.85rem' }}>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Source City (Optional)</label>
              <input placeholder="e.g. Hyderabad" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Max Budget ({form.currency})</label>
              <input type="number" min={1} value={form.maxBudget} onChange={(e) => setForm({ ...form, maxBudget: e.target.value })} style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Currency</label>
              <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Duration (Days)</label>
              <input type="number" min={1} max={14} value={form.duration} onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })} style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Travelers</label>
              <input type="number" min={1} max={20} value={form.travelerCount} onChange={(e) => setForm({ ...form, travelerCount: Number(e.target.value) })} style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Travel Month (Optional)</label>
              <input type="month" value={form.travelMonth} onChange={(e) => setForm({ ...form, travelMonth: e.target.value })} style={{ width: '100%', padding: '0.45rem 0.7rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center', marginBottom: '0.85rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginRight: '0.25rem' }}>Interests:</span>
            {INTEREST_OPTIONS.map((tag) => {
              const active = form.interests.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleInterest(tag)}
                  style={{
                    padding: '0.25rem 0.65rem', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                    border: active ? '1px solid #0F766E' : '1px solid #CBD5E1',
                    background: active ? '#0F766E' : '#F8FAFC',
                    color: active ? '#fff' : '#334155'
                  }}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.84rem', fontWeight: 600, color: '#334155' }}>
              <input type="checkbox" checked={form.includeIntercityInBudget} onChange={(e) => setForm({ ...form, includeIntercityInBudget: e.target.checked })} />
              Include intercity journey expenses inside max budget
            </label>
            <button type="submit" disabled={loading} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '10px', padding: '0.6rem 1.25rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              {loading ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
              {loading ? 'Evaluating...' : 'Find Destinations'}
            </button>
          </div>
        </form>

        {error && <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', padding: '0.75rem', borderRadius: '12px', marginBottom: '1rem' }}>{error}</div>}

        {result && (
          <div>
            <div style={{ fontSize: '0.8rem', color: '#475569', marginBottom: '0.85rem' }}>
              <strong>{result.feasibleCount}</strong> of {result.recommendations.length} curated destinations fit your budget • {result.disclaimer}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1rem' }}>
              {result.recommendations.map((d) => (
                <div key={d.destination} style={{ background: '#fff', border: `1px solid ${d.feasible ? '#CBD5E1' : '#FECACA'}`, borderRadius: '16px', padding: '1rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <MapPin size={16} color="#0F766E" /> {d.destination}
                        </h3>
                        <div style={{ fontSize: '0.78rem', color: '#64748B' }}>{d.region} • Ideal: {d.suggestedDuration}</div>
                      </div>
                      <span style={{
                        padding: '0.2rem 0.6rem', borderRadius: '999px', fontSize: '0.74rem', fontWeight: 700,
                        background: d.feasible ? '#ECFDF5' : '#FEF2F2',
                        color: d.feasible ? '#065F46' : '#991B1B',
                        display: 'inline-flex', alignItems: 'center', gap: '0.25rem'
                      }}>
                        {d.feasible ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                        {d.feasible ? `Match ${d.score}/100` : 'Over Budget'}
                      </span>
                    </div>

                    <p style={{ fontSize: '0.83rem', color: '#334155', margin: '0.6rem 0' }}>{d.reason}</p>
                    <div style={{ fontSize: '0.8rem', color: '#0F766E', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      Est. Total: {d.estimatedMax ? formatCostRange(d.estimatedMin, d.estimatedMax, d.currency) : 'Exceeds ceiling'}
                      {d.estimatedJourneyCost ? ` (Transit ref: ~${formatCurrency(d.estimatedJourneyCost, d.currency)})` : ''}
                    </div>
                    {d.seasonalSuitability && (
                      <div style={{ fontSize: '0.76rem', color: '#64748B', marginTop: '0.3rem' }}>{d.seasonalSuitability}</div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePlanThisTrip(d)}
                    style={{ marginTop: '0.85rem', width: '100%', background: d.feasible ? '#0F766E' : '#475569', color: '#fff', border: 'none', borderRadius: '10px', padding: '0.55rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}
                  >
                    Plan This Trip <ArrowRight size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default ExploreDestinations;

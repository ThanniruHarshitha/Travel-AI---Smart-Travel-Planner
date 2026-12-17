import React, { useContext, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Compass, MapPin, Sparkles, ArrowRight, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { LanguageContext } from '../context/LanguageContext';
import LanguageSelector from '../components/LanguageSelector';
import NotificationBell from '../components/NotificationBell';
import ProfileMenu from '../components/ProfileMenu';
import { recommendDestinationsAPI } from '../services/api';
import { formatCostRange, formatCurrency } from '../utils/budgetFormatters';

const INTEREST_OPTIONS = ['Nature', 'Culture', 'Heritage', 'Beaches', 'Adventure', 'Food', 'Spiritual', 'Photography', 'Relaxation'];

function getLocalCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function cleanOverviewReason(reason = '') {
  if (typeof reason !== 'string') return '';
  return reason
    .replace(/\s*Planning range:[^.]*\./gi, '')
    .replace(/\s*Matches:[^.]*\./gi, '')
    .replace(/\s*Minimum feasible estimate[^.]*\./gi, '')
    .trim() || reason;
}

const ExploreDestinations = () => {
  const { token } = useContext(AuthContext);
  const { t } = useContext(LanguageContext);
  const navigate = useNavigate();

  const [form, setForm] = useState({
    source: '',
    maxBudget: '23000',
    currency: 'INR',
    duration: 3,
    travelerCount: 3,
    travelers: 'friends',
    interests: ['Nature', 'Culture'],
    preferredClimate: 'any',
    transportPreference: 'recommend',
    journeyType: 'round_trip',
    includeIntercityInBudget: false,
    travelMonth: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const currentMonth = getLocalCurrentMonth();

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
          journeyType: form.journeyType,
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
          <NotificationBell />
          <ProfileMenu />
        </nav>
      </header>

      <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '1.5rem' }}>
        <h1 style={{ margin: '0 0 0.25rem', fontSize: '1.6rem', fontWeight: 800 }}>{t('explore.title', 'Destination Explorer')}</h1>
        <p style={{ margin: '0 0 1.25rem', color: '#475569', fontSize: '0.92rem' }}>
          {t('explore.subtitle', 'Compare destination-sensitive planning estimates against your budget, interests, duration, and travel season.')}
        </p>

        <form onSubmit={handleExplore} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: '16px', padding: '1.25rem', marginBottom: '1.5rem', boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
            <div>
              <label htmlFor="exp-source" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>{t('form.source', 'Source City (Optional)')}</label>
              <input id="exp-source" className="explore-control" placeholder="e.g. Hyderabad" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />
            </div>
            <div>
              <label htmlFor="exp-budget" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>{t('form.maxBudget', 'Max Budget')} ({form.currency})</label>
              <input id="exp-budget" className="explore-control" type="number" min={1} value={form.maxBudget} onChange={(e) => setForm({ ...form, maxBudget: e.target.value })} />
            </div>
            <div>
              <label htmlFor="exp-curr" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>{t('form.currency', 'Currency')}</label>
              <select id="exp-curr" className="explore-control" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
            <div>
              <label htmlFor="exp-dur" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>{t('form.duration', 'Duration (Days)')}</label>
              <input id="exp-dur" className="explore-control" type="number" min={1} max={14} value={form.duration} onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })} />
            </div>
            <div>
              <label htmlFor="exp-count" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>{t('form.travelers', 'Travelers')}</label>
              <input id="exp-count" className="explore-control" type="number" min={1} max={20} value={form.travelerCount} onChange={(e) => setForm({ ...form, travelerCount: Number(e.target.value) })} />
            </div>
            <div>
              <label htmlFor="exp-trans" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>{t('form.transport', 'Transport Mode')}</label>
              <select id="exp-trans" className="explore-control" value={form.transportPreference} onChange={(e) => setForm({ ...form, transportPreference: e.target.value })}>
                <option value="recommend">Recommend Best</option>
                <option value="flight">Flight</option>
                <option value="train">Train</option>
                <option value="bus">Bus</option>
                <option value="car">Personal Car</option>
              </select>
            </div>
            <div>
              <label htmlFor="exp-jtype" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>{t('form.journeyType', 'Journey Type')}</label>
              <select id="exp-jtype" className="explore-control" value={form.journeyType} onChange={(e) => setForm({ ...form, journeyType: e.target.value })}>
                <option value="round_trip">Round Trip</option>
                <option value="one_way">One Way</option>
              </select>
            </div>
            <div>
              <label htmlFor="exp-month" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>{t('form.travelMonth', 'Travel Month')}</label>
              <input
                id="exp-month"
                className="explore-control"
                type="month"
                min={currentMonth}
                value={form.travelMonth}
                onChange={(e) => {
                  const val = e.target.value;
                  const minMonth = getLocalCurrentMonth();
                  setForm({ ...form, travelMonth: val && val < minMonth ? minMonth : val });
                }}
              />
            </div>
          </div>

          <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '1rem', marginTop: '1rem', display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center', marginBottom: '0.9rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginRight: '0.25rem' }}>{t('form.interests', 'Interests')}:</span>
            {INTEREST_OPTIONS.map((tag) => {
              const active = form.interests.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleInterest(tag)}
                  style={{
                    padding: '0.28rem 0.7rem', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                    border: active ? '1px solid #0F766E' : '1px solid #CBD5E1',
                    background: active ? '#0F766E' : '#F8FAFC',
                    color: active ? '#fff' : '#334155',
                    transition: 'all 0.15s ease'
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
              {t('explore.includeIntercity', 'Include intercity journey expenses inside max budget')}
            </label>
            <button type="submit" disabled={loading} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '10px', padding: '0.6rem 1.25rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              {loading ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
              {loading ? t('common.loading', 'Evaluating...') : t('explore.submit', 'Find Destinations')}
            </button>
          </div>
        </form>

        {error && <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', padding: '0.75rem', borderRadius: '12px', marginBottom: '1rem' }}>{error}</div>}

        {result && (
          <div>
            <div style={{ fontSize: '0.8rem', color: '#475569', marginBottom: '0.85rem' }}>
              <strong>{result.feasibleCount}</strong> of {result.recommendations.length} curated destinations fit your budget • {result.disclaimer}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.1rem', alignItems: 'stretch' }}>
              {result.recommendations.map((d) => {
                const overview = cleanOverviewReason(d.reason);
                return (
                  <div key={d.destination} style={{ background: '#fff', border: `1px solid ${d.feasible ? '#E2E8F0' : '#FECACA'}`, borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)' }}>
                    <div>
                      <div style={{ position: 'relative', height: '112px', background: 'linear-gradient(135deg, #0F766E 0%, #115E59 55%, #1E293B 100%)', overflow: 'hidden' }}>
                        {d.image && (
                          <img
                            src={d.image}
                            alt={`Representative view of ${d.destination}`}
                            loading="lazy"
                            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        )}
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(15, 23, 42, 0.58) 0%, rgba(15, 23, 42, 0.12) 60%, rgba(15, 23, 42, 0.22) 100%)' }} />
                        <span style={{
                          position: 'absolute', top: '10px', right: '10px',
                          padding: '0.22rem 0.65rem', borderRadius: '999px', fontSize: '0.74rem', fontWeight: 700,
                          background: d.feasible ? '#ECFDF5' : '#FEF2F2',
                          color: d.feasible ? '#065F46' : '#991B1B',
                          border: `1px solid ${d.feasible ? '#A7F3D0' : '#FECACA'}`,
                          display: 'inline-flex', alignItems: 'center', gap: '0.28rem',
                          whiteSpace: 'nowrap', flexShrink: 0,
                          boxShadow: '0 2px 6px rgba(15, 23, 42, 0.12)'
                        }}>
                          {d.feasible ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                          {d.feasible ? `Match ${d.score}/100` : 'Over Budget'}
                        </span>
                        {d.image && (
                          <span style={{ position: 'absolute', bottom: '6px', right: '8px', background: 'rgba(15,23,42,0.72)', color: '#F8FAFC', fontSize: '0.64rem', padding: '0.12rem 0.42rem', borderRadius: '6px' }}>
                            Representative • {d.imageAttribution || 'Wikimedia Commons'}
                          </span>
                        )}
                      </div>

                      <div style={{ padding: '1rem' }}>
                        <div style={{ marginBottom: '0.45rem' }}>
                          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#0F172A' }}>
                            <MapPin size={16} color="#0F766E" style={{ flexShrink: 0 }} /> {d.destination}
                          </h3>
                          <div style={{ fontSize: '0.78rem', color: '#64748B', marginTop: '0.1rem' }}>
                            {d.region} • Ideal: {d.suggestedDuration}
                          </div>
                        </div>

                        <p style={{
                          fontSize: '0.83rem', color: '#334155', margin: '0.45rem 0 0.6rem', lineHeight: 1.45,
                          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'
                        }}>
                          {overview}
                        </p>

                        {Array.isArray(d.matchedInterests) && d.matchedInterests.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.65rem' }}>
                            {d.matchedInterests.map((tag) => (
                              <span key={tag} style={{ background: '#F0FDFA', color: '#0F766E', border: '1px solid #CCFBF1', fontSize: '0.73rem', fontWeight: 600, padding: '0.12rem 0.5rem', borderRadius: '6px' }}>
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}

                        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.75rem', marginBottom: '0.65rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569' }}>
                              {d.budgetScope === 'complete_journey' ? 'Complete Journey Est.' : 'Destination-Only Est.'}
                            </span>
                            <span style={{ fontSize: '0.88rem', color: '#0F766E', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                              {d.estimatedMax ? formatCostRange(d.estimatedMin, d.estimatedMax, d.currency) : 'Exceeds ceiling'}
                            </span>
                          </div>
                          {d.excludedIntercityCost !== null && d.excludedIntercityCost !== undefined && (
                            <div style={{ fontSize: '0.74rem', color: '#64748B', marginTop: '0.3rem', display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}>
                              <span>Excluded Intercity Transit Ref ({form.journeyType === 'one_way' ? 'One Way' : 'Round Trip'})</span>
                              <strong style={{ color: '#334155', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>~{formatCurrency(d.excludedIntercityCost, d.currency)}</strong>
                            </div>
                          )}
                        </div>

                        {d.scoreBreakdown && (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.4rem', marginBottom: '0.6rem' }}>
                            {[
                              ['Budget', d.scoreBreakdown.budgetScore],
                              ['Interests', d.scoreBreakdown.interestScore],
                              ['Season', d.scoreBreakdown.seasonalScore],
                              ['Duration', d.scoreBreakdown.durationScore]
                            ].map(([label, val]) => (
                              <div key={label} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '0.3rem 0.35rem', textAlign: 'center' }}>
                                <div style={{ fontSize: '0.66rem', color: '#64748B', fontWeight: 600 }}>{label}</div>
                                <div style={{ fontSize: '0.78rem', color: '#0F172A', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{val}</div>
                              </div>
                            ))}
                          </div>
                        )}

                        {(d.durationNote || d.seasonalSuitability) && (
                          <div style={{ display: 'grid', gap: '0.35rem' }}>
                            {d.durationNote && (
                              <div style={{ background: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A', borderRadius: '8px', padding: '0.38rem 0.6rem', fontSize: '0.74rem', lineHeight: 1.35 }}>
                                {d.durationNote}
                              </div>
                            )}
                            {d.seasonalSuitability && (
                              <div style={{ background: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A', borderRadius: '8px', padding: '0.38rem 0.6rem', fontSize: '0.74rem', lineHeight: 1.35 }}>
                                {d.seasonalSuitability}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ padding: '0 1rem 1rem' }}>
                      <button
                        type="button"
                        onClick={() => handlePlanThisTrip(d)}
                        className={`explore-plan-btn${d.feasible ? '' : ' explore-plan-btn--muted'}`}
                      >
                        {t('explore.planTrip', 'Plan This Trip')} <ArrowRight size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default ExploreDestinations;

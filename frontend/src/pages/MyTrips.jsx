import React, { useState, useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { fetchUserTripsAPI, deleteTripAPI, updateTripAPI } from '../services/api';
import ItineraryMap from '../components/ItineraryMap';
import WeatherWidget from '../components/WeatherWidget';
import PackingChecklist from '../components/PackingChecklist';
import BudgetSummaryPanel from '../components/BudgetSummaryPanel';
import AccommodationRecommendations from '../components/AccommodationRecommendations';
import AdaptiveTripAssistant from '../components/AdaptiveTripAssistant';
import SafetyLocalPulse from '../components/SafetyLocalPulse';
import LanguageSelector from '../components/LanguageSelector';
import NotificationBell from '../components/NotificationBell';
import ProfileMenu from '../components/ProfileMenu';
import { getRepresentativeDestinationImage, resolveDestinationImageAsync } from '../utils/itineraryImages';
import { translateTripAPI } from '../services/api';
import { LanguageContext } from '../context/LanguageContext';
import PrintableItinerary from '../components/PrintableItinerary';
import {
  formatCostRange,
  formatCurrency,
  formatActivityCost,
  getCurrencyCode,
  isValidFiniteNumber,
  formatActivityCostLabel
} from '../utils/budgetFormatters';
import { 
  Compass, 
  MapPin, 
  Calendar, 
  Clock, 
  Trash2, 
  ArrowRight, 
  Plus, 
  LogOut,
  Sparkles,
  Coins,
  Users,
  Printer,
  Share2,
  Navigation,
  Briefcase,
  Globe,
  ExternalLink
} from 'lucide-react';

const DestinationCoverBanner = ({ destination, country }) => {
  const [media, setMedia] = useState(() => getRepresentativeDestinationImage(destination));
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setImgFailed(false);
    const sync = getRepresentativeDestinationImage(destination);
    setMedia(sync);
    if (!sync && destination) {
      resolveDestinationImageAsync(destination).then((resolved) => {
        if (active && resolved) setMedia(resolved);
      });
    }
    return () => { active = false; };
  }, [destination]);

  return (
    <div className="trip-card-banner">
      {media?.url && !imgFailed && (
        <>
          <img
            src={media.url}
            alt={media.caption || `Representative view of ${destination}`}
            loading="lazy"
            className="trip-card-banner__img"
            onError={() => setImgFailed(true)}
          />
          <div className="trip-card-banner__scrim" />
        </>
      )}
      <span style={{ position: 'relative', zIndex: 1, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', background: 'rgba(15, 23, 42, 0.62)', backdropFilter: 'blur(4px)', padding: '0.28rem 0.65rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,0.22)' }}>
        {destination}{country ? `, ${country}` : ''}
      </span>
      {media?.url && !imgFailed && (
        <span style={{ position: 'relative', zIndex: 1, fontSize: '0.64rem', background: 'rgba(15, 23, 42, 0.65)', color: '#F1F5F9', padding: '0.14rem 0.45rem', borderRadius: '6px' }}>
          Representative • {media.attribution}
        </span>
      )}
    </div>
  );
};

const MyTrips = () => {
  const { token, logout } = useContext(AuthContext);
  const navigate = useNavigate();

  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [activeDay, setActiveDay] = useState(1);
  const [showMap, setShowMap] = useState(true);
  const [showPackingModal, setShowPackingModal] = useState(false);

  useEffect(() => {
    loadTrips();
  }, [token]);

  const loadTrips = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchUserTripsAPI(token);
      if (response && response.data) {
        setTrips(response.data);
      }
    } catch (err) {
      setError(err.message || 'Failed to load saved trips');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTrip = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this trip itinerary?')) return;

    try {
      await deleteTripAPI(id, token);
      setTrips(trips.filter((t) => t._id !== id));
      if (selectedTrip && selectedTrip._id === id) {
        setSelectedTrip(null);
      }
    } catch (err) {
      alert('Failed to delete trip: ' + err.message);
    }
  };

  const handleUpdatePackingChecklist = async (updatedChecklist) => {
    if (!selectedTrip) return;
    try {
      const updated = {
        ...selectedTrip,
        packingChecklist: updatedChecklist
      };
      setSelectedTrip(updated);
      await updateTripAPI(selectedTrip._id, { packingChecklist: updatedChecklist }, token);
    } catch (err) {
      console.error('Failed to sync checklist:', err);
    }
  };

  const { language, t } = useContext(LanguageContext);
  const [translatedView, setTranslatedView] = useState(null);
  const [translating, setTranslating] = useState(false);

  const handleTranslateSavedTrip = async (targetLang) => {
    if (!selectedTrip) return;
    if (targetLang === 'en') {
      setTranslatedView(null);
      return;
    }
    setTranslating(true);
    try {
      const tr = await translateTripAPI(
        { itinerary: selectedTrip.itinerary, summary: selectedTrip.summary || '', targetLanguage: targetLang },
        token
      );
      setTranslatedView(tr);
    } catch {
      setTranslatedView(null);
    } finally {
      setTranslating(false);
    }
  };

  useEffect(() => {
    setTranslatedView(null);
  }, [selectedTrip?._id]);

  const handleShareWhatsApp = () => {
    if (!selectedTrip) return;
    const currSym = selectedTrip.estimatedCost?.currencySymbol || (selectedTrip.estimatedCost?.currency === 'USD' ? '$' : '₹');
    
    let text = `✈️ *TravelAI Saved Itinerary: ${selectedTrip.destination}*\n`;
    text += `🗓️ *Duration:* ${selectedTrip.duration} Days | 💰 *Tier:* ${selectedTrip.budget?.toUpperCase() || 'MODERATE'}\n`;
    if (selectedTrip.estimatedCost) {
      const curr = getCurrencyCode(selectedTrip.estimatedCost);
      text += `🏷️ *Estimated Total:* ${formatCostRange(selectedTrip.estimatedCost.min, selectedTrip.estimatedCost.max, curr)} (${curr})\n`;
    }
    if (selectedTrip.summary) {
      text += `\n*Overview:* ${selectedTrip.summary}\n`;
    }

    if (selectedTrip.itinerary && selectedTrip.itinerary.length > 0) {
      selectedTrip.itinerary.forEach((dayPlan) => {
        const cleanTitle = dayPlan.title ? dayPlan.title.replace(/^Day\s*\d+\s*:\s*/i, '') : dayPlan.theme;
        text += `\n━━━━━━━━━━━━━━━━━━━━\n`;
        text += `📍 *Day ${dayPlan.day}: ${cleanTitle}*\n`;
        if (dayPlan.activities && dayPlan.activities.length > 0) {
          dayPlan.activities.forEach((act) => {
            text += `• *${act.time}:* ${act.title} (${act.estimatedCost || 'Free'})\n  ${act.description}\n`;
            if (act.tips) {
              text += `  💡 _Tip: ${act.tips}_\n`;
            }
          });
        }
      });
    }

    text += `\n✨ _Planned with TravelAI - Explore Bharat & Beyond_`;

    const encoded = encodeURIComponent(text);
    window.open(`https://api.whatsapp.com/send?text=${encoded}`, '_blank');
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="dashboard-wrapper">
      <div className="glow-orb orb-1"></div>
      <div className="glow-orb orb-2"></div>
      <div className="glow-orb orb-3"></div>

      {/* Navigation Header */}
      <nav className="navbar">
        <div className="navbar-container">
          <div 
            className="logo-container" 
            style={{ margin: 0, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.6rem', background: 'none', WebkitTextFillColor: 'initial' }}
            onClick={() => navigate('/dashboard')}
          >
            <span className="logo-badge">
              <Compass size={20} color="#FFFFFF" />
            </span>
            <span className="logo-wordmark">
              <span className="logo-wordmark-travel">Travel</span>
              <span className="logo-wordmark-ai">AI</span>
            </span>
          </div>

          <ul className="nav-links">
            <li>
              <button 
                onClick={() => navigate('/dashboard')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {t('nav.home', 'Home')}
              </button>
            </li>
            <li>
              <button 
                onClick={() => navigate('/plan-trip')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {t('nav.planTrip', 'Plan Trip')}
              </button>
            </li>
            <li>
              <button 
                onClick={() => navigate('/explore-destinations')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {t('nav.explore', 'Explore')}
              </button>
            </li>
            <li>
              <button 
                onClick={() => navigate('/travel-search')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {t('nav.search', 'Search')}
              </button>
            </li>
            <li>
              <button 
                onClick={() => navigate('/group-trips')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {t('nav.groupTrips', 'Group Trips')}
              </button>
            </li>
            <li>
              <button 
                onClick={() => { setSelectedTrip(null); }}
                className="nav-link active"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {t('nav.myTrips', 'My Trips')}
              </button>
            </li>
            <li><LanguageSelector /></li>
            <li><NotificationBell /></li>
            <li><ProfileMenu /></li>
            <li>
              <button 
                onClick={handleLogout} 
                className="nav-link nav-link-logout btn-logout"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                <LogOut size={16} />
                <span>Logout</span>
              </button>
            </li>
          </ul>
        </div>
      </nav>

      {/* Main Content */}
      <main className="dashboard-main screen-only-view">
        {/* If viewing a selected trip detail */}
        {selectedTrip ? (
          <div className="itinerary-container">
            <div className="itinerary-actions-bar">
              <button 
                onClick={() => setSelectedTrip(null)}
                className="btn btn-secondary"
                style={{ width: 'auto' }}
              >
                ← Back to All Trips
              </button>

              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {/* Packing Checklist */}
                <button
                  onClick={() => setShowPackingModal(true)}
                  className="btn btn-secondary"
                  style={{ width: 'auto' }}
                  title="View / Edit Packing Checklist"
                >
                  <Briefcase size={16} color="#818CF8" />
                  <span>Packing List</span>
                </button>

                {/* Map toggle */}
                <button
                  onClick={() => setShowMap(!showMap)}
                  className="btn btn-secondary"
                  style={{ width: 'auto' }}
                >
                  <Navigation size={16} color="#0284C7" />
                  <span>{showMap ? 'Hide Map' : 'Show Map'}</span>
                </button>

                <button 
                  onClick={handleShareWhatsApp} 
                  className="btn btn-whatsapp"
                  style={{ width: 'auto' }}
                  title="Share complete itinerary on WhatsApp"
                >
                  <Share2 size={16} />
                  <span>WhatsApp</span>
                </button>

                <button 
                  onClick={() => window.print()} 
                  className="btn btn-secondary"
                  style={{ width: 'auto' }}
                  title="Print all days of this trip"
                >
                  <Printer size={16} />
                  <span>Print</span>
                </button>

                <button 
                  onClick={(e) => handleDeleteTrip(selectedTrip._id, e)}
                  className="btn btn-danger"
                  style={{ width: 'auto', color: '#DC2626', background: '#FEF2F2', border: '1px solid #FECACA' }}
                >
                  <Trash2 size={16} color="#DC2626" />
                  <span>Delete</span>
                </button>
              </div>
            </div>

            {/* Weather Radar Card */}
            <WeatherWidget 
              destination={selectedTrip.destination} 
              initialData={selectedTrip.weatherSnapshot} 
            />

            {/* Interactive Map */}
            {showMap && (
              <ItineraryMap
                itinerary={selectedTrip.itinerary || []}
                activeDay={activeDay}
                destination={selectedTrip.destination}
                coordinates={selectedTrip.coordinates}
              />
            )}

            <div className="itinerary-hero">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                <h1 className="hero-title" style={{ fontSize: '2.4rem', marginBottom: '0.5rem' }}>
                  {selectedTrip.source ? `${selectedTrip.source} → ` : ''}{selectedTrip.destination}{selectedTrip.country ? `, ${selectedTrip.country}` : ''}
                </h1>
                {selectedTrip.planType && (
                  <span className={`badge ${selectedTrip.planType === 'enhanced' ? 'badge-upgrade' : 'badge-strict'}`} style={{ fontSize: '0.85rem', padding: '0.35rem 0.9rem' }}>
                    {selectedTrip.planType === 'enhanced' ? '✨ Enhanced Travel Plan' : '🛡️ Primary Travel Plan'}
                  </span>
                )}
              </div>

              <div className="itinerary-badges">
                <span className="hero-pill">
                  <Calendar size={14} color="#FF8A3D" />
                  <span>{selectedTrip.duration} Days</span>
                </span>
                <span className="hero-pill">
                  <Coins size={14} color="#10B981" />
                  <span style={{ textTransform: 'capitalize' }}>{selectedTrip.budget} Tier</span>
                </span>
                <span className="hero-pill">
                  <Users size={14} color="#F59E0B" />
                  <span style={{ textTransform: 'capitalize' }}>
                    {(() => {
                      const c = selectedTrip.travelerCount || 1;
                      return `${c} ${c === 1 ? 'Traveler' : 'Travelers'} (${selectedTrip.travelers || 'solo'})`;
                    })()}
                  </span>
                </span>
                {selectedTrip.transportPreference && (
                  <span className="hero-pill">
                    <span style={{ textTransform: 'capitalize' }}>
                      {selectedTrip.transportPreference.replace('_', ' ')} ({selectedTrip.journeyType === 'one_way' ? 'One Way' : 'Round Trip'})
                    </span>
                  </span>
                )}
                {selectedTrip.generationSource && (
                  <span className="hero-pill" style={{ borderColor: 'rgba(56, 189, 248, 0.4)', color: '#38BDF8' }}>
                    <span>
                      {selectedTrip.generationSource === 'ai-grounded' ? 'Live Web Grounded' :
                       selectedTrip.generationSource === 'groq-standard' ? 'Groq AI' :
                       selectedTrip.generationSource === 'ai-standard' ? 'Gemini AI' : 'Curated Engine'}
                    </span>
                  </span>
                )}
              </div>

              {(translatedView?.summary || selectedTrip.summary) && (
                <p className="itinerary-summary">{translatedView?.summary || selectedTrip.summary}</p>
              )}

              {/* Representative Destination Image & Optional Presentation Translation */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.85rem' }}>
                {(() => {
                  const media = getRepresentativeDestinationImage(selectedTrip.destination);
                  if (!media) return <span />;
                  return (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '0.4rem 0.65rem' }}>
                      <img src={media.url} alt={media.caption} loading="lazy" style={{ width: '56px', height: '40px', objectFit: 'cover', borderRadius: '6px' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                      <div style={{ fontSize: '0.73rem', color: '#475569' }}>
                        <strong>{media.caption}</strong> (Representative photo • {media.attribution}, {media.license})
                      </div>
                    </div>
                  );
                })()}
                <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.75rem', color: '#64748B' }}>View Itinerary In:</span>
                  {['en', 'hi', 'te'].map((lng) => (
                    <button
                      key={lng}
                      type="button"
                      disabled={translating}
                      onClick={() => handleTranslateSavedTrip(lng)}
                      style={{
                        padding: '0.22rem 0.55rem', borderRadius: '6px', fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer',
                        border: '1px solid #CBD5E1',
                        background: (translatedView?.language || 'en') === lng ? '#0F766E' : '#fff',
                        color: (translatedView?.language || 'en') === lng ? '#fff' : '#334155'
                      }}
                    >
                      {lng.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              {/* Estimated Cost Breakdown */}
              {selectedTrip.estimatedCost && (
                <BudgetSummaryPanel
                  estimatedCost={selectedTrip.estimatedCost}
                  maxBudget={selectedTrip.maxBudget ?? null}
                  planType={selectedTrip.planType || null}
                  fallbackCurrency={getCurrencyCode(selectedTrip.estimatedCost)}
                  hasSource={Boolean(selectedTrip.source)}
                  includeIntercityInBudget={Boolean(selectedTrip.includeIntercityInBudget)}
                />
              )}

              {/* Upgrade Details when Enhanced Plan was saved */}
              {selectedTrip.planType === 'enhanced' && selectedTrip.upgradeDetails && (
                <div className="budget-notes-box" style={{ marginTop: '0.75rem' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.84rem', color: '#92400E', marginBottom: '0.25rem' }}>
                    Enhanced Upgrade Summary
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {isValidFiniteNumber(selectedTrip.upgradeDetails.totalExtra)
                      ? `Upgrade delta vs. strict plan: ${formatCurrency(selectedTrip.upgradeDetails.totalExtra, getCurrencyCode(selectedTrip.estimatedCost))}`
                      : 'Upgrade delta unavailable'}
                    {isValidFiniteNumber(selectedTrip.upgradeDetails.extraPerPerson)
                      ? ` (${formatCurrency(selectedTrip.upgradeDetails.extraPerPerson, getCurrencyCode(selectedTrip.estimatedCost))}/person)`
                      : ''}
                  </div>
                </div>
              )}
            </div>

            <AccommodationRecommendations
              recommendations={selectedTrip.accommodationRecommendations || null}
              destination={selectedTrip.destination}
              country={selectedTrip.country || 'India'}
              planType={selectedTrip.planType || 'strict'}
              preferredTier={selectedTrip.budget || 'moderate'}
              estimatedCost={selectedTrip.estimatedCost}
              travelerCount={selectedTrip.travelerCount || 1}
              duration={selectedTrip.duration || 3}
              currency={getCurrencyCode(selectedTrip.estimatedCost)}
              dateMode={selectedTrip.dateMode || null}
              startDate={selectedTrip.startDate || null}
              endDate={selectedTrip.endDate || null}
              token={token}
            />

            <AdaptiveTripAssistant
              trip={selectedTrip}
              token={token}
              onTripUpdated={(updated) => {
                setSelectedTrip(updated);
                setTrips((prev) => prev.map((t) => (t._id === updated._id ? updated : t)));
              }}
            />

            <SafetyLocalPulse
              destination={selectedTrip.destination}
              country={selectedTrip.country || 'India'}
              weather={selectedTrip.weatherSnapshot || null}
              itinerary={selectedTrip.itinerary || []}
            />

            {/* Information Sources & Citations if present */}
            {Array.isArray(selectedTrip.sources) && selectedTrip.sources.length > 0 && (
              <div className="grounding-sources-section">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#93C5FD', fontSize: '0.85rem', fontWeight: 600 }}>
                  <Globe size={15} />
                  <span>Information Sources & Live Grounding:</span>
                </div>
                <div className="sources-chips-row">
                  {selectedTrip.sources.map((src, i) => (
                    <a
                      key={i}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="source-link-chip"
                      title={src.url}
                    >
                      <span>{src.title || 'Source'}</span>
                      <ExternalLink size={12} />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Day Selector Navigation */}
            {(translatedView?.itinerary || selectedTrip.itinerary) && (translatedView?.itinerary || selectedTrip.itinerary).length > 0 && (
              <div style={{ marginTop: '2rem' }}>
                {translatedView?.fallbackUsed && translatedView?.message && (
                  <div style={{ fontSize: '0.76rem', color: '#B45309', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '8px', padding: '0.4rem 0.7rem', marginBottom: '0.75rem' }}>
                    {translatedView.message}
                  </div>
                )}
                <div className="days-nav">
                  {(translatedView?.itinerary || selectedTrip.itinerary).map((dayPlan) => (
                    <button
                      key={dayPlan.day}
                      className={`day-tab-btn ${activeDay === dayPlan.day ? 'active' : ''}`}
                      onClick={() => setActiveDay(dayPlan.day)}
                    >
                      Day {dayPlan.day}
                    </button>
                  ))}
                  <button
                    className={`day-tab-btn ${activeDay === 'all' ? 'active' : ''}`}
                    onClick={() => setActiveDay('all')}
                  >
                    View All Days
                  </button>
                </div>

                {/* Day Details */}
                {(translatedView?.itinerary || selectedTrip.itinerary).map((dayPlan) => {
                  const isVisibleOnScreen = activeDay === 'all' || activeDay === dayPlan.day;
                  const cleanTitle = dayPlan.title ? dayPlan.title.replace(/^Day\s*\d+\s*:\s*/i, '') : dayPlan.theme;

                  return (
                    <div 
                      key={dayPlan.day} 
                      className={`day-plan-card ${isVisibleOnScreen ? '' : 'screen-hidden-day'}`}
                    >
                      <h2 className="day-plan-title">
                        Day {dayPlan.day}: {cleanTitle}
                      </h2>
                      {dayPlan.theme && (
                        <p className="day-plan-theme">Theme: {dayPlan.theme}</p>
                      )}

                      <div className="activities-timeline">
                        {dayPlan.activities && dayPlan.activities.map((act, index) => {
                          const timeLower = (act.time || '').toLowerCase();
                          const badgeClass = 
                            timeLower.includes('morning') ? 'morning' :
                            timeLower.includes('afternoon') ? 'afternoon' : 'evening';

                          return (
                            <div key={index} className="activity-card">
                              <div className="activity-header">
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                  <span className={`time-badge ${badgeClass}`}>
                                    <Clock size={12} />
                                    <span>{act.time}</span>
                                  </span>
                                  <h3 className="activity-title">{act.title}</h3>
                                </div>
                                {act.estimatedCost && (
                                  <span className="cost-tag">
                                    {formatActivityCostLabel(act)}
                                  </span>
                                )}
                              </div>

                              {act.location && (
                                <div className="activity-location">
                                  <MapPin size={14} color="#FF8A3D" />
                                  <span>{act.location}</span>
                                </div>
                              )}

                              <p className="activity-desc">{act.description}</p>

                              {act.tips && (
                                <div className="activity-tip">
                                  <Sparkles size={14} style={{ flexShrink: 0, marginTop: '2px', color: '#FF8A3D' }} />
                                  <span><strong>Insider Tip:</strong> {act.tips}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Modal: Packing Checklist */}
            {showPackingModal && (
              <PackingChecklist
                checklist={selectedTrip.packingChecklist || []}
                destination={selectedTrip.destination}
                onUpdateChecklist={handleUpdatePackingChecklist}
                onClose={() => setShowPackingModal(false)}
              />
            )}
          </div>
        ) : (
          /* Trips Grid Overview */
          <div style={{ maxWidth: '1050px', margin: '0 auto' }}>
            <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '2rem' }}>
              <div>
                <h1 className="hero-title" style={{ fontSize: '2.2rem', marginBottom: '0.4rem' }}>
                  My Saved Trips
                </h1>
                <p className="hero-subtitle" style={{ fontSize: '1rem', margin: 0 }}>
                  Review, print, and export your curated holiday itineraries.
                </p>
              </div>

              <button 
                onClick={() => navigate('/plan-trip')}
                className="btn btn-primary"
                style={{ width: 'auto' }}
              >
                <Plus size={16} />
                <span>Plan New Trip</span>
              </button>
            </div>

            {loading && (
              <div style={{ textAlign: 'center', padding: '4rem 0' }}>
                <div className="spinner" style={{ margin: '0 auto' }}></div>
                <p style={{ marginTop: '1rem', color: 'var(--text-secondary)' }}>Loading your saved itineraries...</p>
              </div>
            )}

            {error && (
              <div className="alert alert-error">
                <span>{error}</span>
              </div>
            )}

            {!loading && trips.length === 0 && (
              <div className="empty-trips-card">
                <Compass size={48} color="#FF6B00" style={{ margin: '0 auto 1rem', opacity: 0.8 }} />
                <h3 style={{ fontSize: '1.4rem', marginBottom: '0.5rem', fontWeight: 600 }}>No Saved Trips Yet</h3>
                <p style={{ color: 'var(--text-secondary)', maxWidth: '450px', margin: '0 auto 1.5rem', lineHeight: 1.6 }}>
                  You haven't generated or saved any travel itineraries yet. Start planning your personalized trip to Goa, Manali, Kerala, or abroad!
                </p>
                <button 
                  onClick={() => navigate('/plan-trip')}
                  className="btn btn-primary"
                  style={{ width: 'auto', padding: '0.75rem 2rem' }}
                >
                  <Sparkles size={16} />
                  <span>Start Planning</span>
                </button>
              </div>
            )}

            {!loading && trips.length > 0 && (
              <div className="trips-grid-alpine">
                {trips.map((trip) => {
                  const currCode = getCurrencyCode(trip.estimatedCost);
                  return (
                    <div 
                      key={trip._id}
                      className="trip-card-alpine"
                      onClick={() => {
                        setSelectedTrip(trip);
                        setActiveDay(1);
                      }}
                    >
                      <DestinationCoverBanner destination={trip.destination} country={trip.country} />

                      <div style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', marginBottom: '0.65rem' }}>
                          <h3 className="saved-trip-title" style={{ margin: 0, color: '#0F172A' }}>
                            {trip.source ? `${trip.source} → ` : ''}{trip.destination}
                          </h3>
                          <button
                            className="btn-delete-trip"
                            onClick={(e) => handleDeleteTrip(trip._id, e)}
                            title="Delete itinerary"
                            style={{ color: '#94A3B8', padding: '0.35rem', borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer' }}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>

                        <div className="saved-trip-meta" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.75rem' }}>
                          <span className="saved-trip-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.76rem', background: '#F1F5F9', color: '#334155', padding: '0.25rem 0.55rem', borderRadius: '999px' }}>
                            <Calendar size={12} color="#0F766E" />
                            <span>{trip.duration} {trip.duration === 1 ? 'Day' : 'Days'}</span>
                          </span>
                          <span className="saved-trip-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.76rem', background: '#F1F5F9', color: '#334155', padding: '0.25rem 0.55rem', borderRadius: '999px', textTransform: 'capitalize' }}>
                            <Sparkles size={12} color="#F59E0B" />
                            <span>{trip.budget} Tier</span>
                          </span>
                          <span className="saved-trip-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.76rem', background: '#F1F5F9', color: '#334155', padding: '0.25rem 0.55rem', borderRadius: '999px', textTransform: 'capitalize' }}>
                            <Users size={12} color="#0284C7" />
                            <span>{trip.travelerCount || 1} {trip.travelers || 'traveler'}</span>
                          </span>
                          {trip.transportPreference && (
                            <span className="saved-trip-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.76rem', background: '#ECFDF5', color: '#0F766E', padding: '0.25rem 0.55rem', borderRadius: '999px', textTransform: 'capitalize' }}>
                              <span>{trip.transportPreference.replace('_', ' ')}</span>
                            </span>
                          )}
                        </div>

                        {trip.summary && (
                          <p className="saved-trip-summary" style={{ color: '#475569', fontSize: '0.84rem', lineHeight: 1.5, flex: 1 }}>
                            {trip.summary}
                          </p>
                        )}

                        <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '0.85rem', marginTop: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
                          <div>
                            <div style={{ fontSize: '0.72rem', color: '#64748B' }}>Estimated Cost</div>
                            <div className="saved-trip-price budget-tabular" style={{ fontWeight: 700, color: '#0F172A', fontSize: '0.98rem' }}>
                              {formatCostRange(trip.estimatedCost?.min, trip.estimatedCost?.max, currCode, 'Unavailable')}
                            </div>
                          </div>

                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: '#ECFDF5', color: '#0F766E', padding: '0.45rem 0.85rem', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 600 }}>
                            <span>View Details</span>
                            <ArrowRight size={14} />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {selectedTrip && (
        <PrintableItinerary
          plan={selectedTrip}
          planType={selectedTrip.planType || 'strict'}
          country={selectedTrip.country}
          maxBudget={selectedTrip.maxBudget ?? null}
          weather={selectedTrip.weatherSnapshot}
          packingChecklist={selectedTrip.packingChecklist || []}
          startDate={selectedTrip.startDate}
          endDate={selectedTrip.endDate}
        />
      )}
    </div>
  );
};

export default MyTrips;

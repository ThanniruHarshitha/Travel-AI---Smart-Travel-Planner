import React, { useState, useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { fetchUserTripsAPI, deleteTripAPI, updateTripAPI } from '../services/api';
import ItineraryMap from '../components/ItineraryMap';
import WeatherWidget from '../components/WeatherWidget';
import PackingChecklist from '../components/PackingChecklist';
import BudgetSummaryPanel from '../components/BudgetSummaryPanel';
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
            style={{ margin: 0, cursor: 'pointer' }}
            onClick={() => navigate('/dashboard')}
          >
            <Compass size={28} color="#FF6B00" />
            <span>TravelAI</span>
            <span className="logo-accent-dots" title="Bharat Edition">
              <span className="logo-dot saffron"></span>
              <span className="logo-dot emerald"></span>
            </span>
          </div>

          <ul className="nav-links">
            <li>
              <button 
                onClick={() => navigate('/dashboard')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                Home
              </button>
            </li>
            <li>
              <button 
                onClick={() => navigate('/plan-trip')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                Plan Trip (₹)
              </button>
            </li>
            <li>
              <button 
                onClick={() => { setSelectedTrip(null); }}
                className="nav-link active"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                My Trips
              </button>
            </li>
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
                  style={{ width: 'auto' }}
                >
                  <Trash2 size={16} />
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
                  {selectedTrip.destination}{selectedTrip.country ? `, ${selectedTrip.country}` : ''}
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

              {selectedTrip.summary && (
                <p className="itinerary-summary">{selectedTrip.summary}</p>
              )}

              {/* Estimated Cost Breakdown */}
              {selectedTrip.estimatedCost && (
                <BudgetSummaryPanel
                  estimatedCost={selectedTrip.estimatedCost}
                  maxBudget={selectedTrip.maxBudget ?? null}
                  planType={selectedTrip.planType || null}
                />
              )}

              {/* Upgrade Details when Enhanced Plan was saved */}
              {selectedTrip.planType === 'enhanced' && selectedTrip.upgradeDetails && (
                <div className="budget-notes-box" style={{ marginTop: '0.75rem' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.84rem', color: '#FBBF24', marginBottom: '0.25rem' }}>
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
            {selectedTrip.itinerary && selectedTrip.itinerary.length > 0 && (
              <div style={{ marginTop: '2rem' }}>
                <div className="days-nav">
                  {selectedTrip.itinerary.map((dayPlan) => (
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
                {selectedTrip.itinerary.map((dayPlan) => {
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
              <div className="trips-grid">
                {trips.map((trip) => {
                  const currCode = getCurrencyCode(trip.estimatedCost);
                  return (
                    <div 
                      key={trip._id}
                      className="saved-trip-card"
                      onClick={() => {
                        setSelectedTrip(trip);
                        setActiveDay(1);
                      }}
                    >
                      <div className="saved-trip-header">
                        <h3 className="saved-trip-title">{trip.destination}</h3>
                        <button
                          className="btn-delete-trip"
                          onClick={(e) => handleDeleteTrip(trip._id, e)}
                          title="Delete itinerary"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>

                      <div className="saved-trip-meta">
                        <span className="saved-trip-pill">
                          <Calendar size={13} color="#FF8A3D" />
                          <span>{trip.duration} Days</span>
                        </span>
                        <span className="saved-trip-pill" style={{ textTransform: 'capitalize' }}>
                          <Coins size={13} color="#10B981" />
                          <span>{trip.budget} Tier</span>
                        </span>
                        <span className="saved-trip-pill" style={{ textTransform: 'capitalize' }}>
                          <Users size={13} color="#F59E0B" />
                          <span>{trip.travelerCount || 1} {trip.travelers || 'traveler'}</span>
                        </span>
                      </div>

                      {trip.summary && (
                        <p className="saved-trip-summary">
                          {trip.summary}
                        </p>
                      )}

                      <div className="saved-trip-footer">
                        <div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Estimated Cost</div>
                          <div className="saved-trip-price">
                            {formatCostRange(trip.estimatedCost?.min, trip.estimatedCost?.max, currCode, 'Unavailable')}
                          </div>
                        </div>

                        <div className="btn-view-details">
                          <span>View Details</span>
                          <ArrowRight size={15} />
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

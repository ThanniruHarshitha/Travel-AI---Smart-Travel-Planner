import React, { useContext, useState } from 'react';
import { AuthContext } from '../context/AuthContext';
import LanguageSelector from '../components/LanguageSelector';
import ProfileMenu from '../components/ProfileMenu';
import { useNavigate } from 'react-router-dom';
import {
  Compass,
  Map,
  Globe,
  Coins,
  CloudSun,
  Briefcase,
  Plane,
  LogOut,
  Sparkles,
  ArrowRight,
  MapPin
} from 'lucide-react';

const popularCircuits = [
  { name: 'Golden Triangle (Delhi-Agra-Jaipur)', dest: 'Jaipur, Rajasthan', days: 4, icon: '🏛️' },
  { name: 'South India Temple Trail', dest: 'Madurai & Rameshwaram, Tamil Nadu', days: 5, icon: '🛕' },
  { name: 'Himalayan Thrills (Manali-Kasol)', dest: 'Manali, Himachal Pradesh', days: 4, icon: '🏔️' },
  { name: 'Goan Beach Chill & Konkan Coast', dest: 'Goa', days: 3, icon: '🏖️' }
];

const topDestinations = [
  {
    id: 'goa',
    name: 'Goa',
    state: 'Coastal Paradise',
    price: '₹4,999',
    duration: 3,
    vibe: 'Beaches & Shacks',
    highlights: 'Palolem Beach, Dudhsagar Falls, Fontainhas Latin Quarter & sunset shacks.',
    image: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=900&q=80'
  },
  {
    id: 'manali',
    name: 'Manali',
    state: 'Himachal Pradesh',
    price: '₹6,499',
    duration: 4,
    vibe: 'Snow & Adventure',
    highlights: 'Solang Valley, Atal Tunnel, Old Manali Cafes & Jogini Waterfalls.',
    image: 'https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?auto=format&fit=crop&w=900&q=80'
  },
  {
    id: 'kerala',
    name: 'Kerala',
    state: "God's Own Country",
    price: '₹7,999',
    duration: 4,
    vibe: 'Backwaters & Tea Hills',
    highlights: 'Alleppey Kettuvallam houseboats, Munnar misty estates & Ayurvedic retreats.',
    image: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=900&q=80'
  },
  {
    id: 'jaipur',
    name: 'Jaipur',
    state: 'Royal Rajasthan',
    price: '₹4,499',
    duration: 3,
    vibe: 'Forts & Heritage',
    highlights: 'Amber Fort, Hawa Mahal, Nahargarh sunset & authentic Dal Baati Churma.',
    image: 'https://images.unsplash.com/photo-1599661046289-e31897846e41?auto=format&fit=crop&w=900&q=80'
  },
  {
    id: 'ladakh',
    name: 'Ladakh',
    state: 'Land of High Passes',
    price: '₹12,999',
    duration: 5,
    vibe: 'High-Altitude Wonder',
    highlights: 'Pangong Tso Blue Lake, Nubra Valley sand dunes & Thiksey Monastery.',
    image: 'https://images.unsplash.com/photo-1581793745862-99fde7fa73d2?auto=format&fit=crop&w=900&q=80'
  },
  {
    id: 'varanasi',
    name: 'Varanasi',
    state: 'Spiritual Capital',
    price: '₹3,999',
    duration: 3,
    vibe: 'Ghats & Mysticism',
    highlights: 'Ganga Maha Aarti at Dashashwamedh, Kashi Vishwanath & sunrise boat rides.',
    image: 'https://images.unsplash.com/photo-1561361513-2d000a50f0dc?auto=format&fit=crop&w=900&q=80'
  }
];

const budgetTiers = [
  {
    max: 5000,
    label: '₹2,000 - ₹5,000',
    tier: 'Backpacker / Budget',
    budgetVal: 'budget',
    destinations: ['Rishikesh River Camps', 'Gokarna Beach Hostels', 'Lonavala & Pune Forts'],
    description: 'Perfect for quick weekend escapes, hostel stays (Zostel), authentic local dhabas, and state express transit.'
  },
  {
    max: 15000,
    label: '₹5,000 - ₹15,000',
    tier: 'Comfort / Explorer',
    budgetVal: 'moderate',
    destinations: ['Jaipur Heritage Haveli', 'Goa Beach Weekend', 'Pondicherry French Quarter'],
    description: 'Stay in boutique 3-star heritage homestays, savor regional specialty cafes, and use app cabs (Ola/Uber).'
  },
  {
    max: 30000,
    label: '₹15,000 - ₹30,000',
    tier: 'Premium / Leisure',
    budgetVal: 'moderate',
    destinations: ['Kerala Houseboat Cruise', 'Manali Apple Chalet', 'Coorg Coffee Plantation'],
    description: 'Charming private villas, authentic Ayurvedic therapies, chef dinners, and private cab transfers.'
  },
  {
    max: 60000,
    label: '₹30,000 - ₹50,000+',
    tier: 'Royal Luxury / Grand Expedition',
    budgetVal: 'luxury',
    destinations: ['Udaipur Lake Palace', 'Ladakh Luxury Glamping', 'Andaman Scuba Island Resort'],
    description: '5-star royal palace suites, bespoke private chauffeur transport, private sunset cruises, and fine dining.'
  }
];

const Dashboard = () => {
  const { user, logout } = useContext(AuthContext);
  const navigate = useNavigate();

  // Weekend estimator budget slider state (₹2,000 to ₹50,000)
  const [sliderValue, setSliderValue] = useState(12000);

  const currentTier = budgetTiers.find((t) => sliderValue <= t.max) || budgetTiers[budgetTiers.length - 1];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handlePlanDestination = (destinationName, durationDays = 3, budgetPreference = 'moderate') => {
    navigate('/plan-trip', {
      state: {
        destination: destinationName,
        duration: durationDays,
        budget: budgetPreference
      }
    });
  };

  // Original 6 Core Modules as specified
  const modules = [
    {
      id: 'plan-trip',
      title: 'Plan My Trip',
      description: 'Create a personalized travel itinerary with the help of artificial intelligence tailored to your travel style.',
      icon: <Map className="text-amber-500" size={24} />,
      badge: 'AI Powered (₹)',
      active: true,
      route: '/plan-trip'
    },
    {
      id: 'explore',
      title: 'Explore Destinations',
      description: 'Discover curated travel destinations globally and across India based on your personal interests, activities, and budget.',
      icon: <Globe className="text-sky-400" size={24} />,
      badge: 'Curated Hubs',
      active: true,
      action: 'scrollToDestinations'
    },
    {
      id: 'budget',
      title: 'Budget Planner',
      description: 'Estimate your complete travel expenses and get optimizations to save on hotels, flights, and food in ₹ INR.',
      icon: <Coins className="text-emerald-400" size={24} />,
      badge: 'Live ₹ Estimator',
      active: true,
      action: 'scrollToEstimator'
    },
    {
      id: 'weather',
      title: 'Weather & Travel Assistant',
      description: 'Get weather forecasts and intelligent clothing/travel suggestions for your specific destination days ahead.',
      icon: <CloudSun className="text-amber-400" size={24} />,
      badge: 'Live Radar & Advisory',
      active: true,
      route: '/plan-trip'
    },
    {
      id: 'packing',
      title: 'Smart Packing',
      description: 'Generate a personalized packing checklist dynamically configured for your destination weather and activities.',
      icon: <Briefcase className="text-indigo-400" size={24} />,
      badge: 'Smart Checklist',
      active: true,
      route: '/plan-trip'
    },
    {
      id: 'booking',
      title: 'Flights & Hotels',
      description: 'Quickly access verified booking links for IRCTC trains, Google Flights, and hotels for your planned trips.',
      icon: <Plane className="text-rose-400" size={24} />,
      badge: 'Booking Hub',
      active: true,
      action: 'openBookingHub'
    },
  ];

  const handleModuleClick = (mod) => {
    if (mod.route) {
      navigate(mod.route);
    } else if (mod.action === 'scrollToDestinations') {
      const el = document.getElementById('popular-destinations');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    } else if (mod.action === 'scrollToEstimator') {
      const el = document.getElementById('budget-estimator');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    } else if (mod.action === 'openBookingHub') {
      window.open('https://www.google.com/travel/flights', '_blank');
    }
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
                className="nav-link active"
                style={{ border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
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
                Plan Trip
              </button>
            </li>
            <li>
              <button
                onClick={() => navigate('/explore-destinations')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                Explore
              </button>
            </li>
            <li>
              <button
                onClick={() => navigate('/travel-search')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                Search
              </button>
            </li>
            <li>
              <button
                onClick={() => navigate('/group-trips')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                Group Trips
              </button>
            </li>
            <li>
              <button
                onClick={() => navigate('/my-trips')}
                className="nav-link"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                My Trips
              </button>
            </li>
            <li><LanguageSelector /></li>
            <li><ProfileMenu /></li>
            <li>
              <button
                onClick={handleLogout}
                className="nav-link nav-link-logout btn-logout"
                id="logout-button"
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
      <main className="dashboard-main">
        {/* ================= HERO BANNER ================= */}
        <section
          className="dashboard-hero"
          style={{
            backgroundImage: `url('https://images.unsplash.com/photo-1548013146-72479768bada?auto=format&fit=crop&w=1600&q=80')`
          }}
        >
          <div className="hero-overlay"></div>
          <div className="hero-content">
            <div className="hero-badge-tag">
              <Sparkles size={14} color="#FF8A3D" />
              <span>Smart Travel Planner • Bharat Edition</span>
            </div>

            <h1 className="hero-title">
              Explore Bharat & Beyond with AI
            </h1>

            <p className="hero-subtitle">
              Personalized itineraries tailored for Indian travelers — from weekend getaways to international expeditions.
            </p>

            <div className="hero-ctas">
              <button
                className="btn btn-primary"
                onClick={() => navigate('/plan-trip')}
                id="cta-start-trip"
              >
                <Sparkles size={18} />
                <span>Start AI Trip Planner (₹)</span>
              </button>

              <button
                className="btn btn-secondary"
                onClick={() => {
                  const el = document.getElementById('popular-destinations');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                <Globe size={18} color="#FF8A3D" />
                <span>Explore Popular Destinations</span>
              </button>
            </div>
          </div>
        </section>

        {/* ================= RESTORED 6 CORE MODULE CARDS GRID ================= */}
        <section>
          <div className="section-header-row">
            <div>
              <h2 className="section-title">Smart Travel Suite</h2>
              <p className="section-desc">Complete toolkit designed for seamless Indian travel planning</p>
            </div>
          </div>

          <div className="modules-grid">
            {modules.map((mod, idx) => {
              const accents = [
                { border: '#0F766E', bg: '#CCFBF1', color: '#0F766E' },
                { border: '#D97706', bg: '#FEF3C7', color: '#B45309' },
                { border: '#0284C7', bg: '#E0F2FE', color: '#0369A1' },
                { border: '#4F46E5', bg: '#E0E7FF', color: '#4338CA' }
              ];
              const accent = accents[idx % accents.length];
              return (
                <div
                  key={mod.id}
                  className={`module-card ${mod.active ? 'active-module-card' : ''}`}
                  onClick={() => mod.active && handleModuleClick(mod)}
                  style={{ cursor: mod.active ? 'pointer' : 'default', borderTop: `3px solid ${accent.border}` }}
                  id={`module-card-${mod.id}`}
                >
                  <div className="card-header-icon" style={{ background: accent.bg, color: accent.color }}>
                    {mod.icon}
                  </div>
                  <h3 className="module-title">{mod.title}</h3>
                  <p className="module-desc">{mod.description}</p>
                  <div className="card-footer">
                    <span className={`badge ${mod.active ? 'badge-active' : 'badge-coming-soon'}`}>
                      {mod.active && <Sparkles size={12} style={{ marginRight: '4px' }} />}
                      {mod.badge}
                    </span>
                    {mod.active && (
                      <span style={{ color: accent.color, display: 'flex', alignItems: 'center', gap: '0.2rem', fontSize: '0.85rem', fontWeight: 600 }}>
                        Explore <ArrowRight size={14} />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ================= POPULAR DOMESTIC CIRCUITS ================= */}
        <section>
          <div className="section-header-row">
            <div>
              <h2 className="section-title">Popular Domestic Circuits</h2>
              <p className="section-desc">One-click planning for India's most celebrated travel corridors</p>
            </div>
          </div>

          <div className="circuits-container">
            {popularCircuits.map((circuit, idx) => (
              <button
                key={idx}
                className="circuit-pill"
                onClick={() => handlePlanDestination(circuit.dest, circuit.days)}
              >
                <span>{circuit.icon}</span>
                <span>{circuit.name}</span>
                <ArrowRight size={14} style={{ opacity: 0.6 }} />
              </button>
            ))}
          </div>
        </section>

        {/* ================= TOP INDIAN DESTINATIONS SHOWCASE ================= */}
        <section id="popular-destinations">
          <div className="section-header-row">
            <div>
              <h2 className="section-title">Top Indian Destinations</h2>
              <p className="section-desc">Handcrafted AI travel itineraries starting from iconic Indian hubs</p>
            </div>
            <button
              className="btn btn-secondary"
              style={{ width: 'auto', padding: '0.5rem 1rem', fontSize: '0.85rem' }}
              onClick={() => navigate('/plan-trip')}
            >
              <span>Custom Destination</span>
              <ArrowRight size={14} />
            </button>
          </div>

          <div className="destinations-grid">
            {topDestinations.map((dest) => (
              <div
                key={dest.id}
                className="destination-card"
                style={{ backgroundImage: `url('${dest.image}')` }}
                onClick={() => handlePlanDestination(dest.name, dest.duration)}
                id={`destination-card-${dest.id}`}
              >
                <div className="dest-top-badges">
                  <span className="dest-vibe-tag">{dest.vibe}</span>
                  <span className="dest-price-badge">Starting at {dest.price}</span>
                </div>

                <div className="dest-content">
                  <h3 className="dest-name">{dest.name}</h3>
                  <div className="dest-state">
                    <MapPin size={13} color="#99F6E4" />
                    <span>{dest.state} • {dest.duration} Days</span>
                  </div>
                  <p className="dest-highlights">{dest.highlights}</p>
                  <button className="dest-action-btn">
                    <span>Plan This Trip</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ================= WEEKEND GETAWAY ESTIMATOR WIDGET ================= */}
        <section id="budget-estimator">
          <div className="section-header-row">
            <div>
              <h2 className="section-title">Weekend Getaway Estimator</h2>
              <p className="section-desc">Drag your target budget to see what adventures are possible</p>
            </div>
          </div>

          <div className="estimator-card">
            <div className="estimator-grid">
              <div className="estimator-slider-control">
                <div className="estimator-budget-display">
                  <span style={{ fontSize: '1.2rem', color: 'var(--text-secondary)' }}>Budget:</span>
                  <span className="estimator-amount">₹{sliderValue.toLocaleString('en-IN')}</span>
                  <span className="estimator-tier-tag">{currentTier.tier}</span>
                </div>

                <input
                  type="range"
                  min="2000"
                  max="50000"
                  step="1000"
                  value={sliderValue}
                  onChange={(e) => setSliderValue(Number(e.target.value))}
                  className="estimator-slider"
                  id="budget-slider"
                />

                <div className="estimator-ticks">
                  <span>₹2,000 (Hostels)</span>
                  <span>₹15,000 (Boutique)</span>
                  <span>₹30,000 (Heritage)</span>
                  <span>₹50,000+ (Royal)</span>
                </div>

                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                  {currentTier.description}
                </p>
              </div>

              <div className="estimator-preview-box">
                <h4 className="preview-title">Recommended Getaways in this Range</h4>
                <div className="preview-destinations">
                  {currentTier.destinations.map((place, idx) => (
                    <span
                      key={idx}
                      className="preview-dest-chip"
                      onClick={() => handlePlanDestination(place, 3, currentTier.budgetVal)}
                      style={{ cursor: 'pointer' }}
                    >
                      📍 {place}
                    </span>
                  ))}
                </div>

                <button
                  className="btn btn-primary"
                  onClick={() => handlePlanDestination(currentTier.destinations[0], 3, currentTier.budgetVal)}
                  id="estimator-plan-btn"
                >
                  <Sparkles size={16} />
                  <span>Generate Itinerary with this Budget</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

export default Dashboard;

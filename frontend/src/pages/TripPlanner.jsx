import React, { useState, useContext, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { generateTripAPI, saveTripAPI } from '../services/api';
import ItineraryMap from '../components/ItineraryMap';
import WeatherWidget from '../components/WeatherWidget';
import PackingChecklist from '../components/PackingChecklist';
import RefinementChat from '../components/RefinementChat';
import EditActivityModal from '../components/EditActivityModal';
import { 
  Compass, 
  MapPin, 
  Calendar, 
  Users, 
  Sparkles, 
  Clock, 
  ArrowLeft, 
  Bookmark, 
  CheckCircle2, 
  Printer, 
  LogOut,
  Share2,
  Coins,
  Plus,
  X,
  Check,
  Zap,
  TrendingUp,
  Navigation,
  CloudSun,
  Briefcase,
  MessageSquare,
  ExternalLink,
  Edit3,
  Trash2,
  Globe,
  ShieldCheck
} from 'lucide-react';

const popularDestinations = [
  'Goa',
  'Kerala',
  'Manali',
  'Jaipur',
  'Ladakh',
  'Varanasi',
  'Udaipur',
  'Tokyo',
  'Paris'
];

const defaultInterests = [
  'Culture & History',
  'Food & Gastronomy',
  'Nature & Landscapes',
  'Art & Museums',
  'Nightlife & Social',
  'Relaxation & Wellness',
  'Shopping & Fashion',
  'Outdoor Adventure'
];

const budgetOptions = [
  { id: 'budget', label: 'Budget', sub: 'Hostels, dhabas & local transit' },
  { id: 'moderate', label: 'Moderate', sub: 'Heritage hotels, cafes & cabs' },
  { id: 'luxury', label: 'Luxury', sub: '5-star resorts & fine dining' }
];

const travelerOptions = [
  { id: 'solo', label: 'Solo', icon: '🎒', defaultCount: 1 },
  { id: 'couple', label: 'Couple', icon: '💑', defaultCount: 2 },
  { id: 'family', label: 'Family', icon: '👨‍👩‍👧', defaultCount: 4 },
  { id: 'friends', label: 'Friends', icon: '👥', defaultCount: 4 }
];

const rotatingQuotes = [
  "Researching current travel information & local spots...",
  "Synthesizing morning, afternoon, and evening schedules with Groq AI...",
  "Validating strict budget limits and independent calculations...",
  "Finalizing your dual-tier smart itinerary with verified recommendations..."
];

const TripPlanner = () => {
  const { token, user, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();

  // Natural Language AI Prompt state
  const [aiPrompt, setAiPrompt] = useState('');
  const [parsedMeta, setParsedMeta] = useState({});

  // Wizard form state
  const [destination, setDestination] = useState('');
  const [duration, setDuration] = useState(3);
  const [budget, setBudget] = useState('moderate');
  const [travelers, setTravelers] = useState('solo');
  const [travelerCount, setTravelerCount] = useState(1);
  const [maxBudget, setMaxBudget] = useState('');
  const [interests, setInterests] = useState(['Culture & History', 'Food & Gastronomy']);
  const [customInterestInput, setCustomInterestInput] = useState('');
  const [currency, setCurrency] = useState('INR'); // Default to Indian Rupee

  // Execution & Dual-Plan state
  const [isGenerating, setIsGenerating] = useState(false);
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [error, setError] = useState(null);
  const [dualPlanData, setDualPlanData] = useState(null);
  const [activePlanType, setActivePlanType] = useState('strict'); // 'strict' or 'enhanced'
  const [activeDay, setActiveDay] = useState(1); // can be number or 'all'
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  // New Interactive Feature States
  const [showMap, setShowMap] = useState(true);
  const [showPackingModal, setShowPackingModal] = useState(false);
  const [showRefinementChat, setShowRefinementChat] = useState(false);
  const [editingActivityMeta, setEditingActivityMeta] = useState(null); // { dayIdx, actIdx, activity, isNew }

  // Pre-fill state from Dashboard navigation
  useEffect(() => {
    if (location.state) {
      if (location.state.destination) {
        setDestination(location.state.destination);
      }
      if (location.state.duration) {
        setDuration(Number(location.state.duration));
      }
      if (location.state.budget) {
        setBudget(location.state.budget);
      }
      if (location.state.travelerCount) {
        setTravelerCount(Number(location.state.travelerCount));
      }
    }
  }, [location.state]);

  // Rotate loading quotes
  useEffect(() => {
    let timer;
    if (isGenerating) {
      timer = setInterval(() => {
        setQuoteIndex((prev) => (prev + 1) % rotatingQuotes.length);
      }, 2500);
    }
    return () => clearInterval(timer);
  }, [isGenerating]);

  // Natural language prompt parsing engine
  const parseNaturalPrompt = (text) => {
    if (!text.trim()) {
      setParsedMeta({});
      return;
    }

    const detected = {};

    // 1. Destination Extraction
    const destMatch = popularDestinations.find((d) => 
      new RegExp(`\\b${d}\\b`, 'i').test(text)
    );
    if (destMatch) {
      detected.destination = destMatch;
    } else {
      const toMatch = text.match(/\b(?:to|visit|in)\s+([A-Za-z\s]+?)(?=\s+(?:for|under|with|including|\d|\.|$))/i);
      if (toMatch && toMatch[1].trim().length > 2) {
        detected.destination = toMatch[1].trim();
      }
    }

    // 2. Duration Extraction
    const durMatch = text.match(/(\d+)\s*(?:-|to)?\s*(?:day|days|d|night|nights)/i);
    if (durMatch && durMatch[1]) {
      const d = parseInt(durMatch[1], 10);
      if (d >= 1 && d <= 14) detected.duration = d;
    }

    // 3. Traveler Count Extraction
    const countMatch = text.match(/(\d+)\s*(?:member|members|people|traveler|travelers|person|persons|pax)/i);
    if (countMatch && countMatch[1]) {
      const c = parseInt(countMatch[1], 10);
      if (c >= 1 && c <= 50) {
        detected.travelerCount = c;
        if (c === 1) detected.travelers = 'solo';
        else if (c === 2) detected.travelers = 'couple';
        else if (c >= 3) detected.travelers = 'friends';
      }
    } else if (/\bcouple\b/i.test(text)) {
      detected.travelerCount = 2;
      detected.travelers = 'couple';
    } else if (/\bsolo\b/i.test(text)) {
      detected.travelerCount = 1;
      detected.travelers = 'solo';
    } else if (/\bfamily\b/i.test(text)) {
      detected.travelerCount = 4;
      detected.travelers = 'family';
    }

    // 4. Budget Extraction
    const budgetMatch = text.match(/(?:₹|rs\.?|inr|budget\s*of|under)\s*([0-9,]+(?:\s*(?:k|thousand|lakh|lac))?)/i);
    if (budgetMatch && budgetMatch[1]) {
      let raw = budgetMatch[1].toLowerCase().replace(/,/g, '').trim();
      let amount = 0;
      if (raw.includes('k') || raw.includes('thousand')) {
        amount = parseFloat(raw) * 1000;
      } else if (raw.includes('lakh') || raw.includes('lac')) {
        amount = parseFloat(raw) * 100000;
      } else {
        amount = parseFloat(raw);
      }
      if (amount > 0) {
        detected.maxBudget = amount;
        detected.budget = amount < 8000 ? 'budget' : amount < 25000 ? 'moderate' : 'luxury';
      }
    }

    // 5. Activity/Interests Extraction
    const matchedInterests = [];
    if (/beach|sea|coast/i.test(text)) matchedInterests.push('Beach & Coastal Leisure');
    if (/food|seafood|culinary|eat/i.test(text)) matchedInterests.push('Food & Gastronomy');
    if (/culture|heritage|temple|monument/i.test(text)) matchedInterests.push('Culture & History');
    if (/sport|scuba|adventure|trek/i.test(text)) matchedInterests.push('Outdoor Adventure');
    if (/nightlife|party|pub|club/i.test(text)) matchedInterests.push('Nightlife & Social');
    if (/wellness|relax|spa|ayurveda/i.test(text)) matchedInterests.push('Relaxation & Wellness');

    if (matchedInterests.length > 0) {
      detected.interests = matchedInterests;
    }

    setParsedMeta(detected);

    // Synchronize to form state
    if (detected.destination) setDestination(detected.destination);
    if (detected.duration) setDuration(detected.duration);
    if (detected.travelerCount) setTravelerCount(detected.travelerCount);
    if (detected.travelers) setTravelers(detected.travelers);
    if (detected.maxBudget) setMaxBudget(detected.maxBudget.toString());
    if (detected.budget) setBudget(detected.budget);
    if (detected.interests) {
      setInterests((prev) => Array.from(new Set([...prev, ...detected.interests])));
    }
  };

  const handlePromptChange = (e) => {
    const val = e.target.value;
    setAiPrompt(val);
    parseNaturalPrompt(val);
  };

  // Traveler Counter Stepper
  const updateTravelerCount = (delta) => {
    setTravelerCount((prev) => {
      const next = Math.min(Math.max(prev + delta, 1), 50);
      if (next === 1) setTravelers('solo');
      else if (next === 2) setTravelers('couple');
      else if (next >= 3 && travelers === 'solo') setTravelers('friends');
      return next;
    });
  };

  // Handle interest tag toggles
  const toggleInterest = (interest) => {
    if (interests.includes(interest)) {
      setInterests(interests.filter((item) => item !== interest));
    } else {
      setInterests([...interests, interest]);
    }
  };

  // Add custom interest tag
  const handleAddCustomInterest = (e) => {
    e.preventDefault();
    const trimmed = customInterestInput.trim();
    if (!trimmed) return;
    if (!interests.includes(trimmed)) {
      setInterests([...interests, trimmed]);
    }
    setCustomInterestInput('');
  };

  // Remove tag
  const handleRemoveInterest = (tagToRemove) => {
    setInterests(interests.filter((item) => item !== tagToRemove));
  };

  // Generate Trip Plan (Dual-Budget Engine)
  const handleGenerateTrip = async (e) => {
    e.preventDefault();
    if (!destination.trim()) {
      setError('Please enter a destination');
      return;
    }

    setError(null);
    setIsGenerating(true);
    setIsSaved(false);

    try {
      const response = await generateTripAPI(
        {
          destination: destination.trim(),
          duration: Number(duration),
          budget,
          travelers,
          travelerCount: Number(travelerCount),
          maxBudget: maxBudget ? parseFloat(maxBudget) : undefined,
          interests,
          currency
        },
        token
      );

      if (response && response.data) {
        setDualPlanData(response.data);
        setActivePlanType('strict');
        setActiveDay(1);
      } else {
        throw new Error('No itinerary data received from generator');
      }
    } catch (err) {
      setError(err.message || 'Failed to generate itinerary. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Active plan resolution
  const currentPlan = dualPlanData 
    ? (activePlanType === 'enhanced' && dualPlanData.enhancedPlan ? dualPlanData.enhancedPlan : dualPlanData.strictPlan || dualPlanData)
    : null;

  // Save Active Trip Plan with enriched attributes
  const handleSaveTrip = async () => {
    if (!currentPlan || isSaved) return;

    setIsSaving(true);
    setError(null);

    try {
      const payloadToSave = {
        ...currentPlan,
        travelerCount: dualPlanData.travelerCount || travelerCount,
        maxBudget: dualPlanData.maxBudget || (maxBudget ? parseFloat(maxBudget) : undefined),
        generationSource: dualPlanData.generationSource || 'procedural-fallback',
        groundingUsed: !!dualPlanData.groundingUsed,
        sources: dualPlanData.sources || [],
        weatherSnapshot: dualPlanData.weatherSnapshot || null,
        packingChecklist: dualPlanData.packingChecklist || [],
        coordinates: dualPlanData.coordinates || null
      };

      await saveTripAPI(payloadToSave, token);
      setIsSaved(true);
    } catch (err) {
      setError(err.message || 'Failed to save trip to your account');
    } finally {
      setIsSaving(false);
    }
  };

  // Handler for conversational refinement updates
  const handleRefineComplete = (updatedPlan) => {
    setDualPlanData((prev) => {
      if (!prev) return prev;
      if (activePlanType === 'enhanced') {
        return { ...prev, enhancedPlan: updatedPlan };
      } else {
        return { ...prev, strictPlan: updatedPlan, itinerary: updatedPlan.itinerary, estimatedCost: updatedPlan.estimatedCost };
      }
    });
    setIsSaved(false);
  };

  // Handler for saving edited activity or adding new activity
  const handleSaveActivityModal = (formData) => {
    if (!editingActivityMeta || !currentPlan) return;
    const { dayIdx, actIdx, isNew } = editingActivityMeta;

    const updatedItinerary = JSON.parse(JSON.stringify(currentPlan.itinerary || []));
    if (!updatedItinerary[dayIdx]) return;

    if (isNew) {
      updatedItinerary[dayIdx].activities = updatedItinerary[dayIdx].activities || [];
      updatedItinerary[dayIdx].activities.push(formData);
    } else {
      updatedItinerary[dayIdx].activities[actIdx] = formData;
    }

    const updatedPlan = {
      ...currentPlan,
      itinerary: updatedItinerary
    };

    handleRefineComplete(updatedPlan);
    setEditingActivityMeta(null);
  };

  // Handler for deleting an activity
  const handleDeleteActivity = (dayIdx, actIdx) => {
    if (!currentPlan) return;
    if (!window.confirm('Remove this activity from your schedule?')) return;

    const updatedItinerary = JSON.parse(JSON.stringify(currentPlan.itinerary || []));
    if (updatedItinerary[dayIdx]?.activities) {
      updatedItinerary[dayIdx].activities.splice(actIdx, 1);
    }

    const updatedPlan = {
      ...currentPlan,
      itinerary: updatedItinerary
    };

    handleRefineComplete(updatedPlan);
  };

  // WhatsApp Share Functionality
  const handleShareWhatsApp = () => {
    if (!currentPlan) return;
    const currSym = currentPlan.estimatedCost?.currencySymbol || (currency === 'USD' ? '$' : '₹');
    
    let text = `✈️ *TravelAI Itinerary (${activePlanType === 'enhanced' ? 'Upgrade Plan' : 'Strict Budget'}): ${currentPlan.destination}*\n`;
    text += `🗓️ *Duration:* ${currentPlan.duration} Days | 👥 *Travelers:* ${currentPlan.travelerCount || travelerCount}\n`;
    if (currentPlan.estimatedCost) {
      text += `🏷️ *Estimated Total:* ${currSym}${currentPlan.estimatedCost.min?.toLocaleString('en-IN') || 0} - ${currSym}${currentPlan.estimatedCost.max?.toLocaleString('en-IN') || 0} (${currentPlan.estimatedCost.currency || currency})\n`;
      if (currentPlan.estimatedCost.perPerson) {
        text += `👤 *Per Person:* ~${currSym}${currentPlan.estimatedCost.perPerson.toLocaleString('en-IN')}\n`;
      }
    }
    if (currentPlan.summary) {
      text += `\n*Overview:* ${currentPlan.summary}\n`;
    }

    if (currentPlan.itinerary && currentPlan.itinerary.length > 0) {
      currentPlan.itinerary.forEach((dayPlan) => {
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

  const currSymbol = currency === 'USD' ? '$' : '₹';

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
                onClick={() => { setDualPlanData(null); }}
                className="nav-link active"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                Plan Trip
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

      {/* Main Container */}
      <main className="dashboard-main">
        {/* Error Alert */}
        {error && (
          <div className="alert alert-error" style={{ maxWidth: '900px', margin: '0 auto 1.5rem' }}>
            <span>{error}</span>
          </div>
        )}

        {/* State 1: Generating Loading Screen */}
        {isGenerating && (
          <div className="generating-card">
            <div className="pulsing-icon">
              <Sparkles size={56} color="#FF6B00" />
            </div>
            <h2 className="welcome-title" style={{ fontSize: '1.9rem', marginBottom: '0.5rem' }}>
              Crafting AI Plans for {destination}...
            </h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', minHeight: '1.8rem', fontSize: '1rem' }}>
              {rotatingQuotes[quoteIndex]}
            </p>
            <div className="spinner" style={{ margin: '0 auto' }}></div>
          </div>
        )}

        {/* State 2: Input Wizard Form */}
        {!isGenerating && !dualPlanData && (
          <div>
            <div className="page-header" style={{ maxWidth: '900px', margin: '0 auto 2rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h1 className="hero-title" style={{ fontSize: '2.2rem', marginBottom: '0.4rem' }}>
                    AI Trip Planner
                  </h1>
                  <p className="hero-subtitle" style={{ fontSize: '1rem', margin: 0 }}>
                    Dual-budget synthesis: strict budget containment and recommended comfort upgrades.
                  </p>
                </div>

                {/* Currency Toggle */}
                <div className="currency-toggle-wrapper" style={{ margin: 0 }}>
                  <span className="currency-toggle-label">Currency:</span>
                  <div className="currency-toggle-btn-group">
                    <button 
                      type="button" 
                      className={`curr-toggle-btn ${currency === 'INR' ? 'active' : ''}`}
                      onClick={() => setCurrency('INR')}
                      id="currency-btn-inr"
                    >
                      ₹ INR
                    </button>
                    <button 
                      type="button" 
                      className={`curr-toggle-btn ${currency === 'USD' ? 'active' : ''}`}
                      onClick={() => setCurrency('USD')}
                      id="currency-btn-usd"
                    >
                      $ USD
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="planner-card">
              {/* ================= A. FREEFORM AI PROMPT INPUT BOX ================= */}
              <div className="ai-prompt-container">
                <div className="ai-prompt-header">
                  <span className="ai-prompt-title">
                    <Zap size={16} color="#FF8A3D" />
                    Describe your dream trip in your own words (Optional)
                  </span>
                  <span style={{ fontSize: '0.75rem', color: '#94A3B8' }}>
                    Auto-fills parameters below in real-time
                  </span>
                </div>

                <textarea
                  className="ai-prompt-textarea"
                  placeholder="e.g., Plan a 4-day trip for 4 members to Manali under a total budget of ₹25,000 including snow, adventure and local food..."
                  value={aiPrompt}
                  onChange={handlePromptChange}
                  rows={3}
                  id="ai-natural-prompt-input"
                />

                {Object.keys(parsedMeta).length > 0 && (
                  <div className="ai-parsed-feedback">
                    <span style={{ fontSize: '0.75rem', color: '#94A3B8', fontWeight: 600 }}>Parsed:</span>
                    {parsedMeta.destination && (
                      <span className="parsed-chip">📍 {parsedMeta.destination}</span>
                    )}
                    {parsedMeta.duration && (
                      <span className="parsed-chip">🗓️ {parsedMeta.duration} Days</span>
                    )}
                    {parsedMeta.travelerCount && (
                      <span className="parsed-chip">👥 {parsedMeta.travelerCount} Travelers</span>
                    )}
                    {parsedMeta.maxBudget && (
                      <span className="parsed-chip">💰 Max ₹{parsedMeta.maxBudget.toLocaleString('en-IN')}</span>
                    )}
                  </div>
                )}
              </div>

              <form onSubmit={handleGenerateTrip}>
                {/* Destination Input & Quick-Pills */}
                <div className="form-group">
                  <label className="form-label" htmlFor="destination-input">
                    Where would you like to travel?
                  </label>
                  <div className="input-container">
                    <input
                      id="destination-input"
                      type="text"
                      className="form-input"
                      placeholder="e.g. Goa, Manali, Kerala, Jaipur, Ladakh, Varanasi, Tokyo..."
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      required
                    />
                  </div>
                  <div className="quick-pills-row">
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', alignSelf: 'center', fontWeight: 600 }}>
                      Popular Hubs:
                    </span>
                    {popularDestinations.map((city) => (
                      <button
                        type="button"
                        key={city}
                        className={`quick-pill ${destination.toLowerCase().includes(city.toLowerCase()) ? 'active' : ''}`}
                        onClick={() => setDestination(city)}
                      >
                        {city}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Duration Slider */}
                <div className="form-group" style={{ marginTop: '1.75rem' }}>
                  <label className="form-label">
                    Trip Duration
                  </label>
                  <div className="duration-control">
                    <input
                      type="range"
                      min="1"
                      max="14"
                      value={duration}
                      onChange={(e) => setDuration(Number(e.target.value))}
                      className="duration-slider"
                      id="duration-slider"
                    />
                    <div className="duration-display" id="duration-display">
                      {duration} {duration === 1 ? 'Day' : 'Days'}
                    </div>
                  </div>
                </div>

                {/* Numeric Traveler Counter & Group Setup */}
                <div className="form-group" style={{ marginTop: '1.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <label className="form-label" style={{ margin: 0 }}>
                      Traveler Setup & Headcount
                    </label>
                    
                    {/* Numeric Counter Stepper */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Number of Travelers:</span>
                      <div className="traveler-counter-wrapper">
                        <button
                          type="button"
                          className="counter-btn"
                          onClick={() => updateTravelerCount(-1)}
                          id="counter-decrement"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          className="counter-input"
                          min="1"
                          max="50"
                          value={travelerCount}
                          onChange={(e) => setTravelerCount(Math.max(1, parseInt(e.target.value, 10) || 1))}
                          id="traveler-count-input"
                        />
                        <button
                          type="button"
                          className="counter-btn"
                          onClick={() => updateTravelerCount(1)}
                          id="counter-increment"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="options-grid">
                    {travelerOptions.map((opt) => (
                      <button
                        type="button"
                        key={opt.id}
                        className={`option-btn ${travelers === opt.id ? 'selected' : ''}`}
                        onClick={() => {
                          setTravelers(opt.id);
                          setTravelerCount(opt.defaultCount);
                        }}
                        id={`traveler-opt-${opt.id}`}
                      >
                        <span style={{ fontSize: '1.25rem' }}>{opt.icon}</span>
                        <span className="option-title">{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Budget Tier & Optional Max Ceiling */}
                <div className="form-group" style={{ marginTop: '1.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <label className="form-label" style={{ margin: 0 }}>
                      Budget Tier
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Total Budget Limit ({currSymbol}):</span>
                      <input
                        type="number"
                        placeholder="e.g. 25000"
                        value={maxBudget}
                        onChange={(e) => setMaxBudget(e.target.value)}
                        className="form-input"
                        style={{ width: '130px', padding: '0.35rem 0.6rem', fontSize: '0.85rem' }}
                        id="max-budget-input"
                      />
                    </div>
                  </div>

                  <div className="options-grid">
                    {budgetOptions.map((opt) => (
                      <button
                        type="button"
                        key={opt.id}
                        className={`option-btn ${budget === opt.id ? 'selected' : ''}`}
                        onClick={() => setBudget(opt.id)}
                        id={`budget-opt-${opt.id}`}
                      >
                        <span className="option-title">{opt.label}</span>
                        <span className="option-sub">{opt.sub}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Interests Chips & Custom Tag Input */}
                <div className="form-group" style={{ marginTop: '1.75rem' }}>
                  <label className="form-label">
                    Travel Interests & Activities
                  </label>
                  <div className="tags-grid">
                    {defaultInterests.map((interest) => (
                      <button
                        type="button"
                        key={interest}
                        className={`tag-chip ${interests.includes(interest) ? 'active' : ''}`}
                        onClick={() => toggleInterest(interest)}
                      >
                        <span>{interests.includes(interest) ? '✓' : '+'}</span>
                        <span>{interest}</span>
                      </button>
                    ))}

                    {/* Custom User-Added Tags */}
                    {interests
                      .filter((item) => !defaultInterests.includes(item))
                      .map((customTag) => (
                        <span key={customTag} className="tag-chip active" style={{ cursor: 'default' }}>
                          <span>✓</span>
                          <span>{customTag}</span>
                          <span 
                            className="tag-remove-x" 
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveInterest(customTag);
                            }}
                            title="Remove activity"
                          >
                            ×
                          </span>
                        </span>
                      ))}
                  </div>

                  {/* Custom tag input row */}
                  <div className="custom-tag-input-row">
                    <input
                      type="text"
                      className="custom-tag-input"
                      placeholder="Add custom activity (e.g. Scuba Diving, Temple Tours, Food Walk)"
                      value={customInterestInput}
                      onChange={(e) => setCustomInterestInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomInterest(e);
                        }
                      }}
                      id="custom-interest-input"
                    />
                    <button
                      type="button"
                      className="btn-add-tag"
                      onClick={handleAddCustomInterest}
                      id="add-custom-interest-btn"
                    >
                      <Plus size={14} style={{ display: 'inline', marginRight: '3px' }} />
                      Add
                    </button>
                  </div>
                </div>

                {/* Submit Action */}
                <div style={{ marginTop: '2.5rem' }}>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    id="generate-trip-button"
                    style={{ fontSize: '1.05rem', padding: '0.95rem 2rem' }}
                  >
                    <Sparkles size={20} />
                    <span>Generate AI Itinerary ({currSymbol})</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* State 3: Display Generated Itinerary */}
        {!isGenerating && dualPlanData && currentPlan && (
          <div className="itinerary-container">
            {/* Grounding Status & Source Citations Bar */}
            <div className="grounding-status-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span className={`grounding-badge ${
                  dualPlanData.generationSource === 'ai-grounded' ? 'badge-grounded' :
                  dualPlanData.generationSource === 'groq-standard' ? 'badge-groq' :
                  dualPlanData.generationSource === 'ai-standard' ? 'badge-ai-standard' : 'badge-procedural'
                }`}>
                  {dualPlanData.generationSource === 'ai-grounded' ? '🌐 Live Web Grounded AI' :
                   dualPlanData.generationSource === 'groq-standard' ? '⚡ Groq AI (GPT-OSS 120B)' :
                   dualPlanData.generationSource === 'ai-standard' ? '🤖 Gemini 2.5 Flash' : '⚡ Verified Curated Engine'}
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {dualPlanData.generationSource === 'ai-grounded' 
                    ? 'Synthesized with real-time web research' 
                    : dualPlanData.generationSource === 'groq-standard'
                    ? 'AI-generated via Groq high-speed inference'
                    : dualPlanData.generationSource === 'ai-standard'
                    ? 'AI-generated with verified destination model'
                    : 'Curated offline synthesis engine'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <ShieldCheck size={15} color="#10B981" />
                <span style={{ color: '#34D399', fontWeight: 600 }}>
                  Independently Budget Validated
                </span>
              </div>
            </div>

            {/* Action Bar */}
            <div className="itinerary-actions-bar">
              <button 
                onClick={() => setDualPlanData(null)} 
                className="btn btn-secondary"
                style={{ width: 'auto' }}
              >
                <ArrowLeft size={16} />
                <span>Adjust Parameters</span>
              </button>

              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {/* Refine with AI Button */}
                <button
                  onClick={() => setShowRefinementChat(!showRefinementChat)}
                  className={`btn ${showRefinementChat ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ width: 'auto' }}
                  title="Refine itinerary using plain English instructions"
                  id="toggle-refine-btn"
                >
                  <MessageSquare size={16} />
                  <span>Refine Trip</span>
                </button>

                {/* Packing Checklist Button */}
                <button
                  onClick={() => setShowPackingModal(true)}
                  className="btn btn-secondary"
                  style={{ width: 'auto' }}
                  title="Smart Packing Checklist"
                  id="toggle-packing-btn"
                >
                  <Briefcase size={16} color="#818CF8" />
                  <span>Packing List</span>
                </button>

                {/* Map Toggle */}
                <button
                  onClick={() => setShowMap(!showMap)}
                  className={`btn ${showMap ? 'btn-secondary' : 'btn-secondary'}`}
                  style={{ width: 'auto' }}
                  title="Toggle Interactive Map"
                >
                  <Navigation size={16} color="#0284C7" />
                  <span>{showMap ? 'Hide Map' : 'Show Map'}</span>
                </button>

                {/* WhatsApp Share Button */}
                <button
                  onClick={handleShareWhatsApp}
                  className="btn btn-whatsapp"
                  style={{ width: 'auto' }}
                  id="whatsapp-share-btn"
                  title="Share complete itinerary on WhatsApp"
                >
                  <Share2 size={16} />
                  <span>WhatsApp</span>
                </button>

                {/* Save Itinerary Button */}
                <button
                  onClick={handleSaveTrip}
                  disabled={isSaving || isSaved}
                  className={`btn ${isSaved ? 'btn-secondary' : 'btn-primary'}`}
                  style={{ width: 'auto' }}
                  id="save-trip-btn"
                >
                  {isSaved ? (
                    <>
                      <CheckCircle2 size={16} color="#10B981" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Bookmark size={16} />
                      <span>{isSaving ? 'Saving...' : 'Save Trip'}</span>
                    </>
                  )}
                </button>

                {/* Print Button */}
                <button 
                  onClick={() => window.print()} 
                  className="btn btn-secondary"
                  style={{ width: 'auto' }}
                  id="print-itinerary-btn"
                  title="Print all days of this itinerary"
                >
                  <Printer size={16} />
                  <span>Print</span>
                </button>
              </div>
            </div>

            {/* ================= REFINEMENT CHAT DRAWER ================= */}
            {showRefinementChat && (
              <RefinementChat
                currentPlan={currentPlan}
                token={token}
                onRefineComplete={handleRefineComplete}
                onClose={() => setShowRefinementChat(false)}
              />
            )}

            {/* ================= DUAL ITINERARY TABS TOGGLE ================= */}
            {dualPlanData.strictPlan && dualPlanData.enhancedPlan && (
              <div className="dual-plan-nav">
                {/* Strict Budget Tab */}
                <div 
                  className={`dual-tab-btn ${activePlanType === 'strict' ? 'active' : ''}`}
                  onClick={() => {
                    setActivePlanType('strict');
                    setActiveDay(1);
                  }}
                  id="tab-strict-plan"
                >
                  <div className="dual-tab-top">
                    <span className="dual-tab-title">Within My Budget</span>
                    <span className="dual-tab-badge badge-strict">
                      {dualPlanData.maxBudget ? `Fit: Under ₹${dualPlanData.maxBudget.toLocaleString('en-IN')}` : 'Budget Strict'}
                    </span>
                  </div>
                  <div className="dual-tab-amount">
                    {currSymbol}{dualPlanData.strictPlan.estimatedCost?.max?.toLocaleString('en-IN') || 0}
                  </div>
                  <div className="dual-tab-sub">
                    ~{currSymbol}{dualPlanData.strictPlan.estimatedCost?.perPerson?.toLocaleString('en-IN') || 0} per person • Hostels, local food & transit
                  </div>
                </div>

                {/* Recommended Upgrade Tab */}
                <div 
                  className={`dual-tab-btn ${activePlanType === 'enhanced' ? 'active' : ''}`}
                  onClick={() => {
                    setActivePlanType('enhanced');
                    setActiveDay(1);
                  }}
                  id="tab-enhanced-plan"
                >
                  <div className="dual-tab-top">
                    <span className="dual-tab-title">Recommended Upgrade</span>
                    <span className="dual-tab-badge badge-upgrade">
                      +₹{dualPlanData.upgradeDetails?.extraPerPerson?.toLocaleString('en-IN') || 3000}/person
                    </span>
                  </div>
                  <div className="dual-tab-amount">
                    {currSymbol}{dualPlanData.enhancedPlan.estimatedCost?.max?.toLocaleString('en-IN') || 0}
                  </div>
                  <div className="dual-tab-sub">
                    ~{currSymbol}{dualPlanData.enhancedPlan.estimatedCost?.perPerson?.toLocaleString('en-IN') || 0} per person • Boutique stays & private AC cabs
                  </div>
                </div>
              </div>
            )}

            {/* Weather Radar Card */}
            <WeatherWidget 
              destination={currentPlan.destination} 
              initialData={dualPlanData.weatherSnapshot} 
            />

            {/* Interactive Activity Map */}
            {showMap && (
              <ItineraryMap
                itinerary={currentPlan.itinerary || []}
                activeDay={activeDay}
                destination={currentPlan.destination}
                coordinates={dualPlanData.coordinates}
              />
            )}

            {/* ================= ENHANCE YOUR TRIP CALLOUT BANNER ================= */}
            {activePlanType === 'strict' && dualPlanData.upgradeDetails && (
              <div className="upgrade-callout-banner">
                <div className="upgrade-callout-content">
                  <h3 className="upgrade-callout-header">
                    <Sparkles size={18} color="#F59E0B" />
                    Enhance Your Experience for just ₹{dualPlanData.upgradeDetails.extraPerPerson?.toLocaleString('en-IN')} more per person!
                  </h3>
                  <p className="upgrade-callout-desc">
                    Unlock beachfront / heritage resorts, private AC cabs, and curated adventure tours for a total upgrade of ₹{dualPlanData.upgradeDetails.totalExtra?.toLocaleString('en-IN')}.
                  </p>
                  <div className="upgrade-perks-row">
                    {dualPlanData.upgradeDetails.perks?.slice(0, 3).map((perk, i) => (
                      <span key={i} className="upgrade-perk-item">
                        <Check size={12} color="#10B981" />
                        {perk}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: 'auto', padding: '0.75rem 1.5rem', whiteSpace: 'nowrap' }}
                  onClick={() => {
                    setActivePlanType('enhanced');
                    setActiveDay(1);
                  }}
                  id="view-upgraded-plan-cta"
                >
                  <TrendingUp size={16} />
                  <span>View Upgraded Plan</span>
                </button>
              </div>
            )}

            {/* Hero Overview */}
            <div className="itinerary-hero">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                <h1 className="hero-title" style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>
                  {currentPlan.destination}
                </h1>
                <span className={`badge ${activePlanType === 'enhanced' ? 'badge-upgrade' : 'badge-strict'}`} style={{ fontSize: '0.85rem', padding: '0.35rem 0.9rem' }}>
                  {activePlanType === 'enhanced' ? '✨ Enhanced Upgrade Itinerary' : '🛡️ Strict Budget Itinerary'}
                </span>
              </div>

              <div className="itinerary-badges">
                <span className="hero-pill">
                  <Calendar size={14} color="#FF8A3D" />
                  <span>{currentPlan.duration} Days</span>
                </span>
                <span className="hero-pill">
                  <Coins size={14} color="#10B981" />
                  <span style={{ textTransform: 'capitalize' }}>{currentPlan.budget} Tier</span>
                </span>
                <span className="hero-pill">
                  <Users size={14} color="#F59E0B" />
                  <span style={{ textTransform: 'capitalize' }}>{currentPlan.travelerCount || travelerCount} Travelers ({currentPlan.travelers})</span>
                </span>
              </div>

              {currentPlan.summary && (
                <p className="itinerary-summary">{currentPlan.summary}</p>
              )}

              {/* Estimated Budget Cards (Independently Validated) */}
              {currentPlan.estimatedCost && (
                <div className="cost-grid">
                  <div className="cost-card">
                    <div className="cost-card-header">Total Estimated Cost</div>
                    <div className="cost-card-val">
                      {currentPlan.estimatedCost.currencySymbol || currSymbol}
                      {currentPlan.estimatedCost.min?.toLocaleString('en-IN') || 0} - {currentPlan.estimatedCost.currencySymbol || currSymbol}{currentPlan.estimatedCost.max?.toLocaleString('en-IN') || 0} {currentPlan.estimatedCost.currency || currency}
                    </div>
                  </div>
                  {currentPlan.estimatedCost.breakdown && (
                    <>
                      <div className="cost-card">
                        <div className="cost-card-header">Accommodation</div>
                        <div className="cost-card-val" style={{ fontSize: '0.85rem' }}>
                          {currentPlan.estimatedCost.breakdown.stay}
                        </div>
                      </div>
                      <div className="cost-card">
                        <div className="cost-card-header">Dining Style</div>
                        <div className="cost-card-val" style={{ fontSize: '0.85rem' }}>
                          {currentPlan.estimatedCost.breakdown.food}
                        </div>
                      </div>
                      <div className="cost-card">
                        <div className="cost-card-header">Transit Recommendation</div>
                        <div className="cost-card-val" style={{ fontSize: '0.85rem' }}>
                          {currentPlan.estimatedCost.breakdown.transport}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Information Sources & Citations Section (When Grounding Available) */}
            {Array.isArray(dualPlanData.sources) && dualPlanData.sources.length > 0 && (
              <div className="grounding-sources-section">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#93C5FD', fontSize: '0.85rem', fontWeight: 600 }}>
                  <Globe size={15} />
                  <span>Information Sources & Live Grounding:</span>
                </div>
                <div className="sources-chips-row">
                  {dualPlanData.sources.map((src, i) => (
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
            {currentPlan.itinerary && currentPlan.itinerary.length > 0 && (
              <div style={{ marginTop: '2rem' }}>
                <div className="days-nav">
                  {currentPlan.itinerary.map((dayPlan) => (
                    <button
                      key={dayPlan.day}
                      className={`day-tab-btn ${activeDay === dayPlan.day ? 'active' : ''}`}
                      onClick={() => setActiveDay(dayPlan.day)}
                      id={`day-tab-${dayPlan.day}`}
                    >
                      Day {dayPlan.day}
                    </button>
                  ))}
                  <button
                    className={`day-tab-btn ${activeDay === 'all' ? 'active' : ''}`}
                    onClick={() => setActiveDay('all')}
                    id="day-tab-all"
                  >
                    View All Days
                  </button>
                </div>

                {/* Day Details: Render schedule */}
                {currentPlan.itinerary.map((dayPlan, dayIdx) => {
                  const isVisibleOnScreen = activeDay === 'all' || activeDay === dayPlan.day;
                  const cleanTitle = dayPlan.title ? dayPlan.title.replace(/^Day\s*\d+\s*:\s*/i, '') : dayPlan.theme;

                  return (
                    <div 
                      key={dayPlan.day} 
                      className={`day-plan-card ${isVisibleOnScreen ? '' : 'screen-hidden-day'}`}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div>
                          <h2 className="day-plan-title">
                            Day {dayPlan.day}: {cleanTitle}
                          </h2>
                          {dayPlan.theme && (
                            <p className="day-plan-theme">Theme: {dayPlan.theme}</p>
                          )}
                        </div>

                        {/* Add activity button */}
                        <button
                          type="button"
                          className="btn-activity-action"
                          onClick={() => setEditingActivityMeta({ dayIdx, isNew: true })}
                        >
                          <Plus size={14} />
                          <span>Add Activity</span>
                        </button>
                      </div>

                      <div className="activities-timeline">
                        {dayPlan.activities && dayPlan.activities.map((act, actIdx) => {
                          const timeLower = (act.time || '').toLowerCase();
                          const badgeClass = 
                            timeLower.includes('morning') ? 'morning' :
                            timeLower.includes('afternoon') ? 'afternoon' : 'evening';

                          return (
                            <div key={actIdx} className="activity-card">
                              <div className="activity-header">
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                                  <span className={`time-badge ${badgeClass}`}>
                                    <Clock size={12} />
                                    <span>{act.time}</span>
                                  </span>
                                  <h3 className="activity-title">{act.title}</h3>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                  {act.estimatedCost && (
                                    <span className="cost-tag">
                                      {act.estimatedCost}
                                    </span>
                                  )}
                                  <div className="activity-card-actions">
                                    <button
                                      type="button"
                                      className="btn-activity-action"
                                      onClick={() => setEditingActivityMeta({ dayIdx, actIdx, activity: act, isNew: false })}
                                      title="Edit Activity"
                                    >
                                      <Edit3 size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-activity-action delete"
                                      onClick={() => handleDeleteActivity(dayIdx, actIdx)}
                                      title="Remove Activity"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                </div>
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
          </div>
        )}

        {/* Modal: Smart Packing Checklist */}
        {showPackingModal && (
          <PackingChecklist
            checklist={dualPlanData?.packingChecklist || []}
            destination={currentPlan?.destination || destination}
            onUpdateChecklist={(updated) => {
              if (dualPlanData) dualPlanData.packingChecklist = updated;
            }}
            onClose={() => setShowPackingModal(false)}
          />
        )}

        {/* Modal: Edit or Add Activity */}
        {editingActivityMeta && (
          <EditActivityModal
            activity={editingActivityMeta.activity}
            dayNumber={editingActivityMeta.dayIdx + 1}
            isNew={editingActivityMeta.isNew}
            onSave={handleSaveActivityModal}
            onClose={() => setEditingActivityMeta(null)}
          />
        )}
      </main>
    </div>
  );
};

export default TripPlanner;

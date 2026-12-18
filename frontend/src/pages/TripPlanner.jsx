import React, { useState, useContext, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { generateTripAPI, saveTripAPI, recalculateBudgetAPI } from '../services/api';
import ItineraryMap from '../components/ItineraryMap';
import WeatherWidget from '../components/WeatherWidget';
import PackingChecklist from '../components/PackingChecklist';
import RefinementChat from '../components/RefinementChat';
import EditActivityModal from '../components/EditActivityModal';
import BudgetSummaryPanel from '../components/BudgetSummaryPanel';
import PrintableItinerary from '../components/PrintableItinerary';
import TransportOptionsPanel from '../components/TransportOptionsPanel';
import AccommodationRecommendations from '../components/AccommodationRecommendations';
import SafetyLocalPulse from '../components/SafetyLocalPulse';
import LanguageSelector from '../components/LanguageSelector';
import NotificationBell from '../components/NotificationBell';
import ProfileMenu from '../components/ProfileMenu';
import {
  formatCurrency,
  formatCostRange,
  formatActivityCost,
  formatActivityCostLabel,
  getBudgetStatusInfo,
  getCurrencyCode,
  isValidFiniteNumber
} from '../utils/budgetFormatters';
import { parseNaturalPrompt as parseNaturalPromptText } from '../utils/promptParser';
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
  ShieldCheck,
  Plane,
  Train,
  Bus,
  Car,
  ArrowRight,
  ArrowLeftRight,
  Info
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
  { id: 'friends', label: 'Friends', icon: '👥', defaultCount: 4 },
  { id: 'group', label: 'Group', icon: '🧭', defaultCount: 2 }
];

const rotatingQuotes = [
  "Gathering destination context and local highlights...",
  "Synthesizing morning, afternoon, and evening schedules with Groq AI...",
  "Validating strict budget limits and independent calculations...",
  "Finalizing your dual-tier itinerary with estimated cost breakdowns..."
];

const TripPlanner = () => {
  const { token, user, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();

  // Natural Language AI Prompt state
  const [aiPrompt, setAiPrompt] = useState('');
  const [parsedMeta, setParsedMeta] = useState({});

  // Wizard form state
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [transportPreference, setTransportPreference] = useState('recommend');
  const [journeyType, setJourneyType] = useState('round_trip');
  const [includeIntercityInBudget, setIncludeIntercityInBudget] = useState(false);
  const [selfArrangedJourneyCost, setSelfArrangedJourneyCost] = useState('');
  const [confirmPrepaidZeroJourney, setConfirmPrepaidZeroJourney] = useState(false);
  const transportSwitchSeqRef = useRef(0);
  const transportSwitchAbortRef = useRef(null);
  const [isSwitchingTransport, setIsSwitchingTransport] = useState(false);
  const [duration, setDuration] = useState(3);
  const [budget, setBudget] = useState(() => (
    location.state?.budget ||
    (['budget', 'moderate', 'luxury'].includes(user?.travelPreferences?.preferredTier) ? user.travelPreferences.preferredTier : 'moderate')
  ));
  const [travelers, setTravelers] = useState('solo');
  const [travelerCount, setTravelerCount] = useState(1);
  const [maxBudget, setMaxBudget] = useState('');
  const [interests, setInterests] = useState(['Culture & History', 'Food & Gastronomy']);
  const [customInterestInput, setCustomInterestInput] = useState('');
  const [currency, setCurrency] = useState(() => (
    location.state?.currency ||
    (['INR', 'USD'].includes(user?.defaultCurrency) ? user.defaultCurrency : 'INR')
  ));
  const [dateMode, setDateMode] = useState('undecided'); // 'exact' | 'month' | 'undecided'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [travelMonth, setTravelMonth] = useState('');

  // Execution & Dual-Plan state
  const [isGenerating, setIsGenerating] = useState(false);
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [error, setError] = useState(null);
  const [dualPlanData, setDualPlanData] = useState(null);
  const [activePlanType, setActivePlanType] = useState('strict'); // 'strict' or 'enhanced'
  const [activeDay, setActiveDay] = useState(1); // can be number or 'all'
  const [isSaving, setIsSaving] = useState(false);
  const [isSavedByPlan, setIsSavedByPlan] = useState({ strict: false, enhanced: false });
  const isSaved = isSavedByPlan[activePlanType] || false;
  const [isBudgetStaleByPlan, setIsBudgetStaleByPlan] = useState({ strict: false, enhanced: false });
  const [isRecalculatingByPlan, setIsRecalculatingByPlan] = useState({ strict: false, enhanced: false });
  const [recalcErrorByPlan, setRecalcErrorByPlan] = useState({ strict: null, enhanced: null });
  const recalcRequestIdsRef = useRef({ strict: 0, enhanced: 0 });
  const recalcAbortsRef = useRef({ strict: null, enhanced: null });
  const isBudgetStale = isBudgetStaleByPlan[activePlanType] || false;
  const isRecalculatingBudget = isRecalculatingByPlan[activePlanType] || false;
  const recalcError = recalcErrorByPlan[activePlanType] || null;

  // New Interactive Feature States
  const [showMap, setShowMap] = useState(true);
  const [showPackingModal, setShowPackingModal] = useState(false);
  const [showRefinementChat, setShowRefinementChat] = useState(false);
  const [editingActivityMeta, setEditingActivityMeta] = useState(null); // { dayIdx, actIdx, activity, isNew }

  // Apply saved user profile defaults once user loads, unless explicit prefill/navigation state overrides them
  const userDefaultsAppliedRef = useRef(false);
  useEffect(() => {
    if (!user || userDefaultsAppliedRef.current) return;
    const pre = location.state?.prefill || location.state;
    if (!pre?.currency && ['INR', 'USD'].includes(user.defaultCurrency)) {
      setCurrency(user.defaultCurrency);
    }
    if (!pre?.budget && ['budget', 'moderate', 'luxury'].includes(user.travelPreferences?.preferredTier)) {
      setBudget(user.travelPreferences.preferredTier);
    }
    userDefaultsAppliedRef.current = true;
  }, [user, location.state]);

  // Pre-fill state from Dashboard / Explore navigation
  useEffect(() => {
    if (location.state) {
      if (location.state.source) setSource(location.state.source);
      if (location.state.destination) {
        setDestination(location.state.destination);
      }
      if (location.state.duration) {
        setDuration(Number(location.state.duration));
      }
      if (location.state.budget) {
        setBudget(location.state.budget);
      }
      if (location.state.currency) {
        setCurrency(location.state.currency);
      }
      if (location.state.travelerCount) {
        setTravelerCount(Number(location.state.travelerCount));
      }
      if (location.state.transportPreference) {
        setTransportPreference(location.state.transportPreference);
      }
      if (location.state.journeyType) {
        setJourneyType(location.state.journeyType);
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

  // Track which fields were last populated by the NL parser so removed phrases clear stale values without clobbering manual overrides
  const parserOwnedRef = useRef({
    source: false,
    destination: false,
    transportPreference: false,
    journeyType: false,
    includeIntercityInBudget: false,
    dateMode: false,
    maxBudget: false,
    currency: false,
    travelers: false,
    budget: false
  });

  // Prefill from Destination Explorer navigation state
  useEffect(() => {
    const prefill = location.state?.prefill;
    if (!prefill) return;
    if (prefill.source !== undefined) setSource(prefill.source);
    if (prefill.destination) setDestination(prefill.destination);
    if (prefill.duration) setDuration(Number(prefill.duration));
    if (prefill.maxBudget !== undefined) setMaxBudget(String(prefill.maxBudget));
    if (prefill.currency) setCurrency(prefill.currency);
    if (prefill.travelerCount) setTravelerCount(Number(prefill.travelerCount));
    if (prefill.travelers) setTravelers(prefill.travelers);
    if (Array.isArray(prefill.interests) && prefill.interests.length > 0) setInterests(prefill.interests);
    if (prefill.transportPreference) setTransportPreference(prefill.transportPreference);
    if (prefill.includeIntercityInBudget !== undefined) setIncludeIntercityInBudget(Boolean(prefill.includeIntercityInBudget));
    if (prefill.dateMode) setDateMode(prefill.dateMode);
    if (prefill.travelMonth) setTravelMonth(prefill.travelMonth);
  }, [location.state]);

  // Natural language prompt parsing engine
  const parseNaturalPrompt = (text) => {
    if (!text.trim()) {
      setParsedMeta({});
      if (parserOwnedRef.current.source) {
        setSource('');
        parserOwnedRef.current.source = false;
      }
      if (parserOwnedRef.current.destination) {
        setDestination('');
        parserOwnedRef.current.destination = false;
      }
      if (parserOwnedRef.current.transportPreference) {
        setTransportPreference('recommend');
        parserOwnedRef.current.transportPreference = false;
      }
      if (parserOwnedRef.current.journeyType) {
        setJourneyType('round_trip');
        parserOwnedRef.current.journeyType = false;
      }
      if (parserOwnedRef.current.includeIntercityInBudget) {
        setIncludeIntercityInBudget(false);
        parserOwnedRef.current.includeIntercityInBudget = false;
      }
      if (parserOwnedRef.current.dateMode) {
        setDateMode('undecided');
        setStartDate('');
        setEndDate('');
        setTravelMonth('');
        parserOwnedRef.current.dateMode = false;
      }
      if (parserOwnedRef.current.maxBudget) {
        setMaxBudget('');
        parserOwnedRef.current.maxBudget = false;
      }
      return;
    }

    const detected = parseNaturalPromptText(text, { currentCurrency: currency });
    setParsedMeta(detected);

    // Synchronize to form state
    if (detected.source) {
      setSource(detected.source);
      parserOwnedRef.current.source = true;
    } else if (parserOwnedRef.current.source) {
      setSource('');
      parserOwnedRef.current.source = false;
    }
    if (detected.destination) {
      setDestination(detected.destination);
      parserOwnedRef.current.destination = true;
    } else if (parserOwnedRef.current.destination) {
      setDestination('');
      parserOwnedRef.current.destination = false;
    }
    if (detected.transportPreference) {
      setTransportPreference(detected.transportPreference);
      parserOwnedRef.current.transportPreference = true;
    } else if (parserOwnedRef.current.transportPreference) {
      setTransportPreference('recommend');
      parserOwnedRef.current.transportPreference = false;
    }
    if (detected.journeyType) {
      setJourneyType(detected.journeyType);
      parserOwnedRef.current.journeyType = true;
    } else if (parserOwnedRef.current.journeyType) {
      setJourneyType('round_trip');
      parserOwnedRef.current.journeyType = false;
    }
    if (detected.includeIntercityInBudget !== undefined) {
      setIncludeIntercityInBudget(Boolean(detected.includeIntercityInBudget));
      parserOwnedRef.current.includeIntercityInBudget = true;
    } else if (parserOwnedRef.current.includeIntercityInBudget) {
      setIncludeIntercityInBudget(false);
      parserOwnedRef.current.includeIntercityInBudget = false;
    }
    if (detected.duration) setDuration(detected.duration);
    if (detected.travelerCount) {
      setTravelerCount(detected.travelerCount);
      if (detected.travelers) {
        setTravelers(detected.travelers);
        parserOwnedRef.current.travelers = true;
      } else {
        setTravelers(detected.travelerCount === 1 ? 'solo' : 'group');
        parserOwnedRef.current.travelers = true;
      }
    } else if (detected.travelers) {
      setTravelers(detected.travelers);
      parserOwnedRef.current.travelers = true;
    } else if (parserOwnedRef.current.travelers) {
      setTravelers(Number(travelerCount) === 1 ? 'solo' : 'group');
      parserOwnedRef.current.travelers = false;
    }
    if (detected.currency) {
      setCurrency(detected.currency);
      parserOwnedRef.current.currency = true;
    }
    if (detected.maxBudget) {
      setMaxBudget(detected.maxBudget.toString());
      parserOwnedRef.current.maxBudget = true;
    } else if (parserOwnedRef.current.maxBudget) {
      setMaxBudget('');
      parserOwnedRef.current.maxBudget = false;
    }
    if (detected.budget) {
      setBudget(detected.budget);
      parserOwnedRef.current.budget = true;
    } else if (parserOwnedRef.current.budget) {
      setBudget('moderate');
      parserOwnedRef.current.budget = false;
    }

    if (detected.dateMode) {
      setDateMode(detected.dateMode);
      setStartDate(detected.dateMode === 'exact' ? (detected.startDate || '') : '');
      setEndDate(detected.dateMode === 'exact' ? (detected.endDate || '') : '');
      setTravelMonth(detected.dateMode === 'month' ? (detected.travelMonth || '') : '');
      parserOwnedRef.current.dateMode = true;
    } else if (parserOwnedRef.current.dateMode) {
      setDateMode('undecided');
      setStartDate('');
      setEndDate('');
      setTravelMonth('');
      parserOwnedRef.current.dateMode = false;
    }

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
    if (travelers === 'solo' && Number(travelerCount) !== 1) {
      setError('Solo traveler type requires exactly 1 traveler. Select Group, Couple, Family, or Friends.');
      return;
    }
    if (travelers === 'couple' && Number(travelerCount) !== 2) {
      setError('Couple traveler type requires exactly 2 travelers.');
      return;
    }
    if (!destination.trim()) {
      setError('Please enter a destination');
      return;
    }
    if (source.trim() && source.trim().toLowerCase() === destination.trim().toLowerCase()) {
      setError('Origin (Traveling From) and destination (Traveling To) cannot be the same location.');
      return;
    }
    if (parsedMeta.transportConflict) {
      setError(parsedMeta.transportConflict);
      return;
    }
    if (parsedMeta.travelerConflict) {
      setError(parsedMeta.travelerConflict);
      return;
    }
    if (parsedMeta.dateError) {
      setError(parsedMeta.dateError);
      return;
    }
    if (parsedMeta.durationConflict) {
      setError(parsedMeta.durationConflict);
      return;
    }
    if (parsedMeta.unsupportedCurrency) {
      setError('Only INR (₹) and USD ($) are supported currencies.');
      return;
    }
    if (dateMode === 'exact') {
      if (!startDate || !endDate) {
        setError('Please select both a start date and an end date, or switch to Approximate Month / Dates Undecided.');
        return;
      }
      const s = new Date(startDate);
      const ed = new Date(endDate);
      if (ed < s) {
        setError('End date cannot precede start date.');
        return;
      }
      const inclusive = Math.round((ed - s) / 86400000) + 1;
      if (inclusive !== Number(duration)) {
        setError(`Selected date range (${inclusive} days) conflicts with trip duration (${duration} days). Please align them before generating.`);
        return;
      }
    } else if (dateMode === 'month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(travelMonth || '').trim())) {
      setError('Please select a valid approximate travel month (YYYY-MM).');
      return;
    }

    setError(null);
    setIsGenerating(true);
    setIsSavedByPlan({ strict: false, enhanced: false });

    try {
      const response = await generateTripAPI(
        {
          source: source.trim() || undefined,
          destination: destination.trim(),
          duration: Number(duration),
          budget,
          travelers,
          travelerCount: Number(travelerCount),
          maxBudget: maxBudget ? parseFloat(maxBudget) : undefined,
          interests,
          currency,
          dateMode,
          startDate: dateMode === 'exact' ? startDate : undefined,
          endDate: dateMode === 'exact' ? endDate : undefined,
          travelMonth: dateMode === 'month' ? travelMonth : undefined,
          transportPreference,
          journeyType,
          includeIntercityInBudget,
          selfArrangedJourneyCost: (includeIntercityInBudget && transportPreference === 'self_arranged' && selfArrangedJourneyCost !== '') ? Number(selfArrangedJourneyCost) : undefined,
          confirmPrepaidZeroJourney: (includeIntercityInBudget && transportPreference === 'self_arranged') ? confirmPrepaidZeroJourney : false
        },
        token
      );

      if (response && response.data) {
        setDualPlanData(response.data);
        setActivePlanType('strict');
        setActiveDay(1);
        setIsBudgetStaleByPlan({ strict: false, enhanced: false });
        setRecalcErrorByPlan({ strict: null, enhanced: null });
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
  const currentPlan = dualPlanData && !dualPlanData.infeasible && !dualPlanData.constructionFailed
    ? (activePlanType === 'enhanced' && dualPlanData.enhancedPlan ? dualPlanData.enhancedPlan : dualPlanData.strictPlan || dualPlanData)
    : null;

  const isCurrentPlanBlockedFromSave = !currentPlan || isSaved || isRecalculatingBudget || isSwitchingTransport || (activePlanType !== 'enhanced' && currentPlan.estimatedCost?.isBudgetValidated === false) || (currentPlan.estimatedCost?.costValidationErrors?.length > 0);

  // Save Active Trip Plan with enriched attributes
  const handleSaveTrip = async () => {
    if (isCurrentPlanBlockedFromSave) return;

    setIsSaving(true);
    setError(null);

    try {
      const selectedPlanType = activePlanType === 'enhanced' && dualPlanData.enhancedPlan ? 'enhanced' : 'strict';
      const effectiveMaxBudget = isValidFiniteNumber(dualPlanData.maxBudget)
        ? dualPlanData.maxBudget
        : (maxBudget ? parseFloat(maxBudget) : null);

      const payloadToSave = {
        ...currentPlan,
        source: dualPlanData.source ?? (source.trim() || null),
        transportPreference: dualPlanData.transportPreference || transportPreference,
        journeyType: dualPlanData.journeyType || journeyType,
        includeIntercityInBudget: dualPlanData.includeIntercityInBudget ?? includeIntercityInBudget,
        selfArrangedJourneyCost: dualPlanData.selfArrangedJourneyCost ?? ((includeIntercityInBudget && transportPreference === 'self_arranged' && selfArrangedJourneyCost !== '') ? Number(selfArrangedJourneyCost) : null),
        confirmPrepaidZeroJourney: dualPlanData.confirmPrepaidZeroJourney ?? confirmPrepaidZeroJourney,
        planType: selectedPlanType,
        budget: currentPlan.budget || budget,
        country: dualPlanData.country || currentPlan.country || 'India',
        currency: getCurrencyCode(currentPlan.estimatedCost, currency),
        travelerCount: dualPlanData.travelerCount || travelerCount,
        maxBudget: effectiveMaxBudget,
        upgradeDetails: selectedPlanType === 'enhanced' ? (dualPlanData.upgradeDetails || undefined) : undefined,
        generationSource: currentPlan?.generationSource || (dualPlanData.generationSource === 'groq-partial-fallback' ? 'groq-standard' : dualPlanData.generationSource) || 'procedural-fallback',
        groundingUsed: !!dualPlanData.groundingUsed,
        sources: dualPlanData.sources || [],
        weatherSnapshot: dualPlanData.weatherSnapshot || null,
        packingChecklist: dualPlanData.packingChecklist || [],
        coordinates: dualPlanData.coordinates || null,
        dateMode: dualPlanData.dateMode || dateMode,
        startDate: dualPlanData.startDate || (dateMode === 'exact' ? startDate : null),
        endDate: dualPlanData.endDate || (dateMode === 'exact' ? endDate : null),
        travelMonth: dualPlanData.travelMonth || (dateMode === 'month' ? travelMonth : null),
        existingEffectiveChoices: currentPlan.estimatedCost?.effectiveChoices || undefined,
        existingComponents: currentPlan.estimatedCost?.components || undefined
      };

      const saveResponse = await saveTripAPI(payloadToSave, token);
      if (saveResponse?.data) {
        const saved = saveResponse.data;
        setDualPlanData((prev) => {
          if (!prev) return prev;
          const updatedActive = {
            ...currentPlan,
            itinerary: saved.itinerary || currentPlan.itinerary,
            estimatedCost: saved.estimatedCost || currentPlan.estimatedCost,
            accommodationRecommendations: saved.accommodationRecommendations || currentPlan.accommodationRecommendations
          };
          return selectedPlanType === 'enhanced'
            ? { ...prev, enhancedPlan: updatedActive }
            : { ...prev, strictPlan: updatedActive, itinerary: updatedActive.itinerary, estimatedCost: updatedActive.estimatedCost };
        });
      }
      setIsBudgetStaleByPlan((prev) => ({ ...prev, [selectedPlanType]: false }));
      setIsSavedByPlan((prev) => ({ ...prev, [selectedPlanType]: true }));
    } catch (err) {
      setError(err.message || 'Failed to save trip to your account');
    } finally {
      setIsSaving(false);
    }
  };

  // Recompute upgradeDetails comparison from valid finite totals only
  const computeUpgradeDetails = (strictCost, enhancedCost, maxBudgetVal, countVal, existingPerks) => {
    const strictMax = strictCost?.max;
    const enhancedMax = enhancedCost?.max;
    const bothValid = isValidFiniteNumber(strictMax) && isValidFiniteNumber(enhancedMax);
    const totalExtra = bothValid ? Math.max(enhancedMax - strictMax, 0) : null;
    const extraPerPerson = totalExtra !== null && countVal > 0 ? Math.round(totalExtra / countVal) : null;
    const extraOverUserBudget = isValidFiniteNumber(enhancedMax) && isValidFiniteNumber(maxBudgetVal) && maxBudgetVal > 0
      ? Math.max(enhancedMax - maxBudgetVal, 0)
      : null;
    const indicativeTarget = isValidFiniteNumber(maxBudgetVal) && maxBudgetVal > 0
      ? Math.round(maxBudgetVal * 1.45)
      : null;
    return {
      totalExtra,
      extraPerPerson,
      extraOverUserBudget,
      indicativeTarget,
      perks: existingPerks || []
    };
  };

  // Authoritative server-side budget recalculation for manual edits (per-plan isolated)
  const triggerBudgetRecalculation = async (targetPlanType, targetPlan) => {
    if (!targetPlan || !dualPlanData) return;

    if (recalcAbortsRef.current[targetPlanType]) {
      recalcAbortsRef.current[targetPlanType].abort();
    }
    const controller = new AbortController();
    recalcAbortsRef.current[targetPlanType] = controller;
    const requestId = ++recalcRequestIdsRef.current[targetPlanType];

    setIsRecalculatingByPlan((prev) => ({ ...prev, [targetPlanType]: true }));
    setRecalcErrorByPlan((prev) => ({ ...prev, [targetPlanType]: null }));

    try {
      const currCode = getCurrencyCode(targetPlan.estimatedCost, currency);
      const countVal = dualPlanData.travelerCount || travelerCount || 1;
      const durVal = targetPlan.duration || dualPlanData.duration || duration || 3;
      const response = await recalculateBudgetAPI(
        {
          itinerary: targetPlan.itinerary,
          duration: durVal,
          travelerCount: countVal,
          budget: targetPlan.budget || budget,
          currency: currCode,
          maxBudget: dualPlanData.maxBudget ?? null,
          planType: targetPlanType,
          source: dualPlanData.source ?? (source.trim() || null),
          destination: targetPlan.destination || dualPlanData.destination || destination.trim(),
          country: dualPlanData.country || targetPlan.country || 'India',
          travelers: targetPlan.travelers || dualPlanData.travelers || travelers,
          dateMode: dualPlanData.dateMode || dateMode,
          startDate: dualPlanData.startDate || (dateMode === 'exact' ? startDate : null),
          endDate: dualPlanData.endDate || (dateMode === 'exact' ? endDate : null),
          transportPreference: dualPlanData.transportPreference || transportPreference,
          journeyType: dualPlanData.journeyType || journeyType,
          includeIntercityInBudget: dualPlanData.includeIntercityInBudget ?? includeIntercityInBudget,
          selfArrangedJourneyCost: dualPlanData.selfArrangedJourneyCost ?? null,
          confirmPrepaidZeroJourney: dualPlanData.confirmPrepaidZeroJourney ?? false,
          existingEffectiveChoices: targetPlan.estimatedCost?.effectiveChoices || null,
          existingComponents: targetPlan.estimatedCost?.components || null,
          summary: targetPlan.summary || '',
          weatherSnapshot: dualPlanData.weatherSnapshot || null,
          existingChecklist: dualPlanData.packingChecklist || null,
          interests: targetPlan.interests || dualPlanData.interests || []
        },
        token,
        { signal: controller.signal }
      );

      if (requestId !== recalcRequestIdsRef.current[targetPlanType]) return;

      const newEstimatedCost = response?.data?.estimatedCost;
      if (!newEstimatedCost) {
        throw new Error('Invalid recalculation response from server');
      }
      const newAccommodationRecs = response?.data?.accommodationRecommendations || null;
      const newItinerary = Array.isArray(response?.data?.itinerary) ? response.data.itinerary : null;
      const newSummary = response?.data?.summary || null;
      const newPackingChecklist = Array.isArray(response?.data?.packingChecklist) ? response.data.packingChecklist : null;

      setDualPlanData((prev) => {
        if (!prev) return prev;
        const updatedStrict = targetPlanType === 'strict'
          ? {
              ...prev.strictPlan,
              ...(newItinerary ? { itinerary: newItinerary } : {}),
              ...(newSummary ? { summary: newSummary } : {}),
              estimatedCost: newEstimatedCost,
              ...(newAccommodationRecs ? { accommodationRecommendations: newAccommodationRecs } : {})
            }
          : prev.strictPlan;
        const updatedEnhanced = targetPlanType === 'enhanced'
          ? {
              ...prev.enhancedPlan,
              ...(newItinerary ? { itinerary: newItinerary } : {}),
              ...(newSummary ? { summary: newSummary } : {}),
              estimatedCost: newEstimatedCost,
              ...(newAccommodationRecs ? { accommodationRecommendations: newAccommodationRecs } : {})
            }
          : prev.enhancedPlan;

        const nextUpgradeDetails = computeUpgradeDetails(
          updatedStrict?.estimatedCost,
          updatedEnhanced?.estimatedCost,
          prev.maxBudget,
          prev.travelerCount || travelerCount || 1,
          prev.upgradeDetails?.perks
        );

        return {
          ...prev,
          strictPlan: updatedStrict,
          enhancedPlan: updatedEnhanced,
          upgradeDetails: nextUpgradeDetails,
          ...(newPackingChecklist ? { packingChecklist: newPackingChecklist } : {}),
          ...(targetPlanType === 'strict' ? { estimatedCost: newEstimatedCost, ...(newItinerary ? { itinerary: newItinerary } : {}), ...(newSummary ? { summary: newSummary } : {}) } : {})
        };
      });
      setIsBudgetStaleByPlan((prev) => ({ ...prev, [targetPlanType]: false }));
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (requestId !== recalcRequestIdsRef.current[targetPlanType]) return;
      setIsBudgetStaleByPlan((prev) => ({ ...prev, [targetPlanType]: true }));
      setRecalcErrorByPlan((prev) => ({ ...prev, [targetPlanType]: err.message || 'Failed to recalculate budget.' }));
    } finally {
      if (requestId === recalcRequestIdsRef.current[targetPlanType]) {
        setIsRecalculatingByPlan((prev) => ({ ...prev, [targetPlanType]: false }));
      }
    }
  };

  // Handler for conversational refinement updates
  const handleRefineComplete = (updatedPlan, { markStale = false, packingChecklist = null } = {}) => {
    const targetPlanType = activePlanType === 'enhanced' && dualPlanData?.enhancedPlan ? 'enhanced' : 'strict';
    setDualPlanData((prev) => {
      if (!prev) return prev;
      const updatedStrict = targetPlanType === 'enhanced' ? prev.strictPlan : updatedPlan;
      const updatedEnhanced = targetPlanType === 'enhanced' ? updatedPlan : prev.enhancedPlan;
      const nextUpgradeDetails = computeUpgradeDetails(
        updatedStrict?.estimatedCost,
        updatedEnhanced?.estimatedCost,
        prev.maxBudget,
        prev.travelerCount || travelerCount || 1,
        prev.upgradeDetails?.perks
      );
      return {
        ...prev,
        strictPlan: updatedStrict,
        enhancedPlan: updatedEnhanced,
        upgradeDetails: nextUpgradeDetails,
        ...(packingChecklist ? { packingChecklist } : {}),
        ...(targetPlanType === 'enhanced' ? {} : { itinerary: updatedPlan.itinerary, estimatedCost: updatedPlan.estimatedCost })
      };
    });
    setIsBudgetStaleByPlan((prev) => ({ ...prev, [targetPlanType]: markStale }));
    setIsSavedByPlan((prev) => ({ ...prev, [targetPlanType]: false }));
  };

  // Handler for saving edited activity or adding new activity
  const handleSaveActivityModal = (formData) => {
    if (!editingActivityMeta || !currentPlan) return;
    const { dayIdx, actIdx, isNew } = editingActivityMeta;
    const targetPlanType = activePlanType === 'enhanced' && dualPlanData?.enhancedPlan ? 'enhanced' : 'strict';

    const updatedItinerary = JSON.parse(JSON.stringify(currentPlan.itinerary || []));
    if (!updatedItinerary[dayIdx]) return;

    const center = dualPlanData?.coordinates;
    const approxCoords = center && isValidFiniteNumber(center.lat) && isValidFiniteNumber(center.lng)
      ? { lat: Number((center.lat + 0.004 * (dayIdx + 1)).toFixed(5)), lng: Number((center.lng + 0.004 * (dayIdx + 1)).toFixed(5)) }
      : undefined;

    if (isNew) {
      const newActivity = { ...formData, userEdited: true, ...(approxCoords ? { coordinates: approxCoords } : {}) };
      updatedItinerary[dayIdx].activities = updatedItinerary[dayIdx].activities || [];
      updatedItinerary[dayIdx].activities.push(newActivity);
    } else {
      const prevAct = updatedItinerary[dayIdx].activities[actIdx] || {};
      const locationChanged = (prevAct.location || '').trim() !== (formData.location || '').trim();
      const nextCoords = locationChanged ? approxCoords : prevAct.coordinates;
      updatedItinerary[dayIdx].activities[actIdx] = {
        ...formData,
        userEdited: true,
        ...(nextCoords ? { coordinates: nextCoords } : {})
      };
    }

    const updatedPlan = {
      ...currentPlan,
      itinerary: updatedItinerary
    };

    handleRefineComplete(updatedPlan, { markStale: true });
    setEditingActivityMeta(null);
    triggerBudgetRecalculation(targetPlanType, updatedPlan);
  };

  // Handler for deleting an activity
  const handleDeleteActivity = (dayIdx, actIdx) => {
    if (!currentPlan) return;
    if (!window.confirm('Remove this activity from your schedule?')) return;
    const targetPlanType = activePlanType === 'enhanced' && dualPlanData?.enhancedPlan ? 'enhanced' : 'strict';

    const updatedItinerary = JSON.parse(JSON.stringify(currentPlan.itinerary || []));
    if (updatedItinerary[dayIdx]?.activities) {
      updatedItinerary[dayIdx].activities.splice(actIdx, 1);
    }

    const updatedPlan = {
      ...currentPlan,
      itinerary: updatedItinerary
    };

    handleRefineComplete(updatedPlan, { markStale: true });
    triggerBudgetRecalculation(targetPlanType, updatedPlan);
  };

  // WhatsApp Share Functionality
  const handleShareWhatsApp = () => {
    if (!currentPlan) return;
    const currSym = currentPlan.estimatedCost?.currencySymbol || (currency === 'USD' ? '$' : '₹');
    
    let text = `✈️ *TravelAI Itinerary (${activePlanType === 'enhanced' ? 'Upgrade Plan' : 'Strict Budget'}): ${currentPlan.destination}*\n`;
    text += `🗓️ *Duration:* ${currentPlan.duration} Days | 👥 *Travelers:* ${currentPlan.travelerCount || travelerCount}\n`;
    if (currentPlan.estimatedCost) {
      const planCurr = getCurrencyCode(currentPlan.estimatedCost, currency);
      text += `🏷️ *Estimated Total:* ${formatCostRange(currentPlan.estimatedCost.min, currentPlan.estimatedCost.max, planCurr)} (${planCurr})\n`;
      if (isValidFiniteNumber(currentPlan.estimatedCost.perPerson)) {
        text += `👤 *Per Person:* ~${formatCurrency(currentPlan.estimatedCost.perPerson, planCurr)}\n`;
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

      {/* Main Container */}
      <main className="dashboard-main screen-only-view">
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
              <Sparkles size={56} color="#244D3E" />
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
                    <Zap size={16} color="#244D3E" />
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
                    {parsedMeta.source && (
                      <span className="parsed-chip">🛫 From: {parsedMeta.source}</span>
                    )}
                    {parsedMeta.destination && (
                      <span className="parsed-chip">📍 To: {parsedMeta.destination}</span>
                    )}
                    {parsedMeta.transportPreference && (
                      <span className="parsed-chip">🚄 Mode: {parsedMeta.transportPreference.replace('_', ' ')}</span>
                    )}
                    {parsedMeta.journeyType && (
                      <span className="parsed-chip">{parsedMeta.journeyType === 'one_way' ? '→ One Way' : '⇄ Round Trip'}</span>
                    )}
                    {parsedMeta.includeIntercityInBudget !== undefined && (
                      <span className="parsed-chip">
                        {parsedMeta.includeIntercityInBudget ? '💼 Scope: Complete Journey' : '📍 Scope: Destination Only'}
                      </span>
                    )}
                    {parsedMeta.duration && (
                      <span className="parsed-chip">🗓️ {parsedMeta.duration} Days</span>
                    )}
                    {parsedMeta.travelerCount && (
                      <span className="parsed-chip">👥 {parsedMeta.travelerCount} Travelers</span>
                    )}
                    {parsedMeta.maxBudget && (
                      <span className="parsed-chip">
                        Max {formatCurrency(parsedMeta.maxBudget, parsedMeta.currency || currency)}
                        {parsedMeta.budgetIsApproximate ? ' (approx)' : ''}
                      </span>
                    )}
                    {parsedMeta.dateMode === 'exact' && parsedMeta.startDate && (
                      <span className="parsed-chip">
                        {parsedMeta.startDate}{parsedMeta.endDate && parsedMeta.endDate !== parsedMeta.startDate ? ` → ${parsedMeta.endDate}` : ''}
                      </span>
                    )}
                    {parsedMeta.dateMode === 'month' && parsedMeta.travelMonth && (
                      <span className="parsed-chip">Month: {parsedMeta.travelMonth}</span>
                    )}
                    {parsedMeta.budgetInterpretation && (
                      <span className="parsed-chip">{parsedMeta.budgetInterpretation}</span>
                    )}
                    {(parsedMeta.transportConflict || parsedMeta.travelerConflict || parsedMeta.dateError || parsedMeta.durationConflict || parsedMeta.travelerAmbiguityNote || parsedMeta.unsupportedCurrency) && (
                      <span className="parsed-chip" style={{ background: '#FEF2F2', color: '#B42318', borderColor: '#FECACA' }}>
                        {parsedMeta.transportConflict || parsedMeta.travelerConflict || parsedMeta.dateError || parsedMeta.durationConflict || parsedMeta.travelerAmbiguityNote || 'Only INR and USD are supported.'}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <form onSubmit={handleGenerateTrip}>
                {/* Source & Destination Inputs */}
                <div className="form-group">
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                    <div>
                      <label className="form-label" htmlFor="source-input">
                        Traveling From (Optional)
                      </label>
                      <div className="input-container">
                        <input
                          id="source-input"
                          type="text"
                          className="form-input"
                          placeholder="e.g. Mumbai, Delhi, Bengaluru..."
                          value={source}
                          onChange={(e) => {
                            setSource(e.target.value);
                            parserOwnedRef.current.source = false;
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="form-label" htmlFor="destination-input">
                        Traveling To
                      </label>
                      <div className="input-container">
                        <input
                          id="destination-input"
                          type="text"
                          className="form-input"
                          placeholder="e.g. Goa, Manali, Kerala, Jaipur, Tokyo..."
                          value={destination}
                          onChange={(e) => {
                            setDestination(e.target.value);
                            parserOwnedRef.current.destination = false;
                          }}
                          required
                        />
                      </div>
                    </div>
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
                        onClick={() => {
                          setDestination(city);
                          parserOwnedRef.current.destination = false;
                        }}
                      >
                        {city}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Intercity Journey & Transport Configuration */}
                <div className="form-group" style={{ marginTop: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.65rem' }}>
                    <label className="form-label" style={{ margin: 0 }}>
                      Intercity Transport Preference &amp; Journey Type
                    </label>
                    <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                      {[
                        { id: 'round_trip', label: 'Round Trip', Icon: ArrowLeftRight },
                        { id: 'one_way', label: 'One Way', Icon: ArrowRight }
                      ].map(({ id, label, Icon }) => (
                        <button
                          type="button"
                          key={id}
                          id={`journey-type-${id}`}
                          className={`btn ${journeyType === id ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ width: 'auto', padding: '0.35rem 0.75rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                          onClick={() => {
                            setJourneyType(id);
                            parserOwnedRef.current.journeyType = false;
                          }}
                        >
                          <Icon size={13} />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '0.6rem' }}>
                    {[
                      { id: 'recommend', label: 'Recommend', Icon: Sparkles },
                      { id: 'flight', label: 'Flight', Icon: Plane },
                      { id: 'train', label: 'Train', Icon: Train },
                      { id: 'bus', label: 'Bus', Icon: Bus },
                      { id: 'car', label: 'Car / Drive', Icon: Car },
                      { id: 'self_arranged', label: 'Self-Arranged', Icon: Briefcase }
                    ].map(({ id, label, Icon }) => (
                      <button
                        type="button"
                        key={id}
                        id={`transport-opt-${id}`}
                        className={`option-btn ${transportPreference === id ? 'selected' : ''}`}
                        style={{ padding: '0.65rem 0.75rem', display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
                        onClick={() => {
                          setTransportPreference(id);
                          parserOwnedRef.current.transportPreference = false;
                        }}
                      >
                        <Icon size={15} />
                        <span className="option-title" style={{ fontSize: '0.82rem', margin: 0 }}>{label}</span>
                      </button>
                    ))}
                  </div>

                  <label
                    htmlFor="include-intercity-checkbox"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      marginTop: '0.75rem',
                      fontSize: '0.85rem',
                      color: '#334155',
                      cursor: 'pointer',
                      fontWeight: 500
                    }}
                  >
                    <input
                      id="include-intercity-checkbox"
                      type="checkbox"
                      checked={includeIntercityInBudget}
                      onChange={(e) => {
                        setIncludeIntercityInBudget(e.target.checked);
                        parserOwnedRef.current.includeIntercityInBudget = false;
                      }}
                      style={{ width: '16px', height: '16px', accentColor: '#0F766E' }}
                    />
                    <span>Include intercity expenses in total budget</span>
                  </label>

                  {includeIntercityInBudget && transportPreference === 'self_arranged' && (
                    <div style={{ marginTop: '0.65rem', padding: '0.75rem', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #CBD5E1', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
                      <div>
                        <label htmlFor="self-arranged-cost-input" style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                          Self-Arranged Journey Cost ({currency})
                        </label>
                        <input
                          id="self-arranged-cost-input"
                          type="number"
                          min="0"
                          className="form-input"
                          placeholder={`e.g. ${currency === 'USD' ? '150' : '3500'}`}
                          value={confirmPrepaidZeroJourney ? '0' : selfArrangedJourneyCost}
                          disabled={confirmPrepaidZeroJourney}
                          onChange={(e) => setSelfArrangedJourneyCost(e.target.value)}
                          style={{ maxWidth: '180px' }}
                        />
                      </div>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: '#334155', cursor: 'pointer', marginTop: '1rem' }}>
                        <input
                          id="confirm-prepaid-zero-checkbox"
                          type="checkbox"
                          checked={confirmPrepaidZeroJourney}
                          onChange={(e) => {
                            setConfirmPrepaidZeroJourney(e.target.checked);
                            if (e.target.checked) setSelfArrangedJourneyCost('0');
                          }}
                          style={{ width: '15px', height: '15px', accentColor: '#0F766E' }}
                        />
                        <span>Prepaid / externally covered ({currency === 'USD' ? '$0' : '₹0'} additional cost)</span>
                      </label>
                    </div>
                  )}

                  {(includeIntercityInBudget || transportPreference === 'self_arranged') && (
                    <div
                      id="intercity-budget-notice"
                      style={{
                        marginTop: '0.6rem',
                        padding: '0.65rem 0.85rem',
                        borderRadius: '10px',
                        background: '#F0FDFA',
                        border: '1px solid #CCFBF1',
                        color: '#115E59',
                        fontSize: '0.82rem',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.5rem'
                      }}
                    >
                      <Info size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                      <span>
                        {includeIntercityInBudget
                          ? 'Complete journey budgeting enabled: the conservative upper intercity estimate will be reserved before allocating destination expenses.'
                          : 'Self-arranged transportation selected: destination expenses will be budgeted separately.'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Travel Dates Mode */}
                <div className="form-group" style={{ marginTop: '1.5rem' }}>
                  <label className="form-label">Travel Dates</label>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                    {[
                      { id: 'undecided', label: 'Dates Undecided' },
                      { id: 'exact', label: 'Exact Dates' },
                      { id: 'month', label: 'Approximate Month' }
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDateMode(m.id)}
                        className={`btn ${dateMode === m.id ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ width: 'auto', padding: '0.45rem 0.9rem', fontSize: '0.85rem' }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {dateMode === 'exact' && (
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <div>
                        <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Start Date</label>
                        <input
                          type="date"
                          className="form-input"
                          min={new Date().toISOString().slice(0, 10)}
                          value={startDate}
                          onChange={(e) => {
                            const s = e.target.value;
                            setStartDate(s);
                            if (s && endDate) {
                              const diff = Math.round((new Date(endDate) - new Date(s)) / 86400000) + 1;
                              if (diff >= 1 && diff <= 14) setDuration(diff);
                            }
                          }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>End Date</label>
                        <input
                          type="date"
                          className="form-input"
                          min={startDate || new Date().toISOString().slice(0, 10)}
                          value={endDate}
                          onChange={(e) => {
                            const ed = e.target.value;
                            setEndDate(ed);
                            if (startDate && ed) {
                              const diff = Math.round((new Date(ed) - new Date(startDate)) / 86400000) + 1;
                              if (diff >= 1 && diff <= 14) setDuration(diff);
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}
                  {dateMode === 'month' && (
                    <div>
                      <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Expected Travel Month</label>
                      <input
                        type="month"
                        className="form-input"
                        min={new Date().toISOString().slice(0, 7)}
                        value={travelMonth}
                        onChange={(e) => setTravelMonth(e.target.value)}
                        style={{ maxWidth: '220px' }}
                      />
                    </div>
                  )}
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
                        onWheel={(e) => e.currentTarget.blur()}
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

        {/* State 3: Display Error / Infeasible Budget / Generated Itinerary */}
        {!isGenerating && dualPlanData?.infeasible && (!dualPlanData.errorType || dualPlanData.errorType === 'budget_infeasible') && isValidFiniteNumber(dualPlanData.minimumFeasibleCost) && (
          <div className="glass-panel" id="infeasible-budget-panel" style={{ padding: '2rem', marginTop: '1.5rem', border: '1px solid rgba(239, 68, 68, 0.35)' }}>
            <h2 style={{ color: 'var(--color-error)', marginBottom: '0.75rem' }}>Budget Below Minimum Feasible Cost</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              {dualPlanData.reason}
            </p>
            <div className="cost-grid" style={{ marginBottom: '1.25rem' }}>
              <div className="cost-card">
                <div className="cost-card-header">Your Maximum Budget</div>
                <div className="cost-card-val">{formatCurrency(dualPlanData.maxBudget, dualPlanData.currency || currency)}</div>
              </div>
              <div className="cost-card">
                <div className="cost-card-header">Minimum Supported Cost</div>
                <div className="cost-card-val">{formatCurrency(dualPlanData.minimumFeasibleCost, dualPlanData.currency || currency)}</div>
              </div>
              <div className="cost-card">
                <div className="cost-card-header">Required Additional Budget</div>
                <div className="cost-card-val" style={{ color: 'var(--color-error)' }}>{formatCurrency(dualPlanData.shortfall, dualPlanData.currency || currency)}</div>
              </div>
            </div>
            {Array.isArray(dualPlanData.adjustmentSuggestions) && dualPlanData.adjustmentSuggestions.length > 0 && (
              <div style={{ marginBottom: '1.25rem' }}>
                <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Suggested Parameter Adjustments</div>
                <ul style={{ margin: 0, paddingLeft: '1.25rem', color: 'var(--text-secondary)' }}>
                  {dualPlanData.adjustmentSuggestions.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ul>
              </div>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setDualPlanData(null);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              Adjust Parameters
            </button>
          </div>
        )}

        {!isGenerating && dualPlanData?.infeasible && !((!dualPlanData.errorType || dualPlanData.errorType === 'budget_infeasible') && isValidFiniteNumber(dualPlanData.minimumFeasibleCost)) && (() => {
          const errorTitles = {
            unresolved_source: 'Origin Location Could Not Be Resolved',
            unresolved_destination: 'Destination Location Could Not Be Resolved',
            ambiguous_location: 'Ambiguous Location Name',
            unsupported_transport_mode: 'Unsupported Transportation Mode for Route',
            temporary_provider_failure: 'Temporary Location Lookup Error',
            transport_estimate_unavailable: 'Transportation Estimate Unavailable'
          };
          const title = errorTitles[dualPlanData.errorType] || 'Journey Validation Required';
          return (
            <div className="glass-panel" id="journey-error-panel" style={{ padding: '2rem', marginTop: '1.5rem', border: '1px solid rgba(245, 158, 11, 0.45)' }}>
              <h2 style={{ color: '#92400E', marginBottom: '0.75rem' }}>{title}</h2>
              <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                {dualPlanData.reason}
              </p>
              {Array.isArray(dualPlanData.candidates) && dualPlanData.candidates.length > 0 && (
                <div style={{ marginBottom: '1rem', padding: '0.75rem', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.35rem' }}>Matching Locations Found:</div>
                  <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    {dualPlanData.candidates.map((cand, idx) => (
                      <li key={idx}>{[cand.name, cand.state, cand.country].filter(Boolean).join(', ')}</li>
                    ))}
                  </ul>
                </div>
              )}
              {Array.isArray(dualPlanData.adjustmentSuggestions) && dualPlanData.adjustmentSuggestions.length > 0 && (
                <div style={{ marginBottom: '1.25rem' }}>
                  <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Suggested Next Steps</div>
                  <ul style={{ margin: 0, paddingLeft: '1.25rem', color: 'var(--text-secondary)' }}>
                    {dualPlanData.adjustmentSuggestions.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setDualPlanData(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                Adjust Parameters
              </button>
            </div>
          );
        })()}

        {!isGenerating && dualPlanData?.constructionFailed && (
          <div className="glass-panel" id="construction-failed-panel" style={{ padding: '2rem', marginTop: '1.5rem', border: '1px solid rgba(245, 158, 11, 0.35)' }}>
            <h2 style={{ color: 'var(--color-warning)', marginBottom: '0.75rem' }}>Unable to Construct Compliant Itinerary</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              {dualPlanData.reason || 'Could not construct an itinerary within your maximum budget despite optimization.'}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setDualPlanData(null);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              Adjust Parameters
            </button>
          </div>
        )}

        {!isGenerating && dualPlanData && currentPlan && (
          <div className="itinerary-container">
            {/* Grounding Status & Source Citations Bar */}
            <div className="grounding-status-bar">
              {(() => {
                const activeSource = currentPlan?.generationSource || dualPlanData.generationSource || 'procedural-fallback';
                return (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span className={`grounding-badge ${
                    activeSource === 'ai-grounded' ? 'badge-grounded' :
                    activeSource === 'groq-standard' ? 'badge-groq' :
                    activeSource === 'groq-partial-fallback' ? 'badge-ai-standard' :
                    activeSource === 'ai-standard' ? 'badge-ai-standard' : 'badge-procedural'
                  }`}>
                    {activeSource === 'ai-grounded' ? 'AI-Generated Itinerary (Web Context)' :
                     activeSource === 'groq-standard' ? 'AI-Generated Itinerary (Groq GPT-OSS 120B)' :
                     activeSource === 'groq-partial-fallback' ? 'Mixed AI & Fallback Itinerary' :
                     activeSource === 'ai-standard' ? 'AI-Generated Itinerary' : 'Curated Fallback Itinerary'}
                  </span>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {activeSource === 'ai-grounded' 
                      ? 'Synthesized with real-time web research' 
                      : activeSource === 'groq-standard'
                      ? 'AI-generated via Groq high-speed inference'
                      : activeSource === 'groq-partial-fallback'
                      ? 'Active plan reflects partial AI/fallback synthesis'
                      : activeSource === 'ai-standard'
                      ? 'AI-generated with verified destination model'
                      : 'Curated offline synthesis engine'}
                  </span>
                </div>
                );
              })()}

              {(() => {
                const activeStatus = getBudgetStatusInfo({
                  estimatedCost: currentPlan.estimatedCost,
                  maxBudget: dualPlanData.maxBudget,
                  planType: activePlanType,
                  isBudgetStale
                });
                const statusColor =
                  activeStatus.tone === 'success' ? '#34D399' :
                  activeStatus.tone === 'error' ? 'var(--color-error)' :
                  activeStatus.tone === 'warning' ? '#FBBF24' : '#93C5FD';
                return (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <ShieldCheck size={15} color={statusColor} />
                    <span style={{ color: statusColor, fontWeight: 600 }}>
                      {activeStatus.badgeLabel}
                    </span>
                  </div>
                );
              })()}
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
                  disabled={isSaving || isCurrentPlanBlockedFromSave}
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
                existingChecklist={dualPlanData?.packingChecklist || null}
                weatherSnapshot={dualPlanData?.weatherSnapshot || null}
                onRefineComplete={handleRefineComplete}
                onClose={() => setShowRefinementChat(false)}
              />
            )}

            {/* ================= DUAL ITINERARY TABS TOGGLE ================= */}
            {dualPlanData.strictPlan && dualPlanData.enhancedPlan && (() => {
              const strictCurr = getCurrencyCode(dualPlanData.strictPlan.estimatedCost, currency);
              const enhancedCurr = getCurrencyCode(dualPlanData.enhancedPlan.estimatedCost, currency);
              const strictStatus = getBudgetStatusInfo({
                estimatedCost: dualPlanData.strictPlan.estimatedCost,
                maxBudget: dualPlanData.maxBudget,
                planType: 'strict',
                isBudgetStale: activePlanType === 'strict' && isBudgetStale
              });
              const extraPerPerson = dualPlanData.upgradeDetails?.extraPerPerson;
              return (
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
                      <span className="dual-tab-title">Primary Travel Plan</span>
                      <span className={`dual-tab-badge badge-strict tone-${strictStatus.tone}`}>
                        {strictStatus.badgeLabel}
                      </span>
                    </div>
                    <div className="dual-tab-amount">
                      {formatCurrency(dualPlanData.strictPlan.estimatedCost?.max, strictCurr, 'Unavailable')}
                    </div>
                    <div className="dual-tab-sub">
                      ~{formatCurrency(dualPlanData.strictPlan.estimatedCost?.perPerson, strictCurr, 'Unavailable')} per person • {dualPlanData.strictPlan.budget || 'budget'} tier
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
                      <span className="dual-tab-title">
                        {dualPlanData.enhancedPlan.budget === 'luxury' ? 'Luxury Alternative' : 'Recommended Upgrade'}
                      </span>
                      <span className="dual-tab-badge badge-upgrade">
                        {isValidFiniteNumber(extraPerPerson)
                          ? `+${formatCurrency(extraPerPerson, enhancedCurr)}/person`
                          : 'Upgrade Option'}
                      </span>
                    </div>
                    <div className="dual-tab-amount">
                      {formatCurrency(dualPlanData.enhancedPlan.estimatedCost?.max, enhancedCurr, 'Unavailable')}
                    </div>
                    <div className="dual-tab-sub">
                      ~{formatCurrency(dualPlanData.enhancedPlan.estimatedCost?.perPerson, enhancedCurr, 'Unavailable')} per person • {dualPlanData.enhancedPlan.budget || 'moderate'} tier
                    </div>
                  </div>
                </div>
              );
            })()}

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
            {activePlanType === 'strict' && dualPlanData.upgradeDetails && (() => {
              const upgCurr = getCurrencyCode(dualPlanData.enhancedPlan?.estimatedCost || currentPlan.estimatedCost, currency);
              const extraPP = dualPlanData.upgradeDetails.extraPerPerson;
              const totalEx = dualPlanData.upgradeDetails.totalExtra;
              return (
                <div className="upgrade-callout-banner">
                  <div className="upgrade-callout-content">
                    <h3 className="upgrade-callout-header">
                      <Sparkles size={18} color="#F59E0B" />
                      {isValidFiniteNumber(extraPP)
                        ? `Enhance Your Experience for ${formatCurrency(extraPP, upgCurr)} more per person!`
                        : 'Enhance Your Experience with the Upgraded Plan!'}
                    </h3>
                    <p className="upgrade-callout-desc">
                      {isValidFiniteNumber(totalEx)
                        ? `Unlock upgraded stays, private transfers, and curated experiences for a total difference of ${formatCurrency(totalEx, upgCurr)}.`
                        : 'Upgrade comparison total is currently unavailable because one of the plans has unvalidated activity costs.'}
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
              );
            })()}

            {/* Hero Overview */}
            <div className="itinerary-hero">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <h1 className="hero-title" style={{ fontSize: '2.5rem', marginBottom: '0.35rem' }}>
                    {dualPlanData?.source ? `${dualPlanData.source} → ${currentPlan.destination}` : currentPlan.destination}
                  </h1>
                </div>
                <span className={`badge ${activePlanType === 'enhanced' ? 'badge-upgrade' : 'badge-strict'}`} style={{ fontSize: '0.85rem', padding: '0.35rem 0.9rem' }}>
                  {activePlanType === 'enhanced' ? '✨ Enhanced Travel Plan' : '🛡️ Primary Travel Plan'}
                </span>
              </div>

              <div className="itinerary-badges">
                {(dualPlanData?.transportPreference || currentPlan.transportPreference) && (
                  <span className="hero-pill">
                    <Navigation size={14} color="#0F766E" />
                    <span style={{ textTransform: 'capitalize' }}>
                      {(dualPlanData?.transportPreference || currentPlan.transportPreference).replace('_', ' ')} ({(dualPlanData?.journeyType || currentPlan.journeyType) === 'one_way' ? 'One Way' : 'Round Trip'})
                    </span>
                  </span>
                )}
                <span className="hero-pill">
                  <Calendar size={14} color="#244D3E" />
                  <span>{currentPlan.duration} Days</span>
                </span>
                <span className="hero-pill">
                  <Coins size={14} color="#10B981" />
                  <span style={{ textTransform: 'capitalize' }}>{currentPlan.budget} Tier</span>
                </span>
                <span className="hero-pill">
                  <Users size={14} color="#F59E0B" />
                  <span style={{ textTransform: 'capitalize' }}>
                    {(() => {
                      const c = currentPlan.travelerCount || travelerCount;
                      return `${c} ${c === 1 ? 'Traveler' : 'Travelers'} (${currentPlan.travelers})`;
                    })()}
                  </span>
                </span>
              </div>

              {currentPlan.summary && (
                <p className="itinerary-summary">{currentPlan.summary}</p>
              )}

              {/* Estimated Budget Panel (Independently Validated) */}
              {isRecalculatingBudget && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.75rem', color: '#38BDF8', fontSize: '0.85rem', fontWeight: 600 }} id="recalculating-budget-indicator">
                  <div className="spinner-small"></div>
                  <span>Recalculating budget...</span>
                </div>
              )}
              {recalcError && (
                <div className="alert alert-error" style={{ marginTop: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }} id="recalc-error-banner">
                  <span>{recalcError}</span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ width: 'auto', padding: '0.3rem 0.75rem', fontSize: '0.78rem' }}
                    onClick={() => triggerBudgetRecalculation(activePlanType === 'enhanced' ? 'enhanced' : 'strict', currentPlan)}
                  >
                    Retry Recalculation
                  </button>
                </div>
              )}
              {currentPlan.estimatedCost && (
                <BudgetSummaryPanel
                  estimatedCost={currentPlan.estimatedCost}
                  maxBudget={dualPlanData.maxBudget ?? null}
                  planType={activePlanType}
                  isBudgetStale={isBudgetStale}
                  fallbackCurrency={currency}
                  hasSource={Boolean(dualPlanData.source ?? source.trim())}
                  includeIntercityInBudget={Boolean(dualPlanData.includeIntercityInBudget ?? includeIntercityInBudget)}
                />
              )}

              <TransportOptionsPanel
                initialEstimate={dualPlanData.transportEstimate}
                source={dualPlanData.source ?? (source.trim() || null)}
                destination={currentPlan.destination}
                travelerCount={dualPlanData.travelerCount || travelerCount}
                transportPreference={dualPlanData.transportPreference || transportPreference}
                journeyType={dualPlanData.journeyType || journeyType}
                currency={getCurrencyCode(currentPlan.estimatedCost, currency)}
                startDate={dualPlanData.startDate || startDate}
                endDate={dualPlanData.endDate || endDate}
                includeIntercityInBudget={dualPlanData.includeIntercityInBudget ?? includeIntercityInBudget}
                onSelectMode={async (newMode, updatedEstimate) => {
                  setTransportPreference(newMode);
                  parserOwnedRef.current.transportPreference = false;
                  setIsSavedByPlan({ strict: false, enhanced: false });

                  const completeScope = Boolean(dualPlanData?.includeIntercityInBudget ?? includeIntercityInBudget);
                  if (!completeScope) {
                    setDualPlanData((prev) => {
                      if (!prev) return prev;
                      return {
                        ...prev,
                        transportPreference: newMode,
                        transportEstimate: updatedEstimate || prev.transportEstimate,
                        strictPlan: prev.strictPlan ? { ...prev.strictPlan, transportPreference: newMode } : prev.strictPlan,
                        enhancedPlan: prev.enhancedPlan ? { ...prev.enhancedPlan, transportPreference: newMode } : prev.enhancedPlan
                      };
                    });
                    return;
                  }

                  // Authoritative backend recalculation when complete journey budgeting is enabled (race-safe)
                  if (transportSwitchAbortRef.current) {
                    transportSwitchAbortRef.current.abort();
                  }
                  const controller = new AbortController();
                  transportSwitchAbortRef.current = controller;
                  const seq = ++transportSwitchSeqRef.current;
                  setIsSwitchingTransport(true);

                  const basePayload = {
                    duration: dualPlanData.duration || duration || 3,
                    travelerCount: dualPlanData.travelerCount || travelerCount || 1,
                    currency: getCurrencyCode(currentPlan.estimatedCost, currency),
                    maxBudget: dualPlanData.maxBudget ?? null,
                    source: dualPlanData.source ?? (source.trim() || null),
                    destination: currentPlan.destination || dualPlanData.destination || destination.trim(),
                    country: dualPlanData.country || currentPlan.country || 'India',
                    travelers: dualPlanData.travelers || travelers,
                    dateMode: dualPlanData.dateMode || dateMode,
                    startDate: dualPlanData.startDate || (dateMode === 'exact' ? startDate : null),
                    endDate: dualPlanData.endDate || (dateMode === 'exact' ? endDate : null),
                    transportPreference: newMode,
                    journeyType: dualPlanData.journeyType || journeyType,
                    includeIntercityInBudget: true,
                    selfArrangedJourneyCost: dualPlanData.selfArrangedJourneyCost ?? null,
                    confirmPrepaidZeroJourney: dualPlanData.confirmPrepaidZeroJourney ?? false
                  };

                  try {
                    const strictResPromise = dualPlanData.strictPlan
                      ? recalculateBudgetAPI(
                          {
                            ...basePayload,
                            itinerary: dualPlanData.strictPlan.itinerary,
                            budget: dualPlanData.strictPlan.budget || budget,
                            planType: 'strict',
                            existingEffectiveChoices: dualPlanData.strictPlan.estimatedCost?.effectiveChoices || null,
                            existingComponents: dualPlanData.strictPlan.estimatedCost?.components || null
                          },
                          token,
                          { signal: controller.signal }
                        )
                      : Promise.resolve(null);
                    const enhancedResPromise = dualPlanData.enhancedPlan
                      ? recalculateBudgetAPI(
                          {
                            ...basePayload,
                            itinerary: dualPlanData.enhancedPlan.itinerary,
                            budget: dualPlanData.enhancedPlan.budget || budget,
                            planType: 'enhanced',
                            existingEffectiveChoices: dualPlanData.enhancedPlan.estimatedCost?.effectiveChoices || null,
                            existingComponents: dualPlanData.enhancedPlan.estimatedCost?.components || null
                          },
                          token,
                          { signal: controller.signal }
                        )
                      : Promise.resolve(null);

                    const [strictRes, enhancedRes] = await Promise.all([strictResPromise, enhancedResPromise]);
                    if (seq !== transportSwitchSeqRef.current) return;

                    setDualPlanData((prev) => {
                      if (!prev) return prev;
                      const nextStrict = prev.strictPlan
                        ? {
                            ...prev.strictPlan,
                            transportPreference: newMode,
                            estimatedCost: strictRes?.data?.estimatedCost || prev.strictPlan.estimatedCost,
                            accommodationRecommendations:
                              strictRes?.data?.accommodationRecommendations || prev.strictPlan.accommodationRecommendations
                          }
                        : prev.strictPlan;
                      const nextEnhanced = prev.enhancedPlan
                        ? {
                            ...prev.enhancedPlan,
                            transportPreference: newMode,
                            estimatedCost: enhancedRes?.data?.estimatedCost || prev.enhancedPlan.estimatedCost,
                            accommodationRecommendations:
                              enhancedRes?.data?.accommodationRecommendations || prev.enhancedPlan.accommodationRecommendations
                          }
                        : prev.enhancedPlan;
                      return {
                        ...prev,
                        transportPreference: newMode,
                        transportEstimate: strictRes?.data?.transportEstimate || updatedEstimate || prev.transportEstimate,
                        strictPlan: nextStrict,
                        enhancedPlan: nextEnhanced,
                        estimatedCost: nextStrict?.estimatedCost || prev.estimatedCost,
                        upgradeDetails: computeUpgradeDetails(
                          nextStrict?.estimatedCost,
                          nextEnhanced?.estimatedCost,
                          prev.maxBudget,
                          prev.travelerCount || travelerCount || 1,
                          prev.upgradeDetails?.perks
                        )
                      };
                    });
                  } catch (err) {
                    if (err?.name !== 'AbortError') {
                      setError(err.message || 'Failed to recalculate complete journey budget for the selected mode.');
                    }
                  } finally {
                    if (seq === transportSwitchSeqRef.current) {
                      setIsSwitchingTransport(false);
                    }
                  }
                }}
                token={token}
              />

              <AccommodationRecommendations
                recommendations={currentPlan.accommodationRecommendations || null}
                destination={currentPlan.destination || dualPlanData.destination}
                country={dualPlanData.country || currentPlan.country || 'India'}
                planType={activePlanType}
                preferredTier={currentPlan.budget || budget}
                estimatedCost={currentPlan.estimatedCost}
                travelerCount={dualPlanData.travelerCount || travelerCount}
                duration={currentPlan.duration || dualPlanData.duration || duration}
                currency={getCurrencyCode(currentPlan.estimatedCost, currency)}
                dateMode={dualPlanData.dateMode || dateMode}
                startDate={dualPlanData.startDate || (dateMode === 'exact' ? startDate : null)}
                endDate={dualPlanData.endDate || (dateMode === 'exact' ? endDate : null)}
                token={token}
              />

              <SafetyLocalPulse
                destination={currentPlan.destination || dualPlanData.destination}
                country={dualPlanData.country || currentPlan.country || 'India'}
                weather={dualPlanData.weatherSnapshot || null}
                itinerary={currentPlan.itinerary || []}
              />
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
                                      {formatActivityCostLabel(act)}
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
                                  <MapPin size={14} color="#244D3E" />
                                  <span>{act.location}</span>
                                </div>
                              )}

                              <p className="activity-desc">{act.description}</p>

                              {act.tips && (
                                <div className="activity-tip">
                                  <Sparkles size={14} style={{ flexShrink: 0, marginTop: '2px', color: '#244D3E' }} />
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
              setDualPlanData((prev) => (prev ? { ...prev, packingChecklist: updated } : prev));
              setIsSavedByPlan({ strict: false, enhanced: false });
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
            currency={getCurrencyCode(currentPlan?.estimatedCost, currency)}
            onSave={handleSaveActivityModal}
            onClose={() => setEditingActivityMeta(null)}
          />
        )}
      </main>

      {dualPlanData && currentPlan && (
        <PrintableItinerary
          plan={currentPlan}
          planType={activePlanType}
          country={dualPlanData.country}
          maxBudget={dualPlanData.maxBudget ?? null}
          weather={dualPlanData.weatherSnapshot}
          packingChecklist={dualPlanData.packingChecklist || []}
        />
      )}
    </div>
  );
};

export default TripPlanner;

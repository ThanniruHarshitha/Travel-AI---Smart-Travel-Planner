const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api').trim().replace(/\/+$/, '');
const API_BASE = rawBaseUrl.endsWith('/api') ? rawBaseUrl : `${rawBaseUrl}/api`;
const AUTH_URL = `${API_BASE}/auth`;
const TRIPS_URL = `${API_BASE}/trips`;

// ================= AUTH APIs =================

export const registerUserAPI = async (userData) => {
  const response = await fetch(`${AUTH_URL}/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(userData),
  });
  
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Registration failed');
  }
  return data;
};

export const loginUserAPI = async (credentials) => {
  const response = await fetch(`${AUTH_URL}/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(credentials),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Login failed');
  }
  return data;
};

export const fetchUserProfileAPI = async (token) => {
  const response = await fetch(`${AUTH_URL}/me`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch user profile');
  }
  return data;
};

// ================= TRIP APIs =================

/**
 * Generate AI trip itinerary
 */
export const generateTripAPI = async (tripData, token) => {
  const response = await fetch(`${TRIPS_URL}/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(tripData)
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to generate itinerary');
  }
  return data;
};

/**
 * Refine trip itinerary using conversational instructions
 */
export const refineTripAPI = async (refineData, token) => {
  const response = await fetch(`${TRIPS_URL}/refine`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(refineData)
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to refine itinerary');
  }
  return data;
};

/**
 * Recalculate budget deterministically after manual activity edits
 */
export const recalculateBudgetAPI = async (budgetData, token, { signal } = {}) => {
  const response = await fetch(`${TRIPS_URL}/recalculate-budget`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(budgetData),
    signal
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to recalculate budget');
  }
  return data;
};

/**
 * Save trip to user's collection
 */
export const saveTripAPI = async (tripData, token) => {
  const response = await fetch(`${TRIPS_URL}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(tripData)
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to save trip');
  }
  return data;
};

/**
 * Update an existing saved trip
 */
export const updateTripAPI = async (tripId, tripData, token) => {
  const response = await fetch(`${TRIPS_URL}/${tripId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(tripData)
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to update trip');
  }
  return data;
};

/**
 * Fetch all saved trips for authenticated user
 */
export const fetchUserTripsAPI = async (token) => {
  const response = await fetch(`${TRIPS_URL}`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch saved trips');
  }
  return data;
};

/**
 * Fetch single trip by ID
 */
export const fetchTripByIdAPI = async (tripId, token) => {
  const response = await fetch(`${TRIPS_URL}/${tripId}`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch trip details');
  }
  return data;
};

/**
 * Delete a saved trip
 */
export const deleteTripAPI = async (tripId, token) => {
  const response = await fetch(`${TRIPS_URL}/${tripId}`, {
    method: 'DELETE',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to delete trip');
  }
  return data;
};

// ================= WEATHER API =================

/**
 * Fetch weather and climatology for a destination
 */
export const fetchWeatherAPI = async (destination) => {
  const response = await fetch(`${API_BASE}/weather?destination=${encodeURIComponent(destination)}`);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch weather');
  }
  return data.data;
};

// ================= TRANSPORTATION DISCOVERY & ESTIMATION APIs =================

/**
 * Compute deterministic intercity transportation estimate
 */
export const estimateTransportAPI = async (payload, token) => {
  const response = await fetch(`${API_BASE}/search/transport-estimate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to estimate intercity transportation');
  }
  return data.data;
};

/**
 * Optional live flight discovery via SerpApi (with external Google Flights fallback)
 */
export const searchFlightsAPI = async (payload, token) => {
  const response = await fetch(`${API_BASE}/search/flights`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json();
  if (!response.ok) {
    const err = new Error(data.message || 'Failed to search flights');
    err.externalSearchUrl = data.externalSearchUrl || null;
    throw err;
  }
  return data;
};

/**
 * Optional live hotel discovery via SerpApi (with external Google Hotels fallback)
 */
export const searchHotelsAPI = async (payload, token) => {
  const response = await fetch(`${API_BASE}/search/hotels`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json();
  if (!response.ok) {
    const err = new Error(data.message || 'Failed to search hotels');
    err.externalSearchUrl = data.externalSearchUrl || null;
    throw err;
  }
  return data;
};

// ================= GROUP TRIP APIs =================

const GROUP_TRIPS_URL = `${API_BASE}/group-trips`;

export const listGroupTripsAPI = async (token) => {
  const res = await fetch(GROUP_TRIPS_URL, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to load group trips');
  return data;
};

export const createGroupTripAPI = async (payload, token) => {
  const res = await fetch(GROUP_TRIPS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to create group trip');
  return data;
};

export const joinGroupTripAPI = async (inviteCode, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ inviteCode })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to join group trip');
  return data;
};

export const getGroupTripAPI = async (id, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/${id}`, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to fetch group trip');
  return data;
};

export const updateGroupSettingsAPI = async (id, payload, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/${id}/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to update group settings');
  return data;
};

export const updateGroupPreferencesAPI = async (id, payload, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/${id}/preferences`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to update preferences');
  return data;
};

export const leaveGroupTripAPI = async (id, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/${id}/leave`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to leave group');
  return data;
};

export const generateGroupProposalsAPI = async (id, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/${id}/generate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to generate proposals');
  return data;
};

export const voteGroupProposalAPI = async (id, payload, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/${id}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to vote');
  return data;
};

export const mediateGroupAPI = async (id, payload, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/${id}/mediate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to mediate preferences');
  return data;
};

export const finalizeGroupTripAPI = async (id, payload, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/${id}/finalize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to finalize group trip');
  return data;
};

export const acknowledgeSafetyAlertAPI = async (groupId, alertId, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/${groupId}/safety-alerts/${alertId}/acknowledge`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to acknowledge alert');
  return data;
};

export const deleteGroupTripAPI = async (id, token) => {
  const res = await fetch(`${GROUP_TRIPS_URL}/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to delete group trip');
  return data;
};

// ================= ADAPTIVE REPLANNING APIs =================

const ADAPTIVE_URL = `${API_BASE}/adaptive`;

export const getAdaptiveStatusAPI = async (tripId, token) => {
  const res = await fetch(`${ADAPTIVE_URL}/${tripId}/status`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to load adaptive status');
  return data;
};

export const toggleCompletedDayAPI = async (tripId, day, completed, token) => {
  const res = await fetch(`${ADAPTIVE_URL}/${tripId}/complete-day`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ day, completed })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to update completed day');
  return data;
};

export const runAdaptiveCheckAPI = async (tripId, payload, token) => {
  const res = await fetch(`${ADAPTIVE_URL}/${tripId}/check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload || {})
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to check trip disruptions');
  return data;
};

export const approveAdaptiveProposalAPI = async (tripId, proposalId, token) => {
  const res = await fetch(`${ADAPTIVE_URL}/${tripId}/proposals/${proposalId}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to approve proposal');
  return data;
};

export const rejectAdaptiveProposalAPI = async (tripId, proposalId, token) => {
  const res = await fetch(`${ADAPTIVE_URL}/${tripId}/proposals/${proposalId}/reject`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to reject proposal');
  return data;
};

// ================= DESTINATION EXPLORER API =================

export const recommendDestinationsAPI = async (payload, token) => {
  const res = await fetch(`${API_BASE}/search/destinations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload || {})
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to load destination recommendations');
  return data.data;
};

// ================= PROFILE & TRANSLATION APIs =================

export const updateUserProfileAPI = async (payload, token) => {
  const res = await fetch(`${AUTH_URL}/profile`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to update profile');
  return data;
};

export const translateTripAPI = async (payload, token) => {
  const res = await fetch(`${TRIPS_URL}/translate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to translate itinerary');
  return data.data;
};

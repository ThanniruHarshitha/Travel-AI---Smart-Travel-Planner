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

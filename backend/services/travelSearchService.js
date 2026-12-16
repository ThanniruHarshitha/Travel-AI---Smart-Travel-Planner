const SERPAPI_URL = 'https://serpapi.com/search.json';

const searchSerpApi = async (parameters, { fetchImpl = fetch, timeoutMs = 15000 } = {}) => {
  const apiKey = process.env.SERPAPI_API_KEY ? process.env.SERPAPI_API_KEY.trim() : '';
  if (!apiKey) {
    const error = new Error('SerpApi is not configured');
    error.code = 'SERPAPI_NOT_CONFIGURED';
    throw error;
  }

  const query = new URLSearchParams({
    ...parameters,
    api_key: apiKey,
    output: 'json'
  });

  let response;
  try {
    response = await fetchImpl(`${SERPAPI_URL}?${query.toString()}`, {
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      const error = new Error('The flight search provider timed out');
      error.code = 'SERPAPI_TIMEOUT';
      throw error;
    }
    const error = new Error(err?.message || 'Network error contacting search provider');
    error.code = 'SERPAPI_NETWORK_ERROR';
    throw error;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    const error = new Error('The search provider returned an unreadable response');
    error.code = 'SERPAPI_INVALID_RESPONSE';
    throw error;
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    const error = new Error('The search provider returned a malformed payload');
    error.code = 'SERPAPI_INVALID_RESPONSE';
    throw error;
  }

  if (!response.ok || data.error) {
    const error = new Error(data.error || `The search provider failed with HTTP ${response.status}`);
    error.code = 'SERPAPI_REQUEST_FAILED';
    throw error;
  }

  return data;
};

module.exports = { searchSerpApi };

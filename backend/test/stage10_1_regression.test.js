const test = require('node:test');
const assert = require('node:assert/strict');
const { allocateSelectiveEnhancedBudget, allocateAdaptiveBudget } = require('../services/budgetService');
const { generateTripPlan } = require('../services/aiService');
const { normalizeDestination, getActivityCoordinates } = require('../utils/geoUtils');
const { resolveLocationAsync } = require('../services/locationResolutionService');
const { getDestinationWeather } = require('../services/weatherService');

test('DEF-1001: allocateSelectiveEnhancedBudget returns components.stay, food, transport', () => {
  const primaryAlloc = allocateAdaptiveBudget({
    preferredTier: 'moderate',
    maxBudget: 20000,
    travelerCount: 3,
    duration: 4,
    currency: 'INR'
  });
  const enh = allocateSelectiveEnhancedBudget({
    primaryAllocation: primaryAlloc,
    primaryTotal: 18690,
    travelerCount: 3,
    duration: 4,
    currency: 'INR'
  });
  assert.ok(enh.components && typeof enh.components === 'object');
  assert.ok(Number.isFinite(enh.components.stay) && enh.components.stay > 0);
  assert.ok(Number.isFinite(enh.components.food) && enh.components.food > 0);
  assert.ok(Number.isFinite(enh.components.transport) && enh.components.transport > 0);
});

test('DEF-1001/1002/1003: Arunachalam 4d 3-pax ₹20,000 procedural fallback preserves strict compliance and Tiruvannamalai coords', async () => {
  const prevKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = '';
  try {
    const res = await generateTripPlan({
      source: 'Ongole, Andhra Pradesh, India',
      destination: 'Arunachalam',
      duration: 4,
      budget: 'moderate',
      maxBudget: 20000,
      travelers: 'group',
      travelerCount: 3,
      interests: ['Culture & History', 'Food & Gastronomy', 'Nature & Landscapes', 'Art & Museums'],
      currency: 'INR',
      dateMode: 'exact',
      startDate: '2026-12-21',
      endDate: '2026-12-24',
      transportPreference: 'train',
      journeyType: 'round_trip',
      includeIntercityInBudget: false
    });
    assert.equal(res.infeasible, undefined);
    assert.equal(res.destination, 'Tiruvannamalai');
    assert.equal(res.coordinates.lat, 12.2253);
    assert.equal(res.coordinates.lng, 79.0747);
    assert.ok(res.strictPlan.estimatedCost.max <= 20000);
    assert.equal(res.strictPlan.generationSource, 'procedural-fallback');
    assert.equal(res.enhancedPlan.generationSource, 'procedural-fallback');
    const day1Titles = res.strictPlan.itinerary[0].activities.map((a) => a.title).join(' | ');
    assert.match(day1Titles, /Arunachaleswarar Temple|Sri Ramana Ashram|Arunachala Hill/);
  } finally {
    process.env.GROQ_API_KEY = prevKey;
  }
});

test('DEF-1006: Unknown destination procedural fallback uses clearly labelled generic placeholders without invented landmarks', async () => {
  const prevKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = '';
  try {
    const res = await generateTripPlan({
      destination: 'XyzSampleTown999',
      duration: 2,
      budget: 'moderate',
      travelers: 'solo',
      travelerCount: 1,
      currency: 'INR'
    });
    const titles = res.strictPlan.itinerary[0].activities.map((a) => a.title).join(' | ');
    assert.match(titles, /Suggested Placeholder/);
    assert.doesNotMatch(titles, /Central Landmark|Waterfront|Promenade/i);
  } finally {
    process.env.GROQ_API_KEY = prevKey;
  }
});

test('DEF-1003: Canonical aliases and no India-center fallback for unknown/ambiguous destinations', async () => {
  for (const alias of ['Arunachalam', 'Thiruvannamalai', 'Arunachaleswarar Temple']) {
    const g = normalizeDestination(alias);
    assert.equal(g.normalized, 'Tiruvannamalai');
    assert.equal(g.lat, 12.2253);
    assert.equal(g.resolved, true);
  }
  assert.equal(normalizeDestination('Kashi').normalized, 'Varanasi');
  assert.equal(normalizeDestination('Banaras').normalized, 'Varanasi');
  assert.equal(normalizeDestination('Ooty').normalized, 'Udhagamandalam');
  assert.equal(normalizeDestination('Pondicherry').normalized, 'Puducherry');

  const unk = normalizeDestination('NonexistentFantasyTown999');
  assert.equal(unk.resolved, false);
  assert.equal(unk.lat, null);
  assert.equal(unk.lng, null);
  assert.equal(getActivityCoordinates(unk, 1, 'Morning'), null);

  const ambig = await resolveLocationAsync('Springfield', {
    apiKeyOverride: 'test-key',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ([
        { name: 'Springfield', state: 'Illinois', country: 'US', lat: 39.78, lon: -89.65 },
        { name: 'Springfield', state: 'Missouri', country: 'US', lat: 37.21, lon: -93.29 }
      ])
    })
  });
  assert.equal(ambig.status, 'ambiguous');

  const fail = await resolveLocationAsync('UnknownPlace999', {
    apiKeyOverride: 'test-key',
    fetchImpl: async () => ({ ok: false, status: 500 })
  });
  assert.equal(fail.status, 'provider_error');
});

test('DEF-1004: Weather partial forecast coverage (Dec 18 ref clock, Dec 21-24 trip) and independent current weather', async () => {
  const prevKey = process.env.WEATHER_API_KEY;
  process.env.WEATHER_API_KEY = 'mock-key';
  try {
    const dec21Noon = Math.floor(Date.UTC(2026, 11, 21, 6, 30) / 1000);
    const dec22Noon = Math.floor(Date.UTC(2026, 11, 22, 6, 30) / 1000);
    const mockFetch = async (url) => {
      assert.ok(url.includes('Tiruvannamalai'), `Expected canonical Tiruvannamalai in URL, got ${url}`);
      if (url.includes('/weather?')) {
        return {
          ok: true,
          json: async () => ({
            timezone: 19800,
            dt: Math.floor(Date.UTC(2026, 11, 18, 10, 0) / 1000),
            main: { temp: 27, feels_like: 28, humidity: 65 },
            wind: { speed: 3 },
            weather: [{ main: 'Clouds', description: 'scattered clouds', icon: '03d' }]
          })
        };
      }
      return {
        ok: true,
        json: async () => ({
          city: { timezone: 19800 },
          list: [
            { dt: dec21Noon, main: { temp: 28, temp_min: 22, temp_max: 29, humidity: 60 }, wind: { speed: 2.5 }, pop: 0.1, weather: [{ main: 'Clear', description: 'clear sky', icon: '01d' }] },
            { dt: dec22Noon, main: { temp: 27, temp_min: 21, temp_max: 28, humidity: 64 }, wind: { speed: 3.0 }, pop: 0.2, weather: [{ main: 'Clouds', description: 'few clouds', icon: '02d' }] }
          ]
        })
      };
    };

    const wx = await getDestinationWeather('Arunachalam', {
      dateMode: 'exact',
      startDate: '2026-12-21',
      endDate: '2026-12-24',
      duration: 4,
      fetchImpl: mockFetch
    });
    assert.equal(wx.destination, 'Tiruvannamalai');
    assert.ok(wx.currentWeather && wx.currentWeather.temp === 27);
    assert.equal(wx.weatherType, 'forecast');
    assert.equal(wx.tripWeather[0].dataClassification, 'forecast');
    assert.equal(wx.tripWeather[1].dataClassification, 'forecast');
    assert.equal(wx.tripWeather[2].dataClassification, 'unavailable');
    assert.equal(wx.tripWeather[3].dataClassification, 'unavailable');
    assert.match(wx.coverageNote, /covers 2 of 4 trip days/i);
  } finally {
    process.env.WEATHER_API_KEY = prevKey;
  }
});

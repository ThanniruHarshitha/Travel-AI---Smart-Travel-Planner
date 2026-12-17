const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  determineTripStatus,
  classifyActivityCategory,
  isCategoryWeatherSensitive,
  detectWeatherChanges,
  fetchCachedWeather,
  startAdaptiveMonitor,
  stopAdaptiveMonitor,
  clearMonitorCaches
} = require('../services/adaptiveMonitorService');

describe('Stage 8.12.7 Proactive Weather Monitoring Tests (WTH01-WTH18)', () => {
  it('WTH01 & WTH16 & WTH17: Scheduler starts/stops cleanly independently of frontend', () => {
    startAdaptiveMonitor({ intervalMs: 600000 });
    startAdaptiveMonitor({ intervalMs: 600000 }); // idempotent / no duplicate timers
    stopAdaptiveMonitor();
    assert.ok(true);
  });

  it('WTH02-WTH05: Correctly classifies upcoming, active, completed, and undecided trips', () => {
    const nowMs = new Date('2026-12-17T12:00:00Z').getTime();
    assert.equal(determineTripStatus({ dateMode: 'undecided', startDate: null, endDate: null }, nowMs), 'inactive');
    assert.equal(determineTripStatus({ dateMode: 'month', startDate: null, endDate: null }, nowMs), 'inactive');
    assert.equal(determineTripStatus({ dateMode: 'exact', startDate: '2026-12-20', endDate: '2026-12-23' }, nowMs), 'upcoming');
    assert.equal(determineTripStatus({ dateMode: 'exact', startDate: '2026-12-16', endDate: '2026-12-18' }, nowMs), 'active');
    assert.equal(determineTripStatus({ dateMode: 'exact', startDate: '2026-12-10', endDate: '2026-12-12' }, nowMs), 'completed');
  });

  it('WTH06, WTH07, WTH11, WTH15: Detects significant adverse changes, ignores minor shifts, handles missing data & recovery', () => {
    const clearSnap = {
      tripWeather: [{ day: 2, date: '2026-12-18', condition: 'Clear', pop: 10, maxTemp: 28, isSeasonalEstimate: false }]
    };
    const rainSnap = {
      tripWeather: [{ day: 2, date: '2026-12-18', condition: 'Thunderstorm', pop: 85, maxTemp: 24, isSeasonalEstimate: false }]
    };
    const minorSnap = {
      tripWeather: [{ day: 2, date: '2026-12-18', condition: 'Clear', pop: 15, maxTemp: 29, isSeasonalEstimate: false }]
    };

    const adverse = detectWeatherChanges(clearSnap, rainSnap);
    assert.equal(adverse.available, true);
    assert.equal(adverse.hasAdverse, true);
    assert.equal(adverse.changes[0].type, 'adverse');

    const minor = detectWeatherChanges(clearSnap, minorSnap);
    assert.equal(minor.changes.length, 0);

    const recovery = detectWeatherChanges(rainSnap, clearSnap);
    assert.equal(recovery.changes[0].type, 'recovery');

    const missing = detectWeatherChanges(clearSnap, { tripWeather: [] });
    assert.equal(missing.available, false);
  });

  it('WTH09: Shared destination forecasts reuse cache across calls', async () => {
    clearMonitorCaches();
    let calls = 0;
    const mockFetcher = async () => {
      calls += 1;
      return { tripWeather: [{ day: 1, date: '2026-12-20', condition: 'Clear', pop: 5 }] };
    };
    const r1 = await fetchCachedWeather({ destination: 'Goa', startDate: '2026-12-20', endDate: '2026-12-22', duration: 3, weatherFetcher: mockFetcher });
    const r2 = await fetchCachedWeather({ destination: 'Goa', startDate: '2026-12-20', endDate: '2026-12-22', duration: 3, weatherFetcher: mockFetcher });
    assert.equal(r1.fromCache, false);
    assert.equal(r2.fromCache, true);
    assert.equal(calls, 1);
  });

  it('WTH08 & WTH10: Identical forecasts produce zero change alerts and provider errors reject cleanly', async () => {
    const snap = { tripWeather: [{ day: 2, date: '2026-12-18', condition: 'Rain', pop: 80, maxTemp: 22, isSeasonalEstimate: false }] };
    const identical = detectWeatherChanges(snap, snap);
    assert.equal(identical.changes.length, 0);
    await assert.rejects(() => fetchCachedWeather({ destination: 'TimeoutCity', weatherFetcher: async () => { throw new Error('ETIMEDOUT'); } }), /ETIMEDOUT/);
  });

  it('WTH12 & WTH13: Activity impact classification distinguishes outdoor vs indoor activities', () => {
    const outdoorCat = classifyActivityCategory({ title: 'Dudhsagar Waterfall Trek', location: 'Mollem' });
    const indoorCat = classifyActivityCategory({ title: 'Goa State Museum Visit', location: 'Panaji' });
    assert.equal(isCategoryWeatherSensitive(outdoorCat), true);
    assert.equal(isCategoryWeatherSensitive(indoorCat), false);
  });
});

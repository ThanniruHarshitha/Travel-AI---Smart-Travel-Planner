/**
 * Proactive Periodic Weather Monitor (Stage 8.12.7)
 * Extends the existing single-instance scheduler with:
 * - Trip & finalized GroupTrip eligibility (excluding undecided/completed trips)
 * - Configurable intervals: 6h upcoming, 30m active, 15m active+adverse
 * - Destination-window forecast cache to avoid duplicate provider calls
 * - Threshold-based weather change & recovery detection
 * - Activity-aware impact classification & persistent Notification creation
 * - Graceful shutdown & overlap guard
 */
const Trip = require('../models/Trip');
const GroupTrip = require('../models/GroupTrip');
const { getDestinationWeather } = require('./weatherService');
const { generateAdaptiveProposal } = require('./adaptiveReplanService');
const { createGroupAdaptiveProposal } = require('./groupAdaptiveService');
const { createNotification } = require('./notificationService');
const { normalizeDestination } = require('../utils/geoUtils');

const UPCOMING_INTERVAL_MS = Math.max(parseInt(process.env.MONITOR_UPCOMING_INTERVAL_MS, 10) || 6 * 60 * 60 * 1000, 1000);
const ACTIVE_INTERVAL_MS = Math.max(parseInt(process.env.MONITOR_ACTIVE_INTERVAL_MS, 10) || 30 * 60 * 1000, 1000);
const ADVERSE_INTERVAL_MS = Math.max(parseInt(process.env.MONITOR_ADVERSE_INTERVAL_MS, 10) || 15 * 60 * 1000, 1000);
const WEATHER_CACHE_TTL_MS = Math.max(parseInt(process.env.MONITOR_CACHE_TTL_MS, 10) || 10 * 60 * 1000, 1000);
const ALERT_COOLDOWN_MS = Math.max(parseInt(process.env.MONITOR_ALERT_COOLDOWN_MS, 10) || 2 * 60 * 60 * 1000, 1000);

const FORECAST_CACHE = new Map();
const LAST_CHECKED_AT = new Map();
let isRunning = false;
let timerHandle = null;

function getDestinationTodayStr(timezoneOffsetSeconds = 19800, nowMs = Date.now()) {
  const offset = Number.isFinite(Number(timezoneOffsetSeconds)) ? Number(timezoneOffsetSeconds) : 19800;
  const local = new Date(nowMs + offset * 1000);
  return local.toISOString().slice(0, 10);
}

function determineTripStatus(trip, nowMs = Date.now()) {
  if (!trip || trip.dateMode !== 'exact' || !trip.startDate || !trip.endDate) {
    return 'inactive';
  }
  const offset = trip.weatherSnapshot?.currentWeather?.timezoneOffset ?? 19800;
  const today = getDestinationTodayStr(offset, nowMs);
  if (today < trip.startDate) return 'upcoming';
  if (today > trip.endDate) return 'completed';
  return 'active';
}

function classifyActivityCategory(act = {}) {
  const text = `${act.title || ''} ${act.description || ''} ${act.location || ''}`.toLowerCase();
  if (/\b(trek|hike|trail|summit|pass)\b/.test(text)) return 'trekking';
  if (/\b(beach|swim|kayak|boat|rafting|snorkel|waterfall|lake)\b/.test(text)) return 'water_activity';
  if (/\b(drive|highway|bus|transfer|road|commute)\b/.test(text)) return 'road_travel';
  if (/\b(museum|gallery|temple|palace|cafe|mall|indoor|market|theater)\b/.test(text)) return 'indoor_sightseeing';
  if (/\b(restaurant|dinner|lunch|breakfast|food|bistro)\b/.test(text)) return 'dining';
  if (/\b(shop|bazaar|souvenir)\b/.test(text)) return 'shopping';
  if (/\b(park|fort|garden|viewpoint|monument|ghat|outdoor|paragliding)\b/.test(text)) return 'outdoor_sightseeing';
  if (/\b(rest|spa|relax|leisure)\b/.test(text)) return 'leisure';
  return 'other';
}

function isCategoryWeatherSensitive(category) {
  return ['outdoor_sightseeing', 'trekking', 'water_activity', 'road_travel'].includes(category);
}

function detectWeatherChanges(prevSnapshot, nextSnapshot) {
  const prevDays = Array.isArray(prevSnapshot?.tripWeather) ? prevSnapshot.tripWeather : [];
  const nextDays = Array.isArray(nextSnapshot?.tripWeather) ? nextSnapshot.tripWeather : [];
  if (nextDays.length === 0) {
    return { available: false, changes: [], hasAdverse: false };
  }

  const prevByDate = new Map(prevDays.map((d) => [d.date, d]));
  const changes = [];
  let hasAdverse = false;

  for (const curr of nextDays) {
    if (!curr || curr.isSeasonalEstimate || !curr.condition) continue;
    const prev = prevByDate.get(curr.date);
    const cond = String(curr.condition).toLowerCase();
    const pop = Number(curr.pop || 0);
    const maxT = Number(curr.maxTemp);

    const isAdverseCurr = /thunderstorm|storm|heavy rain|snow|squall/.test(cond) || pop >= 70 || (Number.isFinite(maxT) && maxT >= 38);
    if (isAdverseCurr) hasAdverse = true;

    const prevCond = String(prev?.condition || '').toLowerCase();
    const prevPop = Number(prev?.pop || 0);
    const wasAdversePrev = Boolean(prev) && (/thunderstorm|storm|heavy rain|snow|squall/.test(prevCond) || prevPop >= 70);

    if (isAdverseCurr && (!prev || !wasAdversePrev || cond !== prevCond || pop - prevPop >= 20)) {
      changes.push({
        type: 'adverse',
        date: curr.date,
        day: curr.day,
        condition: curr.condition,
        pop,
        maxTemp: curr.maxTemp,
        fingerprint: `adverse:${curr.date}:${cond}:${pop >= 70 ? 'highpop' : 'cond'}`
      });
    } else if (wasAdversePrev && !isAdverseCurr) {
      changes.push({
        type: 'recovery',
        date: curr.date,
        day: curr.day,
        condition: curr.condition,
        pop,
        fingerprint: `recovery:${curr.date}:${cond}`
      });
    } else if (prev && Number.isFinite(maxT) && Number.isFinite(Number(prev.maxTemp)) && Math.abs(maxT - Number(prev.maxTemp)) >= 8) {
      changes.push({
        type: 'temp_shift',
        date: curr.date,
        day: curr.day,
        condition: curr.condition,
        maxTemp: maxT,
        fingerprint: `tempshift:${curr.date}:${maxT}`
      });
    }
  }

  return { available: true, changes, hasAdverse };
}

async function fetchCachedWeather({ destination, startDate, endDate, duration, weatherFetcher = getDestinationWeather }) {
  const norm = normalizeDestination(destination || '').normalized.toLowerCase();
  const key = `${norm}|${startDate || ''}|${endDate || ''}|${duration || 3}`;
  const cached = FORECAST_CACHE.get(key);
  if (cached && Date.now() - cached.ts < WEATHER_CACHE_TTL_MS) {
    return { data: cached.data, fromCache: true };
  }
  const data = await weatherFetcher(destination, { dateMode: 'exact', startDate, endDate, duration });
  if (data) {
    FORECAST_CACHE.set(key, { ts: Date.now(), data });
  }
  return { data, fromCache: false };
}

function getRequiredIntervalMs(status, hasAdverse) {
  if (status === 'active') return hasAdverse ? ADVERSE_INTERVAL_MS : ACTIVE_INTERVAL_MS;
  return UPCOMING_INTERVAL_MS;
}

function shouldMonitorNow(docId, status, hasAdverse, nowMs = Date.now(), force = false) {
  if (force) return true;
  if (status === 'completed' || status === 'inactive') return false;
  const last = LAST_CHECKED_AT.get(String(docId)) || 0;
  return nowMs - last >= getRequiredIntervalMs(status, hasAdverse);
}

async function runAdaptiveMonitorCycle({
  limit = 15,
  force = false,
  weatherFetcher = getDestinationWeather,
  nowMs = Date.now()
} = {}) {
  if (isRunning) {
    return { skipped: true, reason: 'previous_cycle_running' };
  }
  isRunning = true;
  const summary = {
    checkedTrips: 0,
    checkedGroups: 0,
    proposalsCreated: 0,
    notificationsCreated: 0,
    skippedCompleted: 0,
    skippedInterval: 0,
    cacheHits: 0,
    errors: 0
  };

  try {
    const trips = await Trip.find({ dateMode: 'exact', startDate: { $ne: null } })
      .sort({ lastUpdatedAt: -1 })
      .limit(limit);

    for (const trip of trips) {
      const status = determineTripStatus(trip, nowMs);
      const completedCount = Array.isArray(trip.completedDays) ? trip.completedDays.length : 0;
      if (status === 'completed' || status === 'inactive' || completedCount >= (trip.duration || 1)) {
        summary.skippedCompleted += 1;
        continue;
      }
      const hadAdverse = (trip.adaptiveAlerts || []).some((a) => a.severity === 'high');
      if (!shouldMonitorNow(trip._id, status, hadAdverse, nowMs, force)) {
        summary.skippedInterval += 1;
        continue;
      }
      LAST_CHECKED_AT.set(String(trip._id), nowMs);
      summary.checkedTrips += 1;

      try {
        const { data: freshWeather, fromCache } = await fetchCachedWeather({
          destination: trip.destination,
          startDate: trip.startDate,
          endDate: trip.endDate,
          duration: trip.duration,
          weatherFetcher
        });
        if (fromCache) summary.cacheHits += 1;

        const changeRes = detectWeatherChanges(trip.weatherSnapshot, freshWeather);
        if (freshWeather) trip.weatherSnapshot = freshWeather;
        if (!changeRes.available || changeRes.changes.length === 0) {
          await trip.save();
          continue;
        }

        const existingAlerts = Array.isArray(trip.adaptiveAlerts) ? trip.adaptiveAlerts : [];
        const newAlerts = [];
        for (const ch of changeRes.changes) {
          const dup = existingAlerts.find((a) => a.dedupeKey === ch.fingerprint && (nowMs - new Date(a.detectedAt || 0).getTime() < ALERT_COOLDOWN_MS));
          if (!dup) {
            newAlerts.push({
              dedupeKey: ch.fingerprint,
              type: ch.type,
              date: ch.date,
              day: ch.day,
              severity: ch.type === 'adverse' ? 'high' : 'info',
              summary: ch.type === 'recovery'
                ? `Weather improved on Day ${ch.day} (${ch.condition}).`
                : `${ch.condition} forecast on Day ${ch.day} (${ch.date}).`,
              detectedAt: new Date(nowMs).toISOString()
            });
          }
        }

        if (newAlerts.length > 0) {
          trip.adaptiveAlerts = [...newAlerts, ...existingAlerts].slice(0, 30);
          trip.markModified('adaptiveAlerts');

          const adverseNew = newAlerts.filter((a) => a.type === 'adverse');
          if (adverseNew.length > 0) {
            const propRes = await generateAdaptiveProposal({ trip, refreshWeather: false });
            if (propRes?.proposal) {
              trip.adaptiveProposals = [propRes.proposal, ...(trip.adaptiveProposals || [])].slice(0, 15);
              trip.markModified('adaptiveProposals');
              summary.proposalsCreated += 1;
            }
          }

          await createNotification({
            userId: trip.user,
            category: 'weather_change',
            severity: adverseNew.length > 0 ? 'warning' : 'info',
            title: `Weather Update for ${trip.destination}`,
            body: newAlerts[0].summary,
            tripId: trip._id,
            linkPath: '/my-trips',
            dedupeKey: `trip:${trip._id}:${newAlerts[0].dedupeKey}`
          });
          summary.notificationsCreated += 1;
        }
        await trip.save();
      } catch {
        summary.errors += 1;
      }
    }

    const groups = await GroupTrip.find({ status: 'finalized', dateMode: 'exact', startDate: { $ne: null } })
      .sort({ updatedAt: -1 })
      .limit(limit);

    for (const group of groups) {
      const status = determineTripStatus(group, nowMs);
      if (status === 'completed' || status === 'inactive') {
        summary.skippedCompleted += 1;
        continue;
      }
      if (!shouldMonitorNow(group._id, status, false, nowMs, force)) {
        summary.skippedInterval += 1;
        continue;
      }
      LAST_CHECKED_AT.set(String(group._id), nowMs);
      summary.checkedGroups += 1;

      try {
        const { data: freshWeather, fromCache } = await fetchCachedWeather({
          destination: group.destination,
          startDate: group.startDate,
          endDate: group.endDate,
          duration: group.duration,
          weatherFetcher
        });
        if (fromCache) summary.cacheHits += 1;

        const changeRes = detectWeatherChanges(group.weatherSnapshot, freshWeather);
        if (freshWeather) group.weatherSnapshot = freshWeather;
        if (!changeRes.available || changeRes.changes.length === 0) {
          await group.save();
          continue;
        }

        const adverseDays = changeRes.changes.filter((c) => c.type === 'adverse').map((c) => c.day).filter(Boolean);
        const existingKeys = new Set((group.adaptiveAlerts || []).map((a) => a.dedupeKey));
        const freshChanges = changeRes.changes.filter((c) => !existingKeys.has(c.fingerprint));

        if (freshChanges.length > 0 && adverseDays.length > 0) {
          const affectedSubgroups = (group.subgroupPlans || [])
            .filter((sp) => adverseDays.includes(Number(sp.day)))
            .flatMap((sp) => (sp.subgroups || []).map((sg) => sg.subgroupId));

          const proposal = createGroupAdaptiveProposal({
            groupTrip: group,
            affectedDays: adverseDays,
            disruptionSummary: freshChanges.map((c) => `${c.condition} on Day ${c.day}`).join('; '),
            disruptionSource: 'weather-monitor',
            affectedSubgroupIds: affectedSubgroups
          });

          if (proposal) {
            group.adaptiveProposals = [proposal, ...(group.adaptiveProposals || [])].slice(0, 15);
            group.markModified('adaptiveProposals');
            summary.proposalsCreated += 1;
          }

          group.adaptiveAlerts = [
            ...freshChanges.map((c) => ({ dedupeKey: c.fingerprint, ...c, detectedAt: new Date(nowMs).toISOString() })),
            ...(group.adaptiveAlerts || [])
          ].slice(0, 30);
          group.markModified('adaptiveAlerts');

          for (const member of group.members || []) {
            await createNotification({
              userId: member.user,
              category: 'weather_change',
              severity: 'warning',
              title: `Group Weather Alert: ${group.destination}`,
              body: freshChanges[0].type === 'adverse'
                ? `${freshChanges[0].condition} forecast on Day ${freshChanges[0].day}. Review adaptive proposal.`
                : `Weather update on Day ${freshChanges[0].day}.`,
              groupTripId: group._id,
              proposalId: proposal?.proposalId || null,
              linkPath: `/group-trips?id=${group._id}`,
              dedupeKey: `group:${group._id}:${freshChanges[0].fingerprint}:${member.user}`
            });
            summary.notificationsCreated += 1;
          }
        }
        await group.save();
      } catch {
        summary.errors += 1;
      }
    }
  } finally {
    isRunning = false;
  }

  return summary;
}

function startAdaptiveMonitor({ intervalMs = ADVERSE_INTERVAL_MS } = {}) {
  if (timerHandle) return;
  timerHandle = setInterval(() => {
    runAdaptiveMonitorCycle().catch((err) => {
      console.error('[AdaptiveMonitor] Cycle error:', err.message);
    });
  }, intervalMs);
  if (typeof timerHandle.unref === 'function') timerHandle.unref();
}

function stopAdaptiveMonitor() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
}

function clearMonitorCaches() {
  FORECAST_CACHE.clear();
  LAST_CHECKED_AT.clear();
}

module.exports = {
  UPCOMING_INTERVAL_MS,
  ACTIVE_INTERVAL_MS,
  ADVERSE_INTERVAL_MS,
  determineTripStatus,
  classifyActivityCategory,
  isCategoryWeatherSensitive,
  detectWeatherChanges,
  fetchCachedWeather,
  runAdaptiveMonitorCycle,
  startAdaptiveMonitor,
  stopAdaptiveMonitor,
  clearMonitorCaches
};

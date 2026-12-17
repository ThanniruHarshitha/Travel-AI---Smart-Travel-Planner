/**
 * Controlled In-Process Adaptive Weather Monitor
 *
 * Single-instance deployment note: runs in-process with an overlap guard
 * and alert deduplication; multi-instance deployments should coordinate via
 * an external job queue or distributed lock.
 */
const Trip = require('../models/Trip');
const { generateAdaptiveProposal } = require('./adaptiveReplanService');

let isRunning = false;
let timerHandle = null;

async function runAdaptiveMonitorCycle({ limit = 10 } = {}) {
  if (isRunning) {
    return { skipped: true, reason: 'previous_cycle_running' };
  }
  isRunning = true;
  const summary = { checked: 0, proposalsCreated: 0, skippedCompleted: 0, errors: 0 };

  try {
    const candidates = await Trip.find({
      dateMode: 'exact',
      startDate: { $ne: null }
    })
      .sort({ lastUpdatedAt: -1 })
      .limit(limit);

    for (const trip of candidates) {
      const completedCount = Array.isArray(trip.completedDays) ? trip.completedDays.length : 0;
      if (completedCount >= (trip.duration || 1)) {
        summary.skippedCompleted += 1;
        continue;
      }
      summary.checked += 1;
      try {
        const result = await generateAdaptiveProposal({ trip, refreshWeather: true });
        if (result.weatherSnapshot) {
          trip.weatherSnapshot = result.weatherSnapshot;
        }
        const existingKeys = new Set((trip.adaptiveAlerts || []).map((a) => a.dedupeKey));
        const newAlerts = (result.disruptions || []).filter((d) => !existingKeys.has(d.dedupeKey));
        if (newAlerts.length > 0) {
          trip.adaptiveAlerts = [...newAlerts, ...(trip.adaptiveAlerts || [])].slice(0, 30);
          trip.markModified('adaptiveAlerts');
        }
        if (result.proposal && newAlerts.length > 0) {
          trip.adaptiveProposals = [result.proposal, ...(trip.adaptiveProposals || [])].slice(0, 15);
          trip.markModified('adaptiveProposals');
          summary.proposalsCreated += 1;
        }
        await trip.save();
      } catch {
        summary.errors += 1;
      }
    }
  } finally {
    isRunning = false;
  }

  return summary;
}

function startAdaptiveMonitor({ intervalMs = 6 * 60 * 60 * 1000 } = {}) {
  if (timerHandle) return;
  timerHandle = setInterval(() => {
    runAdaptiveMonitorCycle().catch((err) => {
      console.error('[AdaptiveMonitor] Cycle error:', err.message);
    });
  }, intervalMs);
  if (typeof timerHandle.unref === 'function') timerHandle.unref();
}

module.exports = {
  runAdaptiveMonitorCycle,
  startAdaptiveMonitor
};

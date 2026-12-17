const mongoose = require('mongoose');

const DEFAULT_SOS_EXPIRY_MINUTES = Math.max(parseInt(process.env.SOS_EXPIRY_MINUTES, 10) || 60, 1);
const SOS_COORDINATE_RETENTION_HOURS = Math.max(parseInt(process.env.SOS_COORDINATE_RETENTION_HOURS, 10) || 24, 1);
const MIN_MEANINGFUL_DELTA_METERS = 5;
const MAX_SOS_PAYLOAD_BYTES = 2048;
const MAX_PAST_SKEW_MS = 5 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 60 * 1000;

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function validateLiveLocationPayload(payload, nowMs = Date.now()) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { error: 'Invalid location payload.' };
  }
  try {
    if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > MAX_SOS_PAYLOAD_BYTES) {
      return { error: 'Location payload exceeds maximum allowed size.' };
    }
  } catch {
    return { error: 'Invalid location payload.' };
  }

  if (typeof payload.groupTripId !== 'string' || !mongoose.Types.ObjectId.isValid(payload.groupTripId)) {
    return { error: 'Valid groupTripId is required.' };
  }
  if (typeof payload.alertId !== 'string' || !/^[a-zA-Z0-9_-]{8,64}$/.test(payload.alertId.trim())) {
    return { error: 'Valid alertId is required.' };
  }

  const lat = Number(payload.latitude);
  const lng = Number(payload.longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { error: 'Latitude must be between -90 and 90 and longitude between -180 and 180.' };
  }

  let accuracy = null;
  if (payload.accuracy !== undefined && payload.accuracy !== null) {
    const acc = Number(payload.accuracy);
    if (!Number.isFinite(acc) || acc < 0 || acc > 100000) {
      return { error: 'Accuracy must be a non-negative number.' };
    }
    accuracy = Math.round(acc);
  }

  const capturedMs = payload.capturedAt ? new Date(payload.capturedAt).getTime() : nowMs;
  if (!Number.isFinite(capturedMs)) {
    return { error: 'Invalid capturedAt timestamp.' };
  }
  if (capturedMs < nowMs - MAX_PAST_SKEW_MS || capturedMs > nowMs + MAX_FUTURE_SKEW_MS) {
    return { error: 'Stale or out-of-window location timestamp rejected.' };
  }

  return {
    groupTripId: payload.groupTripId,
    alertId: payload.alertId.trim(),
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    accuracy,
    capturedAt: new Date(capturedMs)
  };
}

function isAlertExpired(alert, nowMs = Date.now()) {
  if (!alert || !alert.expiresAt) return false;
  return new Date(alert.expiresAt).getTime() <= nowMs;
}

function redactExpiredCoordinatesIfNeeded(alert, nowMs = Date.now()) {
  if (!alert) return false;
  if (alert.coordinatesRedacted) return false;
  if (alert.coordinateExpiresAt && new Date(alert.coordinateExpiresAt).getTime() <= nowMs) {
    alert.coordinates = { lat: null, lng: null };
    alert.accuracy = null;
    alert.coordinatesRedacted = true;
    return true;
  }
  return false;
}

function applySosLocationUpdate({ groupTrip, alertId, userId, validLoc, nowMs = Date.now() }) {
  if (!groupTrip) return { error: 'Group trip not found.', statusCode: 404 };
  const isMember = (groupTrip.members || []).some((m) => String(m.user?._id || m.user) === String(userId));
  if (!isMember) return { error: 'Not a member of this group trip.', statusCode: 403 };

  const alert = (groupTrip.safetyAlerts || []).find((a) => a.id === alertId);
  if (!alert) return { error: 'SOS alert not found.', statusCode: 404 };
  if (alert.type !== 'sos') return { error: 'Live location sharing is only permitted for SOS alerts.', statusCode: 400 };
  if (String(alert.user) !== String(userId)) {
    return { error: 'Only the SOS sender can update live location.', statusCode: 403 };
  }

  if (alert.status === 'resolved' || alert.status === 'stopped') {
    return { error: `SOS sharing is already ${alert.status}.`, statusCode: 409 };
  }
  if (alert.status === 'expired' || isAlertExpired(alert, nowMs)) {
    alert.status = 'expired';
    alert.isLive = false;
    return { error: 'SOS live sharing window has expired. Renew sharing to continue.', statusCode: 410, expiredNow: true };
  }
  if (!alert.isLive) {
    return { error: 'Live sharing is not enabled for this SOS alert.', statusCode: 409 };
  }

  if (alert.lastUpdatedAt) {
    const prevMs = new Date(alert.lastUpdatedAt).getTime();
    if (validLoc.capturedAt.getTime() <= prevMs) {
      return { error: 'Replayed or out-of-order location update rejected.', statusCode: 409 };
    }
  }

  const hasPrevCoords = Number.isFinite(alert.coordinates?.lat) && Number.isFinite(alert.coordinates?.lng);
  if (hasPrevCoords) {
    const distM = haversineMeters(alert.coordinates.lat, alert.coordinates.lng, validLoc.latitude, validLoc.longitude);
    const prevAcc = Number(alert.accuracy || 0);
    const accChanged = validLoc.accuracy !== null && Math.abs(validLoc.accuracy - prevAcc) >= 15;
    if (distM < MIN_MEANINGFUL_DELTA_METERS && !accChanged) {
      alert.lastUpdatedAt = validLoc.capturedAt;
      return { alert, unchanged: true };
    }
  }

  alert.coordinates = { lat: validLoc.latitude, lng: validLoc.longitude };
  alert.accuracy = validLoc.accuracy;
  alert.lastUpdatedAt = validLoc.capturedAt;
  alert.coordinatesRedacted = false;
  return { alert, unchanged: false };
}

function transitionSosAlert({ groupTrip, alertId, userId, action, expiryMinutes = DEFAULT_SOS_EXPIRY_MINUTES, nowMs = Date.now() }) {
  if (!groupTrip) return { error: 'Group trip not found.', statusCode: 404 };
  const isMember = (groupTrip.members || []).some((m) => String(m.user?._id || m.user) === String(userId));
  if (!isMember) return { error: 'Not a member of this group trip.', statusCode: 403 };

  const alert = (groupTrip.safetyAlerts || []).find((a) => a.id === alertId);
  if (!alert) return { error: 'SOS alert not found.', statusCode: 404 };
  if (alert.type !== 'sos') return { error: 'Action only applies to SOS alerts.', statusCode: 400 };
  if (String(alert.user) !== String(userId)) {
    return { error: 'Only the SOS sender can manage this SOS alert.', statusCode: 403 };
  }

  const retentionMs = SOS_COORDINATE_RETENTION_HOURS * 60 * 60 * 1000;

  if (action === 'stop') {
    if (alert.status === 'resolved') return { error: 'SOS alert is already resolved.', statusCode: 409 };
    alert.status = 'stopped';
    alert.isLive = false;
    alert.stoppedAt = new Date(nowMs);
    alert.coordinateExpiresAt = new Date(nowMs + retentionMs);
    return { alert };
  }

  if (action === 'resolve') {
    alert.status = 'resolved';
    alert.isLive = false;
    alert.resolvedAt = new Date(nowMs);
    alert.coordinateExpiresAt = new Date(nowMs + retentionMs);
    return { alert };
  }

  if (action === 'renew') {
    if (alert.status === 'resolved') return { error: 'Cannot renew a resolved SOS alert.', statusCode: 409 };
    const mins = Math.max(parseInt(expiryMinutes, 10) || DEFAULT_SOS_EXPIRY_MINUTES, 1);
    alert.status = 'active';
    alert.isLive = true;
    alert.stoppedAt = null;
    alert.expiresAt = new Date(nowMs + mins * 60 * 1000);
    alert.coordinateExpiresAt = new Date(nowMs + mins * 60 * 1000 + retentionMs);
    return { alert };
  }

  return { error: 'Unsupported SOS action.', statusCode: 400 };
}

module.exports = {
  DEFAULT_SOS_EXPIRY_MINUTES,
  SOS_COORDINATE_RETENTION_HOURS,
  haversineMeters,
  validateLiveLocationPayload,
  isAlertExpired,
  redactExpiredCoordinatesIfNeeded,
  applySosLocationUpdate,
  transitionSosAlert
};

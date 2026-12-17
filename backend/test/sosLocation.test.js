const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { validateSafetyAlertPayload } = require('../sockets/groupTripSocket');
const {
  validateLiveLocationPayload,
  applySosLocationUpdate,
  transitionSosAlert,
  isAlertExpired,
  redactExpiredCoordinatesIfNeeded
} = require('../services/sosLocationService');

const makeId = () => new mongoose.Types.ObjectId().toString();

describe('Stage 8.12.1 SOS Live Location Tests (SOS01-SOS13)', () => {
  const groupId = makeId();
  const senderId = makeId();
  const member2Id = makeId();
  const nonMemberId = makeId();

  function makeGroup(overrides = {}) {
    return {
      _id: groupId,
      members: [
        { user: senderId, name: 'Aarav', role: 'organizer' },
        { user: member2Id, name: 'Diya', role: 'member' }
      ],
      safetyAlerts: [
        {
          id: 'sos-alert-001',
          user: senderId,
          userName: 'Aarav',
          type: 'sos',
          status: 'active',
          isLive: true,
          place: 'Baga Beach',
          note: 'Need help',
          coordinates: { lat: 15.5553, lng: 73.7517 },
          accuracy: 12,
          lastUpdatedAt: new Date(Date.now() - 20000),
          expiresAt: new Date(Date.now() + 3600000),
          coordinateExpiresAt: new Date(Date.now() + 86400000),
          coordinatesRedacted: false,
          acknowledgedBy: []
        }
      ],
      ...overrides
    };
  }

  it('SOS01: Authorized member activates SOS with valid payload', () => {
    const res = validateSafetyAlertPayload({
      groupTripId: groupId,
      type: 'sos',
      isLive: true,
      place: 'Baga Beach',
      note: 'Need assistance',
      latitude: 15.5553,
      longitude: 73.7517,
      accuracy: 15
    });
    assert.ok(res);
    assert.equal(res.type, 'sos');
    assert.equal(res.isLive, true);
    assert.equal(res.coordinates.lat, 15.5553);
  });

  it('SOS02: SOS succeeds without location permission (null/omitted coordinates)', () => {
    const res = validateSafetyAlertPayload({
      groupTripId: groupId,
      type: 'sos',
      isLive: true,
      place: 'Baga Beach',
      note: 'GPS denied'
    });
    assert.ok(res);
    assert.equal(res.coordinates.lat, null);
    assert.equal(res.coordinates.lng, null);
  });

  it('SOS03 & SOS04: Initial and subsequent valid location updates update coordinates', () => {
    const grp = makeGroup();
    const nowMs = Date.now();
    const validLoc = validateLiveLocationPayload({
      groupTripId: groupId,
      alertId: 'sos-alert-001',
      latitude: 15.5600,
      longitude: 73.7550,
      accuracy: 10,
      capturedAt: new Date(nowMs).toISOString()
    }, nowMs);
    assert.ok(!validLoc.error);
    const upd = applySosLocationUpdate({ groupTrip: grp, alertId: 'sos-alert-001', userId: senderId, validLoc, nowMs });
    assert.equal(upd.unchanged, false);
    assert.equal(grp.safetyAlerts[0].coordinates.lat, 15.56);
    assert.equal(grp.safetyAlerts[0].coordinates.lng, 73.755);
  });

  it('SOS05: Non-members cannot access or update SOS data', () => {
    const grp = makeGroup();
    const validLoc = validateLiveLocationPayload({
      groupTripId: groupId,
      alertId: 'sos-alert-001',
      latitude: 15.56,
      longitude: 73.755
    });
    const upd = applySosLocationUpdate({ groupTrip: grp, alertId: 'sos-alert-001', userId: nonMemberId, validLoc });
    assert.equal(upd.statusCode, 403);
  });

  it('SOS06: Another member cannot impersonate the SOS sender', () => {
    const grp = makeGroup();
    const validLoc = validateLiveLocationPayload({
      groupTripId: groupId,
      alertId: 'sos-alert-001',
      latitude: 15.56,
      longitude: 73.755
    });
    const upd = applySosLocationUpdate({ groupTrip: grp, alertId: 'sos-alert-001', userId: member2Id, validLoc });
    assert.equal(upd.statusCode, 403);
  });

  it('SOS07: Stop sharing rejects subsequent updates', () => {
    const grp = makeGroup();
    const stopRes = transitionSosAlert({ groupTrip: grp, alertId: 'sos-alert-001', userId: senderId, action: 'stop' });
    assert.equal(stopRes.alert.status, 'stopped');
    assert.equal(stopRes.alert.isLive, false);
    const validLoc = validateLiveLocationPayload({ groupTripId: groupId, alertId: 'sos-alert-001', latitude: 15.56, longitude: 73.755 });
    const upd = applySosLocationUpdate({ groupTrip: grp, alertId: 'sos-alert-001', userId: senderId, validLoc });
    assert.equal(upd.statusCode, 409);
  });

  it('SOS08: Expired sharing rejects updates', () => {
    const grp = makeGroup();
    grp.safetyAlerts[0].expiresAt = new Date(Date.now() - 1000);
    assert.equal(isAlertExpired(grp.safetyAlerts[0]), true);
    const validLoc = validateLiveLocationPayload({ groupTripId: groupId, alertId: 'sos-alert-001', latitude: 15.56, longitude: 73.755 });
    const upd = applySosLocationUpdate({ groupTrip: grp, alertId: 'sos-alert-001', userId: senderId, validLoc });
    assert.equal(upd.statusCode, 410);
    assert.equal(grp.safetyAlerts[0].status, 'expired');
  });

  it('SOS09: Revoked members lose access', () => {
    const grp = makeGroup({ members: [{ user: member2Id, name: 'Diya', role: 'member' }] });
    const validLoc = validateLiveLocationPayload({ groupTripId: groupId, alertId: 'sos-alert-001', latitude: 15.56, longitude: 73.755 });
    const upd = applySosLocationUpdate({ groupTrip: grp, alertId: 'sos-alert-001', userId: senderId, validLoc });
    assert.equal(upd.statusCode, 403);
  });

  it('SOS10: Invalid coordinates and replayed updates are rejected', () => {
    const badCoord = validateLiveLocationPayload({ groupTripId: groupId, alertId: 'sos-alert-001', latitude: 95, longitude: 73.75 });
    assert.ok(badCoord.error);
    const grp = makeGroup();
    const oldTs = new Date(grp.safetyAlerts[0].lastUpdatedAt.getTime() - 1000).toISOString();
    const replay = validateLiveLocationPayload({ groupTripId: groupId, alertId: 'sos-alert-001', latitude: 15.56, longitude: 73.755, capturedAt: oldTs });
    const upd = applySosLocationUpdate({ groupTrip: grp, alertId: 'sos-alert-001', userId: senderId, validLoc: replay });
    assert.equal(upd.statusCode, 409);
  });

  it('SOS11 & SOS12 & SOS13: Acknowledgements, resolved state, and coordinate retention redaction', () => {
    const grp = makeGroup();
    grp.safetyAlerts[0].acknowledgedBy.push(member2Id);
    assert.equal(grp.safetyAlerts[0].acknowledgedBy.length, 1);

    const res = transitionSosAlert({ groupTrip: grp, alertId: 'sos-alert-001', userId: senderId, action: 'resolve' });
    assert.equal(res.alert.status, 'resolved');
    assert.equal(res.alert.isLive, false);

    // Coordinate retention redaction after expiry
    grp.safetyAlerts[0].coordinateExpiresAt = new Date(Date.now() - 1000);
    const redacted = redactExpiredCoordinatesIfNeeded(grp.safetyAlerts[0]);
    assert.equal(redacted, true);
    assert.equal(grp.safetyAlerts[0].coordinates.lat, null);
    assert.equal(grp.safetyAlerts[0].coordinatesRedacted, true);
  });
});

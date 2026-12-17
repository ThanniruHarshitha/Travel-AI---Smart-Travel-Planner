const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const User = require('../models/User');
const GroupTrip = require('../models/GroupTrip');
const {
  DEFAULT_SOS_EXPIRY_MINUTES,
  SOS_COORDINATE_RETENTION_HOURS,
  validateLiveLocationPayload,
  applySosLocationUpdate
} = require('../services/sosLocationService');

let ioInstance = null;
const alertRateMap = new Map();

function isRateLimited(userId, limit = 8, windowMs = 60000) {
  const now = Date.now();
  const timestamps = (alertRateMap.get(userId) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= limit) {
    alertRateMap.set(userId, timestamps);
    return true;
  }
  timestamps.push(now);
  alertRateMap.set(userId, timestamps);
  return false;
}

function validateSafetyAlertPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  if (typeof payload.groupTripId !== 'string' || !mongoose.Types.ObjectId.isValid(payload.groupTripId)) return null;
  if (!['check-in', 'sos'].includes(payload.type)) return null;
  if (typeof payload.place !== 'string' || !payload.place.trim() || payload.place.trim().length > 160) return null;

  let coordinates = { lat: null, lng: null };
  if (payload.latitude !== undefined && payload.latitude !== null && payload.longitude !== undefined && payload.longitude !== null) {
    if (
      !Number.isFinite(payload.latitude) || payload.latitude < -90 || payload.latitude > 90 ||
      !Number.isFinite(payload.longitude) || payload.longitude < -180 || payload.longitude > 180
    ) {
      return null;
    }
    coordinates = { lat: Number(payload.latitude.toFixed(6)), lng: Number(payload.longitude.toFixed(6)) };
  }

  let accuracy = null;
  if (payload.accuracy !== undefined && payload.accuracy !== null && Number.isFinite(Number(payload.accuracy)) && Number(payload.accuracy) >= 0) {
    accuracy = Math.round(Number(payload.accuracy));
  }

  return {
    groupTripId: payload.groupTripId,
    type: payload.type,
    place: payload.place.trim(),
    note: typeof payload.note === 'string' ? payload.note.trim().slice(0, 300) : '',
    coordinates,
    accuracy,
    isLive: payload.type === 'sos' && Boolean(payload.isLive)
  };
}

function emitGroupUpdate(groupTripId, eventName, payload) {
  if (!ioInstance || !groupTripId) return;
  ioInstance.to(`group-trip:${groupTripId}`).emit(eventName, payload);
}

function emitUserNotification(userId, eventName, payload) {
  if (!ioInstance || !userId) return;
  ioInstance.to(`user:${String(userId)}`).emit(eventName, payload);
}

function attachGroupTripSockets(httpServer, originAllowed) {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || originAllowed(origin)) return callback(null, true);
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true
    }
  });
  ioInstance = io;

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !token) {
        return next(new Error('Authentication required.'));
      }
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('_id name');
      if (!user) return next(new Error('Authentication required.'));
      socket.data.userId = String(user._id);
      socket.data.userName = user.name;
      return next();
    } catch {
      return next(new Error('Authentication failed.'));
    }
  });

  io.on('connection', (socket) => {
    // Join strictly authenticated personal user room (never client-supplied)
    socket.join(`user:${socket.data.userId}`);

    socket.on('group-trip:join', async (groupTripId, acknowledge = () => {}) => {
      try {
        if (typeof groupTripId !== 'string' || !mongoose.Types.ObjectId.isValid(groupTripId)) {
          return acknowledge({ success: false, message: 'Invalid group trip ID.' });
        }
        const isMember = await GroupTrip.exists({
          _id: groupTripId,
          'members.user': socket.data.userId
        });
        if (!isMember) {
          return acknowledge({ success: false, message: 'You are not a member of this group trip.' });
        }
        await socket.join(`group-trip:${groupTripId}`);
        return acknowledge({ success: true });
      } catch (err) {
        console.error('Socket join failed:', err.message);
        return acknowledge({ success: false, message: 'Could not connect to live group updates.' });
      }
    });

    socket.on('group-trip:leave', async (groupTripId) => {
      if (typeof groupTripId === 'string') {
        await socket.leave(`group-trip:${groupTripId}`);
      }
    });

    socket.on('group-trip:safety-alert', async (payload, acknowledge = () => {}) => {
      const respond = (res) => {
        if (typeof acknowledge === 'function') acknowledge(res);
      };
      try {
        const alertInput = validateSafetyAlertPayload(payload);
        if (!alertInput) {
          return respond({ success: false, message: 'Valid safety alert type, place, and optional coordinates are required.' });
        }
        if (isRateLimited(socket.data.userId)) {
          return respond({ success: false, message: 'Too many safety alerts sent in a short window. Please wait a moment.' });
        }

        const roomName = `group-trip:${alertInput.groupTripId}`;
        if (!socket.rooms.has(roomName)) {
          return respond({ success: false, message: 'Join this group room before sending a safety update.' });
        }

        const rawClientId = typeof payload?.clientAlertId === 'string' ? payload.clientAlertId.trim() : '';
        const alertId = /^[a-zA-Z0-9_-]{8,64}$/.test(rawClientId) ? rawClientId : crypto.randomUUID();

        const existingGroup = await GroupTrip.findOne({
          _id: alertInput.groupTripId,
          'members.user': socket.data.userId
        }).select('safetyAlerts').lean();
        if (!existingGroup) {
          return respond({ success: false, message: 'Unauthorized group access.' });
        }

        const duplicate = (existingGroup.safetyAlerts || []).find((a) => a.id === alertId);
        if (duplicate) {
          return respond({ success: true, alert: duplicate, deduplicated: true });
        }

        const nowMs = Date.now();
        const expiryMs = DEFAULT_SOS_EXPIRY_MINUTES * 60 * 1000;
        const retentionMs = SOS_COORDINATE_RETENTION_HOURS * 60 * 60 * 1000;
        const hasCoords = alertInput.coordinates.lat !== null && alertInput.coordinates.lng !== null;
        const alertRecord = {
          id: alertId,
          user: socket.data.userId,
          userName: socket.data.userName,
          type: alertInput.type,
          status: 'active',
          isLive: alertInput.isLive,
          place: alertInput.place,
          note: alertInput.note,
          coordinates: alertInput.coordinates,
          accuracy: alertInput.accuracy,
          lastUpdatedAt: hasCoords ? new Date(nowMs) : null,
          expiresAt: alertInput.type === 'sos' ? new Date(nowMs + expiryMs) : null,
          stoppedAt: null,
          resolvedAt: null,
          coordinatesRedacted: false,
          coordinateExpiresAt: hasCoords ? new Date(nowMs + expiryMs + retentionMs) : null,
          acknowledgedBy: [],
          createdAt: new Date(nowMs)
        };

        const updated = await GroupTrip.findOneAndUpdate(
          {
            _id: alertInput.groupTripId,
            'members.user': socket.data.userId,
            'safetyAlerts.id': { $ne: alertId }
          },
          {
            $push: {
              safetyAlerts: {
                $each: [alertRecord],
                $position: 0,
                $slice: 50
              }
            }
          },
          { new: true }
        );

        if (!updated) {
          const retryDoc = await GroupTrip.findOne({
            _id: alertInput.groupTripId,
            'members.user': socket.data.userId
          }).select('safetyAlerts').lean();
          const raced = (retryDoc?.safetyAlerts || []).find((a) => a.id === alertId);
          if (raced) {
            return respond({ success: true, alert: raced, deduplicated: true });
          }
          return respond({ success: false, message: 'Unauthorized group access.' });
        }

        io.to(roomName).emit('group-trip:safety-alert', alertRecord);
        if (alertRecord.type === 'sos') {
          try {
            const { createNotification } = require('../services/notificationService');
            const grp = await GroupTrip.findById(alertInput.groupTripId).select('members destination').lean();
            for (const m of grp?.members || []) {
              if (String(m.user) !== String(socket.data.userId)) {
                createNotification({
                  userId: m.user,
                  category: 'sos_alert',
                  severity: 'critical',
                  title: `Group SOS Alert (${grp?.destination || 'Trip'})`,
                  body: `${socket.data.userName} activated a group SOS alert.`,
                  groupTripId: alertInput.groupTripId,
                  alertId: alertRecord.id,
                  linkPath: `/group-trips?id=${alertInput.groupTripId}`,
                  dedupeKey: `sos:${alertRecord.id}:${m.user}`
                }).catch(() => {});
              }
            }
          } catch {
            // Non-blocking
          }
        }
        return respond({ success: true, alert: alertRecord });
      } catch (err) {
        console.error('Safety alert error:', err.message);
        return respond({ success: false, message: 'Failed to broadcast safety alert.' });
      }
    });

    socket.on('group-trip:sos-location', async (payload, acknowledge = () => {}) => {
      const respond = (res) => {
        if (typeof acknowledge === 'function') acknowledge(res);
      };
      try {
        const validLoc = validateLiveLocationPayload(payload);
        if (validLoc.error) {
          return respond({ success: false, message: validLoc.error });
        }
        if (isRateLimited(`loc:${socket.data.userId}`, 12, 60000)) {
          return respond({ success: false, message: 'Location updates are throttled; please wait a few seconds.' });
        }

        const roomName = `group-trip:${validLoc.groupTripId}`;
        if (!socket.rooms.has(roomName)) {
          return respond({ success: false, message: 'Join this group room before sending location updates.' });
        }

        const groupTrip = await GroupTrip.findOne({
          _id: validLoc.groupTripId,
          'members.user': socket.data.userId
        });
        const result = applySosLocationUpdate({
          groupTrip,
          alertId: validLoc.alertId,
          userId: socket.data.userId,
          validLoc
        });

        if (result.error) {
          if (result.expiredNow) {
            groupTrip.markModified('safetyAlerts');
            await groupTrip.save();
            io.to(roomName).emit('group-trip:sos-status', {
              groupTripId: validLoc.groupTripId,
              alertId: validLoc.alertId,
              status: 'expired',
              isLive: false
            });
          }
          return respond({ success: false, message: result.error, statusCode: result.statusCode });
        }

        if (!result.unchanged) {
          groupTrip.markModified('safetyAlerts');
          await groupTrip.save();
          io.to(roomName).emit('group-trip:sos-location', {
            groupTripId: validLoc.groupTripId,
            alertId: validLoc.alertId,
            coordinates: result.alert.coordinates,
            accuracy: result.alert.accuracy,
            lastUpdatedAt: result.alert.lastUpdatedAt,
            status: result.alert.status
          });
        }

        return respond({ success: true, unchanged: Boolean(result.unchanged), alert: result.alert });
      } catch (err) {
        console.error('SOS location update error:', err.message);
        return respond({ success: false, message: 'Failed to update SOS location.' });
      }
    });
  });

  return io;
}

module.exports = {
  attachGroupTripSockets,
  emitGroupUpdate,
  emitUserNotification,
  validateSafetyAlertPayload,
  isRateLimited
};

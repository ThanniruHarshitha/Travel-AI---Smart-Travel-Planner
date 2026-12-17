const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const User = require('../models/User');
const GroupTrip = require('../models/GroupTrip');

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

  return {
    groupTripId: payload.groupTripId,
    type: payload.type,
    place: payload.place.trim(),
    note: typeof payload.note === 'string' ? payload.note.trim().slice(0, 300) : '',
    coordinates
  };
}

function emitGroupUpdate(groupTripId, eventName, payload) {
  if (!ioInstance || !groupTripId) return;
  ioInstance.to(`group-trip:${groupTripId}`).emit(eventName, payload);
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

        const group = await GroupTrip.findOne({
          _id: alertInput.groupTripId,
          'members.user': socket.data.userId
        });
        if (!group) {
          return respond({ success: false, message: 'Unauthorized group access.' });
        }

        const alertRecord = {
          id: crypto.randomUUID(),
          user: socket.data.userId,
          userName: socket.data.userName,
          type: alertInput.type,
          place: alertInput.place,
          note: alertInput.note,
          coordinates: alertInput.coordinates,
          acknowledgedBy: [],
          createdAt: new Date()
        };

        group.safetyAlerts.unshift(alertRecord);
        if (group.safetyAlerts.length > 50) {
          group.safetyAlerts = group.safetyAlerts.slice(0, 50);
        }
        await group.save();

        io.to(roomName).emit('group-trip:safety-alert', alertRecord);
        return respond({ success: true, alert: alertRecord });
      } catch (err) {
        console.error('Safety alert error:', err.message);
        return respond({ success: false, message: 'Failed to broadcast safety alert.' });
      }
    });
  });

  return io;
}

module.exports = {
  attachGroupTripSockets,
  emitGroupUpdate,
  validateSafetyAlertPayload,
  isRateLimited
};

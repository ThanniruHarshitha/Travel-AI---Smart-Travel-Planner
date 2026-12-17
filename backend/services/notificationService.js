const webpush = require('web-push');
const Notification = require('../models/Notification');
const PushSubscription = require('../models/PushSubscription');
const { emitUserNotification } = require('../sockets/groupTripSocket');

let vapidConfigured = false;

function ensureVapidConfigured() {
  if (vapidConfigured) return true;
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subj = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@travelai.local';
  if (!pub || !priv) return false;
  try {
    webpush.setVapidDetails(subj, pub, priv);
    vapidConfigured = true;
    return true;
  } catch {
    return false;
  }
}

function getPublicVapidKey() {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  return pub || null;
}

/**
 * Builds privacy-preserving Web Push payload:
 * Never includes precise SOS coordinates or sensitive emergency descriptions.
 */
function buildPrivacySafePushPayload(notification) {
  const isSos = notification.category === 'sos_alert';
  return JSON.stringify({
    title: isSos ? 'TravelAI Group Safety Update' : notification.title,
    body: isSos
      ? 'A group member sent a safety alert. Open TravelAI to view details.'
      : notification.body,
    category: notification.category,
    url: notification.linkPath || '/dashboard',
    notificationId: String(notification._id)
  });
}

async function sendWebPushToUser(userId, notification, pushSender = webpush.sendNotification) {
  if (!ensureVapidConfigured()) {
    return { skipped: true, reason: 'vapid_not_configured' };
  }
  const subs = await PushSubscription.find({ user: userId });
  if (!subs || subs.length === 0) {
    return { sent: 0, removed: 0 };
  }
  const payloadStr = buildPrivacySafePushPayload(notification);
  let sent = 0;
  let removed = 0;

  for (const sub of subs) {
    try {
      await pushSender(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }
        },
        payloadStr
      );
      sent += 1;
    } catch (err) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await PushSubscription.deleteOne({ _id: sub._id });
        removed += 1;
      }
    }
  }
  return { sent, removed };
}

async function createNotification({
  userId,
  category,
  severity = 'info',
  title,
  body,
  tripId = null,
  groupTripId = null,
  alertId = null,
  proposalId = null,
  linkPath = '/dashboard',
  dedupeKey = null,
  sendPush = true
}) {
  if (!userId || !category || !title || !body) return null;

  if (dedupeKey) {
    const existing = await Notification.findOne({ user: userId, dedupeKey });
    if (existing) {
      return { notification: existing, deduplicated: true };
    }
  }

  let doc;
  try {
    doc = await Notification.create({
      user: userId,
      category,
      severity,
      title: String(title).slice(0, 160),
      body: String(body).slice(0, 500),
      tripId,
      groupTripId,
      alertId,
      proposalId,
      linkPath,
      dedupeKey: dedupeKey || undefined
    });
  } catch (err) {
    if (err?.code === 11000 && dedupeKey) {
      const raced = await Notification.findOne({ user: userId, dedupeKey });
      return { notification: raced, deduplicated: true };
    }
    throw err;
  }

  emitUserNotification(userId, 'notification:new', doc);
  if (sendPush) {
    sendWebPushToUser(userId, doc).catch(() => {});
  }
  return { notification: doc, deduplicated: false };
}

async function listUserNotifications(userId, { limit = 30, page = 1 } = {}) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100);
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const [items, unreadCount, total] = await Promise.all([
    Notification.find({ user: userId })
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Notification.countDocuments({ user: userId, read: false }),
    Notification.countDocuments({ user: userId })
  ]);
  return { items, unreadCount, total, page: safePage, limit: safeLimit };
}

async function markNotificationRead(userId, notificationId) {
  const doc = await Notification.findOneAndUpdate(
    { _id: notificationId, user: userId },
    { $set: { read: true, readAt: new Date() } },
    { new: true }
  );
  return doc;
}

async function markAllNotificationsRead(userId) {
  const res = await Notification.updateMany(
    { user: userId, read: false },
    { $set: { read: true, readAt: new Date() } }
  );
  return res.modifiedCount || 0;
}

async function savePushSubscription(userId, subscription, userAgent = '') {
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    const err = new Error('Valid Web Push subscription with endpoint and keys is required.');
    err.statusCode = 400;
    throw err;
  }
  const doc = await PushSubscription.findOneAndUpdate(
    { user: userId, endpoint: subscription.endpoint },
    {
      $set: {
        user: userId,
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth
        },
        userAgent: String(userAgent || '').slice(0, 300)
      }
    },
    { upsert: true, new: true }
  );
  return doc;
}

async function removePushSubscription(userId, endpoint) {
  if (!endpoint) return 0;
  const res = await PushSubscription.deleteOne({ user: userId, endpoint: String(endpoint) });
  return res.deletedCount || 0;
}

module.exports = {
  ensureVapidConfigured,
  getPublicVapidKey,
  buildPrivacySafePushPayload,
  sendWebPushToUser,
  createNotification,
  listUserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  savePushSubscription,
  removePushSubscription
};

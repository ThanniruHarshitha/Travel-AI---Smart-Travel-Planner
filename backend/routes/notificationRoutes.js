const express = require('express');
const mongoose = require('mongoose');
const { protect } = require('../middleware/authMiddleware');
const {
  getPublicVapidKey,
  listUserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  savePushSubscription,
  removePushSubscription
} = require('../services/notificationService');

const router = express.Router();
router.use(protect);

router.get('/', async (req, res) => {
  try {
    const data = await listUserNotifications(req.user._id, {
      limit: req.query.limit,
      page: req.query.page
    });
    return res.status(200).json({
      success: true,
      data: {
        ...data,
        vapidPublicKey: getPublicVapidKey()
      }
    });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to load notifications', error: err.message });
  }
});

router.post('/:id/read', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid notification ID.' });
    }
    const updated = await markNotificationRead(req.user._id, req.params.id);
    if (!updated) return res.status(404).json({ message: 'Notification not found.' });
    return res.status(200).json({ success: true, data: updated });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to mark notification read', error: err.message });
  }
});

router.post('/read-all', async (req, res) => {
  try {
    const modifiedCount = await markAllNotificationsRead(req.user._id);
    return res.status(200).json({ success: true, modifiedCount });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to mark all notifications read', error: err.message });
  }
});

router.post('/push-subscribe', async (req, res) => {
  try {
    const doc = await savePushSubscription(
      req.user._id,
      req.body?.subscription,
      req.headers['user-agent'] || ''
    );
    return res.status(201).json({ success: true, data: { id: doc._id, endpoint: doc.endpoint } });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ message: err.message });
  }
});

router.post('/push-unsubscribe', async (req, res) => {
  try {
    const deletedCount = await removePushSubscription(req.user._id, req.body?.endpoint);
    return res.status(200).json({ success: true, deletedCount });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to remove push subscription', error: err.message });
  }
});

module.exports = router;

const mongoose = require('mongoose');

const NOTIFICATION_CATEGORIES = [
  'weather_change',
  'adaptive_proposal',
  'group_change_request',
  'subgroup_assignment',
  'subgroup_approval',
  'group_revision',
  'sos_alert',
  'sos_acknowledgement',
  'sos_resolution',
  'safety_reminder'
];

const NotificationSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  category: {
    type: String,
    enum: NOTIFICATION_CATEGORIES,
    required: true
  },
  severity: {
    type: String,
    enum: ['info', 'warning', 'critical'],
    default: 'info'
  },
  title: {
    type: String,
    required: true,
    maxlength: 160
  },
  body: {
    type: String,
    required: true,
    maxlength: 500
  },
  tripId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Trip',
    default: null
  },
  groupTripId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'GroupTrip',
    default: null
  },
  alertId: {
    type: String,
    default: null
  },
  proposalId: {
    type: String,
    default: null
  },
  linkPath: {
    type: String,
    default: '/dashboard'
  },
  dedupeKey: {
    type: String,
    default: null
  },
  read: {
    type: Boolean,
    default: false,
    index: true
  },
  readAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

NotificationSchema.index({ user: 1, createdAt: -1 });
NotificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Notification', NotificationSchema);
module.exports.NOTIFICATION_CATEGORIES = NOTIFICATION_CATEGORIES;

const mongoose = require('mongoose');

const DIETARY_NEEDS = [
  'vegetarian',
  'vegan',
  'halal',
  'kosher',
  'gluten-free',
  'dairy-free',
  'nut-free',
  'jain'
];

const GroupMemberSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  role: {
    type: String,
    enum: ['organizer', 'member'],
    required: true
  },
  joinedAt: {
    type: Date,
    default: Date.now
  },
  preferences: {
    budgetCap: {
      type: Number,
      min: 1,
      default: null
    },
    mustVisit: {
      type: [String],
      default: []
    },
    interests: {
      type: [String],
      default: []
    },
    pace: {
      type: String,
      enum: ['relaxed', 'balanced', 'active'],
      default: 'balanced'
    },
    dietaryNeeds: {
      type: [String],
      enum: DIETARY_NEEDS,
      default: []
    },
    optionalActivities: {
      type: [String],
      default: []
    },
    transportPreference: {
      type: String,
      enum: ['recommend', 'flight', 'train', 'bus', 'car', 'self_arranged'],
      default: 'recommend'
    },
    accommodationPreference: {
      type: String,
      enum: ['budget', 'moderate', 'luxury', 'no_preference'],
      default: 'no_preference'
    }
  }
}, { _id: false });

const ProposalVoteSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  userName: {
    type: String,
    default: ''
  },
  vote: {
    type: String,
    enum: ['upvote', 'downvote'],
    required: true
  },
  votedAt: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

const SafetyAlertSchema = new mongoose.Schema({
  id: { type: String, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, required: true },
  type: { type: String, enum: ['check-in', 'sos'], required: true },
  place: { type: String, required: true, maxlength: 160 },
  note: { type: String, default: '', maxlength: 300 },
  coordinates: {
    lat: { type: Number, default: null },
    lng: { type: Number, default: null }
  },
  acknowledgedBy: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  createdAt: { type: Date, default: Date.now }
}, { _id: false });

const GroupTripSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120
  },
  creator: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  inviteCode: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    index: true
  },
  source: {
    type: String,
    trim: true,
    default: null
  },
  destination: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120
  },
  country: {
    type: String,
    trim: true,
    default: 'India'
  },
  dateMode: {
    type: String,
    enum: ['exact', 'month', 'undecided'],
    default: 'undecided'
  },
  startDate: {
    type: String,
    default: null
  },
  endDate: {
    type: String,
    default: null
  },
  travelMonth: {
    type: String,
    default: null
  },
  duration: {
    type: Number,
    required: true,
    min: 1,
    max: 14
  },
  budget: {
    type: String,
    enum: ['budget', 'moderate', 'luxury'],
    default: 'moderate'
  },
  currency: {
    type: String,
    enum: ['INR', 'USD'],
    default: 'INR'
  },
  transportPreference: {
    type: String,
    enum: ['recommend', 'flight', 'train', 'bus', 'car', 'self_arranged'],
    default: 'recommend'
  },
  journeyType: {
    type: String,
    enum: ['round_trip', 'one_way'],
    default: 'round_trip'
  },
  includeIntercityInBudget: {
    type: Boolean,
    default: false
  },
  memberLimit: {
    type: Number,
    min: 2,
    max: 12,
    default: 12
  },
  status: {
    type: String,
    enum: ['planning', 'finalized'],
    default: 'planning'
  },
  members: {
    type: [GroupMemberSchema],
    validate: [function validateMemberLimit(members) {
      return members.length <= this.memberLimit;
    }, 'The number of group members exceeds the group limit']
  },
  proposals: {
    recommended: { type: mongoose.Schema.Types.Mixed, default: null },
    compromise: { type: mongoose.Schema.Types.Mixed, default: null }
  },
  votes: {
    recommended: { type: [ProposalVoteSchema], default: [] },
    compromise: { type: [ProposalVoteSchema], default: [] }
  },
  activeProposalKey: {
    type: String,
    enum: ['recommended', 'compromise'],
    default: 'recommended'
  },
  proposalVersion: {
    type: Number,
    default: 0
  },
  isProposalStale: {
    type: Boolean,
    default: false
  },
  mediationSummary: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  weatherSnapshot: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  safetyAlerts: {
    type: [SafetyAlertSchema],
    default: []
  },
  finalizedTripId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Trip',
    default: null
  }
}, {
  timestamps: true,
  optimisticConcurrency: true
});

GroupTripSchema.index({ 'members.user': 1 });

module.exports = mongoose.model('GroupTrip', GroupTripSchema);
module.exports.DIETARY_NEEDS = DIETARY_NEEDS;

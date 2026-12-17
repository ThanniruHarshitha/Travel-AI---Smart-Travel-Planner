const mongoose = require('mongoose');

const ActivitySchema = new mongoose.Schema({
  time: {
    type: String,
    enum: ['Morning', 'Afternoon', 'Evening'],
    required: true
  },
  title: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: true
  },
  location: {
    type: String,
    default: ''
  },
  estimatedCost: {
    type: String,
    default: 'Free'
  },
  tips: {
    type: String,
    default: ''
  },
  coordinates: {
    lat: Number,
    lng: Number
  }
}, { _id: false });

const DayPlanSchema = new mongoose.Schema({
  day: {
    type: Number,
    required: true
  },
  title: {
    type: String,
    required: true
  },
  theme: {
    type: String,
    default: ''
  },
  activities: [ActivitySchema],
  dayTotal: {
    type: Number,
    default: 0
  }
}, { _id: false });

const PackingItemSchema = new mongoose.Schema({
  id: String,
  item: String,
  category: String,
  completed: {
    type: Boolean,
    default: false
  }
}, { _id: false });

const CostValidationErrorSchema = new mongoose.Schema({
  day: { type: Number, default: null },
  activityIndex: { type: Number, default: null },
  time: { type: String, default: null },
  title: { type: String, default: '' },
  originalCost: { type: mongoose.Schema.Types.Mixed, default: null },
  errorType: { type: String, default: '' },
  message: { type: String, default: '' }
}, { _id: false });

const SourceCitationSchema = new mongoose.Schema({
  title: String,
  url: String
}, { _id: false });

const TripSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  source: {
    type: String,
    trim: true,
    default: null
  },
  destination: {
    type: String,
    required: [true, 'Destination is required'],
    trim: true
  },
  country: {
    type: String,
    default: 'India'
  },
  transportPreference: {
    type: String,
    enum: ['recommend', 'flight', 'train', 'bus', 'car', 'self_arranged', null],
    default: null
  },
  journeyType: {
    type: String,
    enum: ['round_trip', 'one_way', null],
    default: null
  },
  includeIntercityInBudget: {
    type: Boolean,
    default: false
  },
  selfArrangedJourneyCost: {
    type: Number,
    default: null
  },
  confirmPrepaidZeroJourney: {
    type: Boolean,
    default: false
  },
  transportEstimate: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  coordinates: {
    lat: Number,
    lng: Number
  },
  startDate: {
    type: Date,
    default: null
  },
  endDate: {
    type: Date,
    default: null
  },
  dateMode: {
    type: String,
    enum: ['exact', 'month', 'undecided', null],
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
    default: 'moderate'
  },
  planType: {
    type: String,
    enum: ['strict', 'enhanced', null],
    default: null
  },
  maxBudget: {
    type: Number,
    default: null
  },
  travelers: {
    type: String,
    default: 'solo'
  },
  travelerCount: {
    type: Number,
    default: 1
  },
  interests: {
    type: [String],
    default: []
  },
  summary: {
    type: String,
    default: ''
  },
  estimatedCost: {
    currency: {
      type: String,
      default: 'INR'
    },
    currencySymbol: {
      type: String,
      default: '₹'
    },
    budgetScope: {
      type: String,
      enum: ['destination_only', 'complete_journey', null],
      default: null
    },
    originalMaxBudget: {
      type: Number,
      default: null
    },
    reservedJourneyCost: {
      type: Number,
      default: null
    },
    availableDestinationBudget: {
      type: Number,
      default: null
    },
    destinationEstimatedMin: {
      type: Number,
      default: null
    },
    destinationEstimatedTotal: {
      type: Number,
      default: null
    },
    completeEstimatedMin: {
      type: Number,
      default: null
    },
    completeEstimatedTotal: {
      type: Number,
      default: null
    },
    journeyEstimateRange: {
      min: { type: Number, default: null },
      max: { type: Number, default: null },
      reference: { type: Number, default: null },
      basis: { type: String, default: null }
    },
    min: {
      type: Number,
      default: null
    },
    max: {
      type: Number,
      default: null
    },
    perPerson: {
      type: Number,
      default: null
    },
    isBudgetValidated: {
      type: Boolean,
      default: null
    },
    isBudgetFeasible: {
      type: Boolean,
      default: null
    },
    validationStatus: {
      type: String,
      enum: [
        'within_budget',
        'optimized_within_budget',
        'exceeds_budget_infeasible',
        'exceeds_budget_ceiling',
        'no_ceiling_provided',
        'currency_mismatch',
        'invalid_activity_costs',
        'currency_and_cost_validation_failed',
        null
      ],
      default: null
    },
    budgetShortfall: {
      type: Number,
      default: null
    },
    isOptimized: {
      type: Boolean,
      default: null
    },
    optimizationNotes: {
      type: [String],
      default: []
    },
    preferredTier: {
      type: String,
      default: null
    },
    effectiveChoices: {
      stay: { type: String, default: null },
      food: { type: String, default: null },
      transport: { type: String, default: null }
    },
    compromises: {
      type: [String],
      default: []
    },
    minimumFeasibleCost: {
      type: Number,
      default: null
    },
    hasCurrencyMismatch: {
      type: Boolean,
      default: null
    },
    hasInvalidCosts: {
      type: Boolean,
      default: null
    },
    costValidationErrors: {
      type: [CostValidationErrorSchema],
      default: []
    },
    components: {
      stay: { type: Number, default: null },
      food: { type: Number, default: null },
      transport: { type: Number, default: null },
      activities: { type: Number, default: null },
      misc: { type: Number, default: null },
      intercity: { type: Number, default: null },
      subtotal: { type: Number, default: null },
      destinationTotal: { type: Number, default: null },
      total: { type: Number, default: null }
    },
    breakdown: {
      stay: String,
      food: String,
      activities: String,
      transport: String,
      misc: String
    }
  },
  upgradeDetails: {
    totalExtra: { type: Number, default: null },
    extraPerPerson: { type: Number, default: null },
    percentageIncrease: { type: Number, default: null },
    extraOverUserBudget: { type: Number, default: null },
    indicativeTarget: { type: Number, default: null },
    serviceImprovements: { type: [String], default: [] },
    perks: { type: [String], default: [] }
  },
  itinerary: [DayPlanSchema],
  generationSource: {
    type: String,
    enum: ['ai-grounded', 'ai-standard', 'groq-standard', 'procedural-fallback'],
    default: 'procedural-fallback'
  },
  groundingUsed: {
    type: Boolean,
    default: false
  },
  sources: [SourceCitationSchema],
  weatherSnapshot: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  accommodationRecommendations: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  completedDays: {
    type: [Number],
    default: []
  },
  adaptiveProposals: {
    type: [mongoose.Schema.Types.Mixed],
    default: []
  },
  adaptiveAlerts: {
    type: [mongoose.Schema.Types.Mixed],
    default: []
  },
  adaptiveRevisionHistory: {
    type: [mongoose.Schema.Types.Mixed],
    default: []
  },
  packingChecklist: [PackingItemSchema],
  groupSnapshot: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  itineraryVersion: {
    type: Number,
    default: 1
  },
  lastUpdatedAt: {
    type: Date,
    default: Date.now
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('Trip', TripSchema);

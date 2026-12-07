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
  destination: {
    type: String,
    required: [true, 'Destination is required'],
    trim: true
  },
  country: {
    type: String,
    default: 'India'
  },
  coordinates: {
    lat: Number,
    lng: Number
  },
  startDate: {
    type: Date
  },
  endDate: {
    type: Date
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
  maxBudget: {
    type: Number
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
    min: Number,
    max: Number,
    perPerson: Number,
    isBudgetValidated: {
      type: Boolean,
      default: true
    },
    breakdown: {
      stay: String,
      food: String,
      activities: String,
      transport: String
    }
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
  packingChecklist: [PackingItemSchema],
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

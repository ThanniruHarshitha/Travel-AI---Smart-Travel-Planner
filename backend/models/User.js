const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    trim: true,
    lowercase: true,
    match: [/^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/, 'Please provide a valid email']
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters']
  },
  preferredLanguage: {
    type: String,
    enum: ['en', 'hi', 'te'],
    default: 'en'
  },
  defaultCurrency: {
    type: String,
    enum: ['INR', 'USD'],
    default: 'INR'
  },
  travelPreferences: {
    preferredTier: { type: String, enum: ['budget', 'moderate', 'luxury'], default: 'moderate' },
    pace: { type: String, enum: ['relaxed', 'balanced', 'active'], default: 'balanced' }
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('User', UserSchema);

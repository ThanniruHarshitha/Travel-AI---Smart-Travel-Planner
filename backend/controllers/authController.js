const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// @desc    Register new user
// @route   POST /api/auth/register
// @access  Public
const registerUser = async (req, res) => {
  try {
    const { name, email, password, confirmPassword } = req.body;

    // Backend validations
    if (!name || !email || !password || !confirmPassword) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    // Check email regex
    const emailRegex = /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: 'Please provide a valid email address' });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({ message: 'Passwords do not match' });
    }

    // Check if user exists
    const userExists = await User.findOne({ email });
    if (userExists) {
      return res.status(400).json({ message: 'User already exists with this email' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
    });

    if (user) {
      const token = jwt.sign(
        { id: user._id },
        process.env.JWT_SECRET,
        { expiresIn: '30d' }
      );

      res.status(201).json({
        message: 'Registration successful!',
        token,
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
        },
      });
    } else {
      res.status(400).json({ message: 'Invalid user data' });
    }
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Server error during registration' });
  }
};

// @desc    Authenticate user & get token
// @route   POST /api/auth/login
// @access  Public
const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    // Find user
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    // Check password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    // Generate JWT
    const token = jwt.sign(
      { id: user._id },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during login' });
  }
};

// @desc    Get current user profile
// @route   GET /api/auth/me
// @access  Private
const getUserProfile = async (req, res) => {
  try {
    // req.user was populated by protect middleware
    res.json(req.user);
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ message: 'Server error during profile retrieval' });
  }
};

// @desc    Update authenticated user profile & preferences
// @route   PUT /api/auth/profile
// @access  Private
const updateUserProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { name, preferredLanguage, defaultCurrency, travelPreferences } = req.body || {};

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
        return res.status(400).json({ message: 'Display name must be 1 to 80 characters.' });
      }
      user.name = name.trim();
    }

    if (preferredLanguage !== undefined) {
      if (!['en', 'hi', 'te'].includes(preferredLanguage)) {
        return res.status(400).json({ message: 'Preferred language must be en, hi, or te.' });
      }
      user.preferredLanguage = preferredLanguage;
    }

    if (defaultCurrency !== undefined) {
      if (!['INR', 'USD'].includes(defaultCurrency)) {
        return res.status(400).json({ message: 'Default currency must be INR or USD.' });
      }
      user.defaultCurrency = defaultCurrency;
    }

    if (travelPreferences !== undefined) {
      if (!travelPreferences || typeof travelPreferences !== 'object' || Array.isArray(travelPreferences)) {
        return res.status(400).json({ message: 'Invalid travelPreferences payload.' });
      }
      const nextPrefs = {
        preferredTier: user.travelPreferences?.preferredTier || 'moderate',
        pace: user.travelPreferences?.pace || 'balanced'
      };
      if (travelPreferences.preferredTier !== undefined) {
        if (!['budget', 'moderate', 'luxury'].includes(travelPreferences.preferredTier)) {
          return res.status(400).json({ message: 'Invalid preferredTier.' });
        }
        nextPrefs.preferredTier = travelPreferences.preferredTier;
      }
      if (travelPreferences.pace !== undefined) {
        if (!['relaxed', 'balanced', 'active'].includes(travelPreferences.pace)) {
          return res.status(400).json({ message: 'Invalid pace.' });
        }
        nextPrefs.pace = travelPreferences.pace;
      }
      user.travelPreferences = nextPrefs;
    }

    const saved = await user.save();
    return res.status(200).json({
      success: true,
      user: {
        _id: saved._id,
        name: saved.name,
        email: saved.email,
        preferredLanguage: saved.preferredLanguage,
        defaultCurrency: saved.defaultCurrency,
        travelPreferences: saved.travelPreferences
      }
    });
  } catch (error) {
    console.error('Update profile error:', error);
    return res.status(500).json({ message: 'Server error during profile update' });
  }
};

module.exports = {
  registerUser,
  loginUser,
  getUserProfile,
  updateUserProfile,
};

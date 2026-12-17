const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const http = require('http');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const tripRoutes = require('./routes/tripRoutes');
const searchRoutes = require('./routes/searchRoutes');
const groupTripRoutes = require('./routes/groupTripRoutes');
const adaptiveRoutes = require('./routes/adaptiveRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const { attachGroupTripSockets } = require('./sockets/groupTripSocket');
const { startAdaptiveMonitor, stopAdaptiveMonitor } = require('./services/adaptiveMonitorService');
const { getWeather } = require('./controllers/tripController');

// Connect to Database
connectDB();

const app = express();

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const isOriginAllowed = (origin) =>
  !origin ||
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
  allowedOrigins.includes(origin);

// Middleware
app.use(cors({
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true
}));
app.use(express.json());

// Database connection check middleware
app.use((req, res, next) => {
  if (mongoose.connection.readyState !== 1 && req.path.startsWith('/api/')) {
    return res.status(503).json({
      message: 'Database connection is not established. Please verify that MongoDB is running and your MONGODB_URI in .env is correct.'
    });
  }
  next();
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/trips', tripRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/group-trips', groupTripRoutes);
app.use('/api/adaptive', adaptiveRoutes);
app.use('/api/notifications', notificationRoutes);
app.get('/api/weather', getWeather);

// Base route for API check
app.get('/', (req, res) => {
  res.send('TravelAI API is running...');
});

const PORT = process.env.PORT || 5000;
const server = http.createServer(app);
attachGroupTripSockets(server, isOriginAllowed);

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  if (process.env.NODE_ENV !== 'test') {
    startAdaptiveMonitor();
  }
});

const shutdown = () => {
  stopAdaptiveMonitor();
  server.close(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

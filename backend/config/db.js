const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(
      process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/travelai',
      {
        family: 4,                      // Force IPv4 to prevent ECONNRESET socket resets
        serverSelectionTimeoutMS: 10000, // 10s selection timeout for initial connect
        socketTimeoutMS: 45000,         // Keep sockets open for queries
        maxPoolSize: 10,                 // Maintain up to 10 socket connections
      }
    );
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}`);
    console.log('Server is running, but database features will be unavailable until MongoDB is connected.');
  }
};

module.exports = connectDB;
import mongoose from 'mongoose';

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let lastConnectionError = null;
let listenersRegistered = false;

/**
 * Registers Mongoose connection lifecycle listeners once so runtime status
 * changes (e.g., temporary drops or reconnects) are reflected in logs.
 */
const registerConnectionListeners = () => {
  if (listenersRegistered) {
    return;
  }

  mongoose.connection.on('connected', () => {
    lastConnectionError = null;
    console.log('MongoDB connected successfully.');
  });

  mongoose.connection.on('error', (err) => {
    lastConnectionError = err.message;
    console.error(`MongoDB connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected.');
  });

  listenersRegistered = true;
};

/**
 * Connects to MongoDB using MONGODB_URI without crashing the server on failure,
 * allowing health checks to report degraded database status transparently.
 */
export const connectDatabase = async () => {
  const mongoUri = process.env.MONGODB_URI?.trim();

  if (!mongoUri) {
    lastConnectionError = 'MONGODB_URI environment variable is not set.';
    console.warn('MongoDB URI not configured. Server running without database connection.');
    return false;
  }

  registerConnectionListeners();

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
    lastConnectionError = null;
    return true;
  } catch (err) {
    lastConnectionError = err.message;
    console.error(`Failed to connect to MongoDB: ${err.message}`);
    return false;
  }
};

/**
 * Returns the live Mongoose connection state for health reporting.
 */
export const getDatabaseStatus = () => {
  const configured = Boolean(process.env.MONGODB_URI?.trim());
  const readyState = mongoose.connection.readyState;

  return {
    configured,
    status: READY_STATE_LABELS[readyState] ?? 'unknown',
    readyState,
    ...(lastConnectionError ? { error: lastConnectionError } : {}),
  };
};

import mongoose from 'mongoose';
import { config } from './env';
import { logger, sanitizeConnectionUri } from '../utils/logger';

let cachedPromise: Promise<typeof mongoose> | null = null;

/**
 * Connect to MongoDB using Mongoose with production pooling & timeout settings.
 * Reuses active connections across invocations to prevent pool exhaustion.
 */
export async function connectDatabase(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  if (cachedPromise) {
    return cachedPromise;
  }

  const maxPoolSize = parseInt(process.env.MONGODB_MAX_POOL_SIZE || '20', 10);
  const minPoolSize = parseInt(process.env.MONGODB_MIN_POOL_SIZE || '2', 10);

  cachedPromise = mongoose
    .connect(config.mongodbUri, {
      maxPoolSize: Number.isFinite(maxPoolSize) ? maxPoolSize : 20,
      minPoolSize: Number.isFinite(minPoolSize) ? minPoolSize : 2,
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      autoIndex: !config.isProduction,
    })
    .then((conn) => {
      logger.info('MongoDB connected', {
        service: 'database',
        host: conn.connection.host,
        dbName: conn.connection.name,
      });
      return conn;
    })
    .catch((error) => {
      cachedPromise = null;
      logger.error('MongoDB connection failed', {
        service: 'database',
        errorType: error instanceof Error ? error.name : 'ConnectionError',
        uriHint: sanitizeConnectionUri(config.mongodbUri),
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    });

  return cachedPromise;
}

/**
 * Gracefully close the MongoDB connection.
 */
export async function disconnectDatabase(): Promise<void> {
  try {
    cachedPromise = null;
    await mongoose.disconnect();
    logger.info('MongoDB disconnected cleanly', { service: 'database' });
  } catch (error) {
    logger.error('MongoDB disconnect error', {
      service: 'database',
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

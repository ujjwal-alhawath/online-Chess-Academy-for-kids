import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { config } from '../config/env';
import { logger } from '../utils/logger';

export interface AppError extends Error {
  statusCode?: number;
  code?: number | string;
  type?: string;
}

export function errorHandler(
  err: AppError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  let statusCode = err.statusCode || 500;
  let safeMessage = err.message || 'Internal Server Error';
  let errorType = err.name || 'InternalError';

  // Handle oversized request payloads cleanly
  if (err.type === 'entity.too.large') {
    statusCode = 413;
    safeMessage = 'Request payload exceeds maximum allowed size.';
    errorType = 'PayloadTooLargeError';
  } else if (err instanceof ZodError) {
    statusCode = 400;
    safeMessage = err.issues[0]?.message || 'Validation error';
    errorType = 'ZodValidationError';
  } else if (err.name === 'CastError') {
    statusCode = 400;
    safeMessage = 'Invalid resource identifier format.';
    errorType = 'MongooseCastError';
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    safeMessage = config.isProduction
      ? 'Invalid input data.'
      : err.message || 'Invalid input data.';
    errorType = 'MongooseValidationError';
  } else if (err.code === 11000) {
    statusCode = 409;
    safeMessage = 'A record with those unique details already exists.';
    errorType = 'DuplicateKeyError';
  }

  logger.error(err.message || 'Unhandled request error', {
    service: 'chess-hero-error',
    requestId: req.requestId,
    method: req.method,
    route: req.originalUrl ? req.originalUrl.split('?')[0] : req.path,
    status: statusCode,
    errorType,
    ...(config.nodeEnv === 'development' && err.stack ? { stack: err.stack } : {}),
  });

  // Never leak stack traces, Mongo internals, or detailed 5xx errors in production
  const clientMessage =
    config.isProduction && statusCode >= 500
      ? 'Something went wrong.'
      : safeMessage;

  res.status(statusCode).json({
    success: false,
    message: clientMessage,
    ...(req.requestId ? { requestId: req.requestId } : {}),
    ...(config.nodeEnv === 'development' && err.stack ? { stack: err.stack } : {}),
  });
}

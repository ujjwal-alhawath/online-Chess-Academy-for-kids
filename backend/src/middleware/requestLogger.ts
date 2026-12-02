import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

function resolveRequestId(req: Request): string {
  const incoming = req.headers['x-request-id'];
  if (typeof incoming === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming)) {
    return incoming;
  }
  return crypto.randomUUID();
}

/**
 * Structured HTTP access logging with correlation requestId & timing metrics.
 * Never logs cookies, JWTs, credentials, or complete request bodies.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const requestId = resolveRequestId(req);
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const status = res.statusCode;
    const route = req.originalUrl ? req.originalUrl.split('?')[0] : req.path;

    const payload = {
      service: 'chess-hero-http',
      requestId,
      method: req.method,
      route,
      status,
      durationMs: Number(durationMs.toFixed(2)),
    };

    if (status >= 500) {
      logger.error('HTTP request error', payload);
    } else if (status >= 400) {
      logger.warn('HTTP request rejected', payload);
    } else if (route !== '/api/health/live') {
      logger.info('HTTP request completed', payload);
    }
  });

  next();
}

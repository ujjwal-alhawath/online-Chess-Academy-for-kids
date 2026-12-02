import { CorsOptions } from 'cors';
import { config } from './env';

/**
 * Shared explicit CORS origin validator for Express HTTP & Socket.IO.
 * Rejects wildcard origins when credentials are enabled.
 */
export function isOriginAllowed(origin: string | undefined): boolean {
  // Non-browser clients (curl, server health probes, mobile native) omit Origin
  if (!origin) return true;

  const normalized = origin.trim().replace(/\/+$/, '');
  if (config.corsOrigins.includes(normalized)) {
    return true;
  }

  // Localhost wildcard allowed strictly outside production (or explicit smoke override)
  if (!config.isProduction || config.allowHttpLocalhost) {
    if (
      normalized.startsWith('http://localhost:') ||
      normalized.startsWith('http://127.0.0.1:')
    ) {
      return true;
    }
  }

  return false;
}

export function createCorsError(): Error & { statusCode?: number } {
  const err = new Error('Origin not allowed by CORS policy') as Error & { statusCode?: number };
  err.statusCode = 403;
  return err;
}

export const httpCorsOptions: CorsOptions = {
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    return callback(createCorsError());
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
  exposedHeaders: ['X-Request-Id'],
  maxAge: 600,
};

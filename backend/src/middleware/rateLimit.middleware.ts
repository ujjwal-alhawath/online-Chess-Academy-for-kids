import rateLimit from 'express-rate-limit';
import { config } from '../config/env';

function resolvePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = raw ? parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Authentication brute-force rate limiter (register, login, parent-link attempts).
 * Strict in production (default 20 / 15m), generous in dev/test suites.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: resolvePositiveInt(
    process.env.AUTH_RATE_LIMIT_MAX,
    config.isProduction ? 20 : 120
  ),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts from this IP, please try again later.',
  },
});

/**
 * Interactive chess gameplay & puzzle move rate limiter.
 * Generous enough to never disrupt blitz chess or multi-move puzzle sessions.
 */
export const gameplayRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: resolvePositiveInt(
    process.env.GAMEPLAY_RATE_LIMIT_MAX,
    config.isProduction ? 180 : 500
  ),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many gameplay requests too quickly. Please slow down briefly.',
  },
});

/**
 * Public/catalog read rate limiter protecting list and discovery routes.
 */
export const publicReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: resolvePositiveInt(
    process.env.PUBLIC_RATE_LIMIT_MAX,
    config.isProduction ? 240 : 600
  ),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Rate limit exceeded. Please retry shortly.',
  },
});

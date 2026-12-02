import dotenv from 'dotenv';
import path from 'path';

// Load .env only outside production so deployment env vars are never masked by local dev files
if ((process.env.NODE_ENV || 'development') !== 'production') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

export const KNOWN_INSECURE_SECRETS = new Set<string>([
  'dev_jwt_secret_phase3_default_key',
  'prod_jwt_secret_fallback_key_at_least_32_chars_long_2026',
  'your_jwt_secret_key_minimum_32_characters_long_for_security',
  'dev_internal_ml_secret_phase12_chess_hero_2026',
  'change-me-in-production',
]);

export interface ProductionConfigValidationResult {
  valid: boolean;
  missing: string[];
  weak: string[];
  errors: string[];
}

export function parseAllowedOrigins(frontendUrl?: string, extraOrigins?: string): string[] {
  const rawList: string[] = [];
  if (frontendUrl && frontendUrl.trim()) {
    rawList.push(frontendUrl.trim());
  }
  if (extraOrigins && extraOrigins.trim()) {
    for (const item of extraOrigins.split(',')) {
      if (item.trim()) rawList.push(item.trim());
    }
  }

  const normalized = new Set<string>();
  for (const origin of rawList) {
    normalized.add(origin.replace(/\/+$/, ''));
  }
  return Array.from(normalized);
}

/**
 * Pure validator used at startup and in Phase 13 security tests to verify
 * that critical production secrets and URLs are present without printing secrets.
 */
export function validateProductionConfig(
  env: NodeJS.ProcessEnv = process.env
): ProductionConfigValidationResult {
  const missing: string[] = [];
  const weak: string[] = [];
  const errors: string[] = [];

  const jwt = (env.JWT_SECRET || '').trim();
  const mongo = (env.MONGODB_URI || '').trim();
  const frontend = (env.FRONTEND_URL || '').trim();
  const mlSecret = (env.ML_INTERNAL_SECRET || '').trim();

  if (!mongo) {
    missing.push('MONGODB_URI');
    errors.push('MONGODB_URI is required in production');
  } else if (!mongo.startsWith('mongodb://') && !mongo.startsWith('mongodb+srv://')) {
    weak.push('MONGODB_URI');
    errors.push('MONGODB_URI must use mongodb:// or mongodb+srv:// scheme');
  }

  if (!jwt) {
    missing.push('JWT_SECRET');
    errors.push('JWT_SECRET is required in production');
  } else if (jwt.length < 32 || KNOWN_INSECURE_SECRETS.has(jwt)) {
    weak.push('JWT_SECRET');
    errors.push('JWT_SECRET must be >= 32 chars and not match known default strings');
  }

  if (!frontend) {
    missing.push('FRONTEND_URL');
    errors.push('FRONTEND_URL is required in production for strict CORS and redirects');
  } else if (
    !frontend.startsWith('https://') &&
    env.ALLOW_HTTP_LOCALHOST !== 'true'
  ) {
    weak.push('FRONTEND_URL');
    errors.push('FRONTEND_URL must use https:// in production');
  }

  if (!mlSecret) {
    missing.push('ML_INTERNAL_SECRET');
    errors.push('ML_INTERNAL_SECRET is required in production');
  } else if (mlSecret.length < 24 || KNOWN_INSECURE_SECRETS.has(mlSecret)) {
    weak.push('ML_INTERNAL_SECRET');
    errors.push('ML_INTERNAL_SECRET must be >= 24 chars and not match development defaults');
  }

  return {
    valid: errors.length === 0,
    missing,
    weak,
    errors,
  };
}

export function assertProductionConfig(env: NodeJS.ProcessEnv = process.env): void {
  if ((env.NODE_ENV || 'development') !== 'production') {
    return;
  }
  const result = validateProductionConfig(env);
  if (!result.valid) {
    throw new Error(
      `[Security Config Fatal] Production configuration validation failed: ${result.errors.join('; ')}`
    );
  }
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

// Validate immediately on module initialization if running in production
if (isProduction) {
  assertProductionConfig(process.env);
}

export function normalizeServiceUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

export function resolveMlServiceUrl(): string {
  const raw = process.env.ML_SERVICE_URL || config.mlServiceUrl || 'http://127.0.0.1:8001';
  return normalizeServiceUrl(raw);
}

const frontendUrl =
  process.env.FRONTEND_URL || (!isProduction ? 'http://localhost:3000' : '');

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv,
  isProduction,
  mongodbUri:
    process.env.MONGODB_URI || (!isProduction ? 'mongodb://127.0.0.1:27017/chess_academy' : ''),
  frontendUrl,
  corsOrigins: parseAllowedOrigins(frontendUrl, process.env.CORS_ORIGINS),
  allowHttpLocalhost: process.env.ALLOW_HTTP_LOCALHOST === 'true',
  jwtSecret:
    process.env.JWT_SECRET || (!isProduction ? 'dev_jwt_secret_phase3_default_key' : ''),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieName: process.env.COOKIE_NAME || 'chess_academy_token',
  mlServiceUrl: normalizeServiceUrl(process.env.ML_SERVICE_URL || 'http://127.0.0.1:8001'),
  mlInternalSecret:
    process.env.ML_INTERNAL_SECRET ||
    (!isProduction ? 'dev_internal_ml_secret_phase12_chess_hero_2026' : ''),
  logLevel: (process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug')).toLowerCase(),
};

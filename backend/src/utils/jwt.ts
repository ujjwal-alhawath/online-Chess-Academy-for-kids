import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { CookieOptions } from 'express';
import { config } from '../config/env';
import { AuthJwtPayload } from '../types/auth.types';

/**
 * Generate a signed JWT for the authenticated user.
 */
export function generateToken(payload: AuthJwtPayload): string {
  // @ts-expect-error jsonwebtoken types mismatch on SignOptions expiresIn string
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

/**
 * Verify and decode an authentication JWT.
 * Throws on expiration or invalid signature.
 */
export function verifyToken(token: string): AuthJwtPayload {
  return jwt.verify(token, config.jwtSecret) as AuthJwtPayload;
}

/**
 * Generate a cryptographically secure random 8-character parent linking code.
 */
export function generateParentLinkCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function isSecureCookieEnvironment(): boolean {
  if (config.allowHttpLocalhost || process.env.ALLOW_HTTP_LOCALHOST === 'true') {
    return false;
  }
  const activeEnv = process.env.NODE_ENV || config.nodeEnv;
  return (
    activeEnv === 'production' ||
    Boolean(process.env.VERCEL) ||
    Boolean(process.env.VERCEL_ENV)
  );
}

/**
 * Return secure HTTP-only cookie options.
 * Enforces Secure + SameSite=None + Partitioned in HTTPS production deployments.
 */
export function getAuthCookieOptions(): CookieOptions {
  const isSecure = isSecureCookieEnvironment();
  return {
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
    ...(isSecure ? { partitioned: true } : {}),
  } as CookieOptions;
}

/**
 * Return cookie options for clearing authentication session on logout.
 */
export function getClearCookieOptions(): CookieOptions {
  const isSecure = isSecureCookieEnvironment();
  return {
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? 'none' : 'lax',
    path: '/',
    ...(isSecure ? { partitioned: true } : {}),
  } as CookieOptions;
}

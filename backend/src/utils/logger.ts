import { config } from '../config/env';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|cookie|authorization|parentlinkcode|jwt|apikey/i;

export function sanitizeConnectionUri(uri: string): string {
  return uri.replace(/(mongodb(?:\+srv)?:\/\/)([^:@]+):([^@]+)@/gi, '$1***:***@');
}

export function redactSensitiveFields(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;

  if (typeof value === 'string') {
    return sanitizeConnectionUri(value);
  }

  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactSensitiveFields(item, depth + 1));
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSensitiveFields(val, depth + 1);
      }
    }
    return out;
  }

  return value;
}

function getConfiguredRank(): number {
  const configured = (config.logLevel || 'info') as LogLevel;
  return LEVEL_RANK[configured] ?? LEVEL_RANK.info;
}

function writeLog(level: LogLevel, message: string, context: Record<string, unknown> = {}): void {
  if (LEVEL_RANK[level] < getConfiguredRank()) {
    return;
  }

  const sanitizedContext = redactSensitiveFields(context) as Record<string, unknown>;
  const record = {
    timestamp: new Date().toISOString(),
    level: level.toUpperCase(),
    service: sanitizedContext.service || 'chess-hero-api',
    message,
    ...sanitizedContext,
  };

  const formatted = JSON.stringify(record);
  if (level === 'error') {
    console.error(formatted);
  } else if (level === 'warn') {
    console.warn(formatted);
  } else {
    console.log(formatted);
  }
}

export const logger = {
  debug: (msg: string, ctx?: Record<string, unknown>) => writeLog('debug', msg, ctx),
  info: (msg: string, ctx?: Record<string, unknown>) => writeLog('info', msg, ctx),
  warn: (msg: string, ctx?: Record<string, unknown>) => writeLog('warn', msg, ctx),
  error: (msg: string, ctx?: Record<string, unknown>) => writeLog('error', msg, ctx),
};

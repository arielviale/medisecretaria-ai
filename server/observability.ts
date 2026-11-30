import crypto from 'node:crypto';
import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from './security.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'authorization',
  'cookie',
  'secret',
  'mfasecret',
  'jwtsecret',
  'apikey',
  'dataencryptionkey'
]);

function redactValue(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(redactValue);

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactValue(v);
    }
  }
  return out;
}

function writeLog(level: 'info' | 'warn' | 'error', message: string, meta?: Record<string, unknown>) {
  if (process.env.NODE_ENV === 'test') return;
  const payload = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(meta ? (redactValue(meta) as Record<string, unknown>) : {})
  };
  const line = JSON.stringify(payload);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logInfo = (msg: string, meta?: Record<string, unknown>) => writeLog('info', msg, meta);
export const logWarn = (msg: string, meta?: Record<string, unknown>) => writeLog('warn', msg, meta);
export const logError = (msg: string, meta?: Record<string, unknown>) => writeLog('error', msg, meta);

export class MetricsCollector {
  private totalRequests = 0;
  private errors4xx = 0;
  private errors5xx = 0;
  private latenciesMs: number[] = [];

  record(statusCode: number, durationMs: number) {
    this.totalRequests += 1;
    if (statusCode >= 400 && statusCode < 500) this.errors4xx += 1;
    if (statusCode >= 500) this.errors5xx += 1;

    this.latenciesMs.push(Math.round(durationMs * 100) / 100);
    if (this.latenciesMs.length > 500) {
      this.latenciesMs.shift();
    }
  }

  private percentile(p: number): number {
    if (this.latenciesMs.length === 0) return 0;
    const sorted = [...this.latenciesMs].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx];
  }

  snapshot() {
    return {
      uptimeSeconds: Math.floor(process.uptime()),
      totalRequests: this.totalRequests,
      errors4xx: this.errors4xx,
      errors5xx: this.errors5xx,
      latencyP50Ms: this.percentile(50),
      latencyP95Ms: this.percentile(95)
    };
  }
}

export function observabilityMiddleware(metrics: MetricsCollector) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const requestId = (req.headers['x-request-id'] as string) || crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const start = performance.now();
    res.on('finish', () => {
      const durationMs = performance.now() - start;
      metrics.record(res.statusCode, durationMs);
      if (req.url.startsWith('/api')) {
        logInfo('http_request', {
          requestId,
          method: req.method,
          path: req.url.split('?')[0],
          status: res.statusCode,
          durationMs: Math.round(durationMs * 100) / 100,
          clinicId: req.authUser?.clinicId
        });
      }
    });

    next();
  };
}

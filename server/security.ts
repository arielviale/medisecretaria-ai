import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { UserRole } from '../src/types/index.js';

export const SESSION_COOKIE_NAME = 'medi_session';
export const CSRF_COOKIE_NAME = 'medi_csrf';

export interface JwtPayload {
  jti: string;
  sub: string;
  clinicId: string;
  email: string;
  name: string;
  role: UserRole;
  licenseNumber?: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: JwtPayload;
  rawBody?: Buffer;
  requestId?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = (storedHash || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export function hashOpaqueToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

export function signJwt(
  payload: Omit<JwtPayload, 'iat' | 'exp'>,
  secret: string,
  ttlSeconds: number
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds
  };

  const headerEncoded = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const bodyEncoded = toBase64Url(JSON.stringify(fullPayload));
  const signingInput = `${headerEncoded}.${bodyEncoded}`;

  const sig = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest();

  return `${signingInput}.${toBase64Url(sig)}`;
}

export function verifyJwt(token: string, secret: string): JwtPayload | null {
  const parts = (token || '').split('.');
  if (parts.length !== 3 || !secret) return null;

  const [headerB64, bodyB64, sigB64] = parts;
  if (!headerB64 || !bodyB64 || !sigB64) return null;

  try {
    const signingInput = `${headerB64}.${bodyB64}`;
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(signingInput)
      .digest();
    const providedSig = fromBase64Url(sigB64);

    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const decoded = JSON.parse(fromBase64Url(bodyB64).toString('utf-8')) as JwtPayload;
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof decoded.exp !== 'number' ||
      decoded.exp <= now ||
      !decoded.jti ||
      !decoded.clinicId ||
      !decoded.sub
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;

  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function extractAuthToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || null;
  return { token: cookieToken, viaCookie: Boolean(cookieToken) };
}

export function setAuthCookies(
  res: Response,
  jwtToken: string,
  csrfToken: string,
  ttlSeconds: number
) {
  const isProd = process.env.NODE_ENV === 'production';
  const maxAge = Math.max(60, Math.floor(ttlSeconds));
  const securePart = isProd ? '; Secure' : '';

  res.setHeader('Set-Cookie', [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(jwtToken)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${securePart}`,
    `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; SameSite=Lax; Path=/; Max-Age=${maxAge}${securePart}`
  ]);
}

export function clearAuthCookies(res: Response) {
  const isProd = process.env.NODE_ENV === 'production';
  const securePart = isProd ? '; Secure' : '';

  res.setHeader('Set-Cookie', [
    `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${securePart}`,
    `${CSRF_COOKIE_NAME}=; SameSite=Lax; Path=/; Max-Age=0${securePart}`
  ]);
}

export function securityHeadersMiddleware(isProd: boolean) {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https://api.qrserver.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'"
    );
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  };
}

/**
 * Middleware CSRF Double-Submit Cookie para peticiones mutantes autenticadas por cookie.
 */
export function createCsrfMiddleware() {
  const unsafeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!unsafeMethods.has(req.method.toUpperCase())) {
      return next();
    }

    const { viaCookie } = extractAuthToken(req);
    if (!viaCookie) {
      // Clientes con Authorization: Bearer no están expuestos a CSRF de navegador
      return next();
    }

    const cookies = parseCookies(req.headers.cookie);
    const cookieCsrf = cookies[CSRF_COOKIE_NAME] || '';
    const headerCsrfRaw = req.headers['x-csrf-token'];
    const headerCsrf = Array.isArray(headerCsrfRaw) ? (headerCsrfRaw[0] || '') : (headerCsrfRaw || '');

    if (!cookieCsrf || !headerCsrf) {
      return res.status(403).json({ error: 'Token CSRF inválido o ausente.' });
    }

    try {
      const a = Buffer.from(cookieCsrf, 'utf8');
      const b = Buffer.from(headerCsrf, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).json({ error: 'Token CSRF inválido o ausente.' });
      }
      return next();
    } catch {
      return res.status(403).json({ error: 'Token CSRF inválido o ausente.' });
    }
  };
}

export function createAuthMiddleware(
  getSecret: () => string,
  validateSession: (jti: string, userId: string, clinicId: string) => Promise<boolean>
) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { token } = extractAuthToken(req);
      if (!token) {
        return res.status(401).json({ error: 'Autenticación requerida o sesión expirada.' });
      }
      const payload = verifyJwt(token, getSecret());
      if (!payload) {
        return res.status(401).json({ error: 'Autenticación requerida o sesión expirada.' });
      }

      const active = await validateSession(payload.jti, payload.sub, payload.clinicId);
      if (!active) {
        return res.status(401).json({ error: 'Sesión revocada o usuario desactivado.' });
      }

      req.authUser = payload;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      return res.status(403).json({ error: 'No tenés permisos suficientes para esta operación.' });
    }
    return next();
  };
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const windowStart = now - options.windowMs;

    const recent = (hits.get(key) || []).filter(ts => ts > windowStart);
    if (recent.length >= options.maxRequests) {
      const oldest = recent[0];
      const retrySeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retrySeconds));
      return res.status(429).json({
        error: 'Demasiadas solicitudes. Intentá nuevamente en unos minutos.'
      });
    }

    recent.push(now);
    hits.set(key, recent);
    return next();
  };
}

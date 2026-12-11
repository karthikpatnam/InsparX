import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthPayload {
  userId: string;
  phone?: string;
  email?: string;
  role?: 'worker' | 'admin' | 'partner';
  scope?: 'api' | 'sse';
}

export interface AuthenticatedRequest extends Request {
  user?: AuthPayload;
}

const DEV_JWT_FALLBACK = 'insparx-dev-secret-change-in-production-32chars';
const DUMMY_SCRYPT_SALT = '00112233445566778899aabbccddeeff';
let warnedVercelFallback = false;

export function validateJwtConfig(): void {
  if (process.env.NODE_ENV === 'production') {
    const secret = process.env.JWT_SECRET?.trim() || '';
    if (secret && secret.length < 32) {
      throw new Error(
        'FATAL: JWT_SECRET must be set and at least 32 characters long when NODE_ENV=production.'
      );
    }
    if (!secret) {
      if (process.env.VERCEL) {
        if (!warnedVercelFallback) {
          warnedVercelFallback = true;
          console.warn(
            '[Auth] JWT_SECRET not set in Vercel environment; using derived deployment fallback secret.'
          );
        }
        return;
      }
      throw new Error(
        'FATAL: JWT_SECRET must be set and at least 32 characters long when NODE_ENV=production.'
      );
    }
  }
}

export function getJwtSecret(): string {
  validateJwtConfig();
  const explicit = process.env.JWT_SECRET?.trim();
  if (explicit) return explicit;
  if (process.env.VERCEL) {
    const seed =
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
      process.env.VERCEL_PROJECT_ID?.trim() ||
      DEV_JWT_FALLBACK;
    return crypto.createHash('sha256').update(`insparx-vercel:${seed}`).digest('hex');
  }
  return DEV_JWT_FALLBACK;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

/**
 * Constant-time mitigation for login when an email does not exist,
 * ensuring response latency matches real scrypt verification.
 */
export function runDummyPasswordCheck(password: string): void {
  crypto.scryptSync(password, DUMMY_SCRYPT_SALT, 64);
}

export function signAuthToken(payload: AuthPayload): string {
  return jwt.sign({ ...payload, scope: 'api' }, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: '7d',
  });
}

export function signStreamToken(payload: Omit<AuthPayload, 'scope'>): string {
  return jwt.sign({ ...payload, scope: 'sse' }, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: '2m',
  });
}

export function verifyAuthToken(token: string): AuthPayload {
  return jwt.verify(token, getJwtSecret(), {
    algorithms: ['HS256'],
  }) as AuthPayload;
}

export function authenticateJWT(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ success: false, message: 'Authentication required. Missing Bearer token.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ success: false, message: 'Invalid authorization header.' });
    return;
  }

  try {
    const decoded = verifyAuthToken(token);
    if (decoded.scope === 'sse') {
      res.status(401).json({ success: false, message: 'Scoped stream token cannot access API endpoints.' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({
      success: false,
      message: 'Session expired or invalid token.',
    });
  }
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ success: false, message: 'Admin privileges required.' });
    return;
  }
  next();
}

export function requirePartner(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || (req.user.role !== 'partner' && req.user.role !== 'admin')) {
    res.status(403).json({ success: false, message: 'Partner privileges required.' });
    return;
  }
  next();
}

import crypto from 'crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { createSupabaseAuthClient, getSupabaseClient, isSupabaseConnected } from '../config/db.js';
import {
  authenticateJWT,
  AuthenticatedRequest,
  hashPassword,
  runDummyPasswordCheck,
  signAuthToken,
  signStreamToken,
  verifyPassword,
} from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { UserRecord } from '../models/schemas.js';
import { dataStore } from '../services/dataStore.js';

const router = Router();

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.RATE_LIMIT_DISABLED === 'true',
  message: { success: false, message: 'Too many authentication attempts. Please try again later.' },
});

const otpRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.RATE_LIMIT_DISABLED === 'true',
  message: { success: false, message: 'Too many OTP requests. Please wait before trying again.' },
});

const OTP_TTL_MS = 2 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

interface OtpEntry {
  code: string;
  expiresAt: number;
  attempts: number;
}

const otpStore = new Map<string, OtpEntry>();

export function clearOtpStoreForTests(): void {
  otpStore.clear();
}

export function toPublicUser(user: UserRecord) {
  const { passwordHash: _removed, ...rest } = user;
  return rest;
}

function timingSafeOtpMatch(expected: string, actual: string): boolean {
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(actual, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

const registerSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
    .regex(/[0-9]/, 'Password must contain at least one number.'),
  name: z.string().trim().max(120).optional().default(''),
  phone: z
    .string()
    .optional()
    .default('')
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v === '' || v.length === 10, 'Phone number must be 10 digits if provided.'),
  referralCode: z.string().trim().max(32).optional(),
  deviceFingerprint: z.string().trim().max(120).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Email and password are required.').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Email and password are required.'),
});

const otpSendSchema = z.object({
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v.length === 10, 'Please enter a valid 10-digit phone number.'),
});

const otpVerifySchema = z.object({
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v.length === 10, 'Invalid phone number or 6-digit OTP.'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Invalid phone number or 6-digit OTP.'),
});

router.post('/register', authRateLimiter, validateBody(registerSchema), async (req, res) => {
  try {
    const { email, password, name, phone, referralCode, deviceFingerprint } = req.body as z.infer<typeof registerSchema>;
    const headerFp = typeof req.headers['x-device-fingerprint'] === 'string'
      ? req.headers['x-device-fingerprint'].trim().slice(0, 120)
      : undefined;
    const resolvedFp = deviceFingerprint || headerFp;
    const clientIp = req.ip || undefined;

    const existing = await dataStore.findUserByEmail(email);
    if (existing) {
      res.status(409).json({ success: false, message: 'An account with this email already exists.' });
      return;
    }

    let supabaseUserId: string | undefined;
    let authProvider: UserRecord['authProvider'] = 'email';

    if (isSupabaseConnected()) {
      try {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { name, phone },
        });
        if (error) {
          if (error.message.toLowerCase().includes('already')) {
            res.status(409).json({ success: false, message: 'An account with this email already exists.' });
            return;
          }
          console.warn('[Auth] Supabase admin.createUser warning:', error.message);
        } else if (data?.user?.id) {
          supabaseUserId = data.user.id;
          authProvider = 'supabase';
        }
      } catch (err) {
        console.warn('[Auth] Supabase Auth unavailable, using local credential hash:', (err as Error).message);
      }
    }

    let referredByUserId: string | undefined;
    if (referralCode) {
      const referrer = await dataStore.findUserByReferralCode(referralCode);
      if (
        referrer &&
        (!resolvedFp || !referrer.deviceFingerprint || referrer.deviceFingerprint !== resolvedFp) &&
        (!phone || !referrer.phone || referrer.phone !== phone)
      ) {
        referredByUserId = referrer.id;
      }
    }

    const user = await dataStore.createUser({
      id: supabaseUserId,
      email,
      phone,
      name,
      passwordHash: hashPassword(password),
      authProvider,
      deviceFingerprint: resolvedFp,
      lastIp: clientIp,
      referredByUserId,
    });

    const token = signAuthToken({
      userId: user.id,
      email: user.email,
      phone: user.phone,
      role: user.role || 'worker',
    });
    res.status(201).json({
      success: true,
      token,
      user: toPublicUser(user),
    });
  } catch (error) {
    console.error('[Auth] register error:', error);
    res.status(500).json({ success: false, message: 'Registration failed' });
  }
});

router.post('/login', authRateLimiter, validateBody(loginSchema), async (req, res) => {
  try {
    const { email, password } = req.body as z.infer<typeof loginSchema>;

    let user = await dataStore.findUserByEmail(email);
    let authenticatedViaSupabase = false;
    let supabaseUserId: string | undefined;
    let supabaseName = '';

    if (isSupabaseConnected()) {
      try {
        const authClient = createSupabaseAuthClient();
        const { data, error } = await authClient.auth.signInWithPassword({ email, password });
        if (!error && data?.user) {
          authenticatedViaSupabase = true;
          supabaseUserId = data.user.id;
          supabaseName = String(data.user.user_metadata?.name || '');
        }
      } catch (err) {
        console.warn('[Auth] Supabase signInWithPassword error:', (err as Error).message);
      }
    }

    if (authenticatedViaSupabase) {
      if (!user) {
        user = await dataStore.createUser({
          id: supabaseUserId,
          email,
          name: supabaseName,
          passwordHash: hashPassword(password),
          authProvider: 'supabase',
        });
      }
    } else {
      if (!user || !user.passwordHash) {
        runDummyPasswordCheck(password);
        res.status(401).json({ success: false, message: 'Invalid email or password.' });
        return;
      }
      if (!verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ success: false, message: 'Invalid email or password.' });
        return;
      }
    }

    const token = signAuthToken({
      userId: user.id,
      email: user.email,
      phone: user.phone,
      role: user.role || 'worker',
    });
    res.json({
      success: true,
      token,
      user: toPublicUser(user),
    });
  } catch (error) {
    console.error('[Auth] login error:', error);
    res.status(500).json({ success: false, message: 'Login failed' });
  }
});

router.post('/otp/send', otpRateLimiter, validateBody(otpSendSchema), (req, res) => {
  const { phone } = req.body as z.infer<typeof otpSendSchema>;

  const code = String(crypto.randomInt(100000, 1000000));
  otpStore.set(phone, { code, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    console.log(`[Auth] OTP for +91 ${phone}: ${code}`);
  }

  res.json({
    success: true,
    message: 'OTP sent successfully',
    demoOtp: isProd ? undefined : code,
  });
});

router.post('/otp/verify', otpRateLimiter, validateBody(otpVerifySchema), async (req, res) => {
  try {
    const { phone, otp } = req.body as z.infer<typeof otpVerifySchema>;

    const record = otpStore.get(phone);
    const allowDemoBypass =
      process.env.NODE_ENV !== 'production' && process.env.DEMO_OTP_BYPASS !== 'false';
    const isDevOverride = allowDemoBypass && timingSafeOtpMatch('123456', otp);

    if (!isDevOverride) {
      if (!record || record.expiresAt < Date.now()) {
        if (record) otpStore.delete(phone);
        res.status(401).json({ success: false, message: 'Invalid or expired OTP.' });
        return;
      }

      if (record.attempts >= MAX_OTP_ATTEMPTS) {
        otpStore.delete(phone);
        res.status(401).json({ success: false, message: 'Too many failed OTP attempts. Please request a new code.' });
        return;
      }

      if (!timingSafeOtpMatch(record.code, otp)) {
        record.attempts += 1;
        if (record.attempts >= MAX_OTP_ATTEMPTS) {
          otpStore.delete(phone);
          res.status(401).json({
            success: false,
            message: 'Too many failed OTP attempts. Please request a new code.',
          });
          return;
        }
        res.status(401).json({
          success: false,
          message: `Invalid OTP. ${MAX_OTP_ATTEMPTS - record.attempts} attempt(s) remaining.`,
        });
        return;
      }
    }

    otpStore.delete(phone);

    let user = await dataStore.findUserByPhone(phone);
    if (!user) {
      user = await dataStore.createUser({ phone, authProvider: 'otp' });
    }

    const token = signAuthToken({
      userId: user.id,
      phone: user.phone,
      email: user.email,
      role: user.role || 'worker',
    });
    res.json({
      success: true,
      token,
      user: toPublicUser(user),
    });
  } catch (error) {
    console.error('[Auth] OTP verify failed:', error);
    res.status(500).json({ success: false, message: 'Authentication error' });
  }
});

router.post('/stream-token', authenticateJWT, (req: AuthenticatedRequest, res) => {
  const token = signStreamToken({
    userId: req.user!.userId,
    email: req.user!.email,
    phone: req.user!.phone,
    role: req.user!.role || 'worker',
  });
  res.json({
    success: true,
    token,
    expiresInSeconds: 120,
  });
});

router.post('/logout', authenticateJWT, (_req, res) => {
  res.json({ success: true, message: 'Logged out successfully' });
});

router.get('/me', authenticateJWT, async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    const policy = await dataStore.getPolicyByUserId(user.id);
    res.json({
      success: true,
      user: toPublicUser(user),
      policy,
    });
  } catch (error) {
    console.error('[Auth] /me error:', error);
    res.status(500).json({ success: false, message: 'Failed to load session' });
  }
});

export default router;

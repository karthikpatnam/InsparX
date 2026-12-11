import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../server.js';
import { clearOtpStoreForTests } from '../server/routes/auth.js';
import { resetLocalStoreCache } from '../server/services/dataStore.js';

let tmpDir: string;
let app: Express;

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'insparx-login-auth-'));
  process.env.INSPARX_DATA_DIR = tmpDir;
  process.env.NODE_ENV = 'test';
  process.env.LIVE_WEATHER = 'false';
  process.env.RATE_LIMIT_DISABLED = 'true';
  resetLocalStoreCache();
  app = await createApp({ withFrontend: false });
});

beforeEach(() => {
  clearOtpStoreForTests();
  vi.restoreAllMocks();
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Auth & Vercel Serverless Login Verification', () => {
  it('GET /api/auth/config returns public config without secrets', async () => {
    const res = await request(app).get('/api/auth/config');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect('googleClientId' in res.body).toBe(true);
  });

  it('Verifies seeded Worker, Admin, and Partner logins and /api/auth/me', async () => {
    const accounts = [
      { email: 'demo.worker@insparx.in', password: 'Demo@1234', role: 'worker' },
      { email: 'admin@insparx.in', password: 'Admin@1234', role: 'admin' },
      { email: 'partner@insparx.in', password: 'Partner@1234', role: 'partner' },
    ];

    for (const acc of accounts) {
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: acc.email, password: acc.password });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.success).toBe(true);
      expect(typeof loginRes.body.token).toBe('string');
      expect(loginRes.body.user.role).toBe(acc.role);

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${loginRes.body.token}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.user.email).toBe(acc.email);
    }
  });

  it('Verifies stateless otpToken across cold serverless instances', async () => {
    const sendRes = await request(app)
      .post('/api/auth/otp/send')
      .send({ phone: '9876543210' });
    expect(sendRes.status).toBe(200);
    expect(sendRes.body.demoOtp).toMatch(/^\d{6}$/);
    expect(typeof sendRes.body.otpToken).toBe('string');

    // Simulate a different serverless instance with empty in-memory otpStore
    clearOtpStoreForTests();

    const verifyRes = await request(app)
      .post('/api/auth/otp/verify')
      .send({
        phone: '9876543210',
        otp: sendRes.body.demoOtp,
        otpToken: sendRes.body.otpToken,
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(typeof verifyRes.body.token).toBe('string');
    expect(verifyRes.body.user.phone).toBe('9876543210');
  });

  it('Verifies Google credential login via /api/auth/google', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          email: 'google.rider@gmail.com',
          email_verified: 'true',
          name: 'Google Rider',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'header.payload.signature' });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user.email).toBe('google.rider@gmail.com');
    expect(res.body.user.name).toBe('Google Rider');
    expect(typeof res.body.token).toBe('string');
  });

  it('api/index.ts serverless handler serves /api/health without 404', async () => {
    const { default: handler } = await import('../api/index.js');
    const res = await request(handler as unknown as Express).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});

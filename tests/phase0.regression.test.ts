import fs from 'fs';
import os from 'os';
import path from 'path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../server.js';
import { validateJwtConfig } from '../server/middleware/auth.js';
import { clearOtpStoreForTests } from '../server/routes/auth.js';
import { dataStore, resetLocalStoreCache } from '../server/services/dataStore.js';
import { createOrRefreshPolicyForUser } from '../server/services/riskEngine.js';
import { clearWeatherCache, setSimulatedEvent } from '../server/services/weatherService.js';

let tmpDir: string;
let app: Express;

async function registerAndOnboardWorker(
  email: string,
  city = 'Mumbai',
  overrides: Record<string, unknown> = {}
) {
  const regRes = await request(app).post('/api/auth/register').send({
    email,
    password: 'Password1',
    name: 'Test Worker',
  });
  expect(regRes.status).toBe(201);
  const token = regRes.body.token as string;
  const userId = regRes.body.user.id as string;

  const onboardRes = await request(app)
    .post('/api/profile/register')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: 'Test Worker',
      city,
      platform: 'Swiggy',
      workType: 'Full-Time',
      workingHours: 8,
      dailyEarnings: 800,
      locationPermission: true,
      notificationOptIn: true,
      ...overrides,
    });
  expect(onboardRes.status).toBe(200);

  return { token, userId, policy: onboardRes.body.policy };
}

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'insparx-phase0-'));
  process.env.INSPARX_DATA_DIR = tmpDir;
  process.env.NODE_ENV = 'test';
  process.env.LIVE_WEATHER = 'false';
  process.env.RATE_LIMIT_DISABLED = 'true';
  resetLocalStoreCache();
  app = await createApp({ withFrontend: false });
});

beforeEach(() => {
  clearWeatherCache();
  clearOtpStoreForTests();
  process.env.NODE_ENV = 'test';
  process.env.LIVE_WEATHER = 'false';
  process.env.RATE_LIMIT_DISABLED = 'true';
  delete process.env.DEMO_OTP_BYPASS;
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Phase 0 Regression Suite', () => {
  it('1. Rejects client-supplied amountValue and ZERO_TOUCH triggerSource with 400, computes server amount, caps hours & coverage', async () => {
    const { token } = await registerAndOnboardWorker('fraud1@insparx.in', 'Mumbai');

    const exploit1 = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Fake Giant Claim',
        category: 'WEATHER',
        triggerSource: 'ZERO_TOUCH',
        disruptionHours: 2,
      });
    expect(exploit1.status).toBe(400);

    const exploit2 = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Fake Amount Claim',
        category: 'WEATHER',
        amountValue: 9999999,
        disruptionHours: 2,
      });
    expect(exploit2.status).toBe(400);

    // Valid manual claim: dailyEarnings 800, workingHours 8 => 100/hr. Requesting 20 hrs caps to 8 hrs => 8*100*0.85 = 680
    const validRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Monsoon Heavy Downpour',
        category: 'WEATHER',
        disruptionHours: 20,
      });
    expect(validRes.status).toBe(201);
    expect(validRes.body.claim.triggerSource).toBe('MANUAL');
    expect(validRes.body.claim.disruptionHours).toBe(8);
    expect(validRes.body.claim.amountValue).toBe(680);

    // Select Zero-Deductible Express => ratio 1.0 => 8*100*1.0 = 800
    await request(app)
      .post('/api/policies/select')
      .set('Authorization', `Bearer ${token}`)
      .send({ tier: 'Shield Plus', addons: ['Zero-Deductible Express'] });

    const expressRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Express Rain Claim',
        category: 'WEATHER',
        disruptionHours: 8,
      });
    expect(expressRes.status).toBe(201);
    expect(expressRes.body.claim.amountValue).toBe(800);
  });

  it('1b. Enforces max 3 manual claims per rolling 7 days and blocks PAUSED / REVIEW policies', async () => {
    const { token, userId } = await registerAndOnboardWorker('limit1@insparx.in', 'Mumbai');

    for (let i = 1; i <= 3; i++) {
      const res = await request(app)
        .post('/api/claims')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: `Claim ${i}`, category: 'WEATHER', disruptionHours: 2 });
      expect(res.status).toBe(201);
    }

    const fourth = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Claim 4', category: 'WEATHER', disruptionHours: 2 });
    expect(fourth.status).toBe(400);
    expect(fourth.body.message).toMatch(/3 manual claims/i);

    // PAUSED policy blocks claims with 409
    const policy = await dataStore.getPolicyByUserId(userId);
    await dataStore.upsertPolicy({ ...policy!, status: 'PAUSED' });

    const pausedRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'While Paused', category: 'WEATHER', disruptionHours: 2 });
    expect(pausedRes.status).toBe(409);

    // REVIEW policy blocks claims with 409
    await dataStore.upsertPolicy({ ...policy!, status: 'REVIEW' });
    const reviewRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'While Review', category: 'WEATHER', disruptionHours: 2 });
    expect(reviewRes.status).toBe(409);
  });

  it('2. Enforces strict claim state machine for workers and admins (409 on invalid transitions)', async () => {
    const { token: workerToken } = await registerAndOnboardWorker('state1@insparx.in', 'Mumbai');
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@insparx.in', password: 'Admin@1234' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.token as string;

    const createRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ title: 'Storm disruption', category: 'WEATHER', disruptionHours: 2 });
    expect(createRes.status).toBe(201);
    const claimId = createRes.body.claim.id as string;

    // Payout on PENDING fails with 409 for both worker and admin
    const workerPayoutPending = await request(app)
      .post(`/api/claims/${claimId}/payout`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({});
    expect(workerPayoutPending.status).toBe(409);

    const adminPayoutPending = await request(app)
      .post(`/api/auth/admin/claims/${claimId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'PAYOUT' });
    expect(adminPayoutPending.status).toBe(409);

    // Process PENDING -> PROCESSING -> APPROVED
    const step1 = await request(app)
      .post(`/api/claims/${claimId}/process`)
      .set('Authorization', `Bearer ${workerToken}`);
    expect(step1.status).toBe(200);
    expect(step1.body.claim.status).toBe('PROCESSING');

    // Payout on PROCESSING fails with 409
    const adminPayoutProc = await request(app)
      .post(`/api/admin/claims/${claimId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'PAYOUT' });
    expect(adminPayoutProc.status).toBe(409);

    const step2 = await request(app)
      .post(`/api/claims/${claimId}/process`)
      .set('Authorization', `Bearer ${workerToken}`);
    expect(step2.status).toBe(200);
    expect(step2.body.claim.status).toBe('APPROVED');

    // Payout on APPROVED succeeds -> PAID
    const payoutOk = await request(app)
      .post(`/api/claims/${claimId}/payout`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({});
    expect(payoutOk.status).toBe(200);
    expect(payoutOk.body.claim.status).toBe('PAID');

    // Re-paying PAID returns 409
    const replayPayout = await request(app)
      .post(`/api/claims/${claimId}/payout`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({});
    expect(replayPayout.status).toBe(409);
  });

  it('3. Computes dynamic manual telemetry confidence and enforces auto-reject (<50), review queue, and ACCIDENT review', async () => {
    // Clear weather in Kurnool -> WEATHER claim has < 50 confidence -> auto-rejects on process
    const { token: kurnoolToken } = await registerAndOnboardWorker('kurnool@insparx.in', 'Kurnool');
    const clearClaimRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${kurnoolToken}`)
      .send({ title: 'Rain in dry city', category: 'WEATHER', disruptionHours: 2 });
    expect(clearClaimRes.status).toBe(201);
    expect(clearClaimRes.body.claim.telemetryConfidence).toBeLessThan(50);

    await request(app)
      .post(`/api/claims/${clearClaimRes.body.claim.id}/process`)
      .set('Authorization', `Bearer ${kurnoolToken}`);
    const rejectedRes = await request(app)
      .post(`/api/claims/${clearClaimRes.body.claim.id}/process`)
      .set('Authorization', `Bearer ${kurnoolToken}`);
    expect(rejectedRes.status).toBe(200);
    expect(rejectedRes.body.claim.status).toBe('REJECTED');

    // ACCIDENT always sets reviewRequired = true and cannot be auto-approved by worker
    const accidentRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${kurnoolToken}`)
      .send({ title: 'Minor skidding incident', category: 'ACCIDENT', disruptionHours: 2 });
    expect(accidentRes.status).toBe(201);
    expect(accidentRes.body.claim.reviewRequired).toBe(true);

    await request(app)
      .post(`/api/claims/${accidentRes.body.claim.id}/process`)
      .set('Authorization', `Bearer ${kurnoolToken}`);
    const blockWorkerApprove = await request(app)
      .post(`/api/claims/${accidentRes.body.claim.id}/process`)
      .set('Authorization', `Bearer ${kurnoolToken}`);
    expect(blockWorkerApprove.status).toBe(409);

    // High value (> 1500) even with high weather confidence goes to human review
    setSimulatedEvent('Mumbai', 'HEAVY_RAIN', 30);
    const { token: highEarnerToken } = await registerAndOnboardWorker('highval@insparx.in', 'Mumbai', {
      dailyEarnings: 3000,
      workingHours: 8,
    });
    const highClaimRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${highEarnerToken}`)
      .send({ title: 'Full day flood loss', category: 'WEATHER', disruptionHours: 8 });
    expect(highClaimRes.status).toBe(201);
    expect(highClaimRes.body.claim.amountValue).toBeGreaterThan(1500);
    expect(highClaimRes.body.claim.reviewRequired).toBe(true);
  });

  it('4. Enforces rate limits when RATE_LIMIT_DISABLED is not true', async () => {
    process.env.RATE_LIMIT_DISABLED = 'false';

    for (let i = 0; i < 10; i++) {
      const res = await request(app).post('/api/auth/otp/send').send({ phone: '9876500001' });
      expect(res.status).toBe(200);
    }

    const limited = await request(app).post('/api/auth/otp/send').send({ phone: '9876500001' });
    expect(limited.status).toBe(429);
  });

  it('5. Enforces OTP 5-attempt lockout and DEMO_OTP_BYPASS=false', async () => {
    process.env.DEMO_OTP_BYPASS = 'false';
    const sendRes = await request(app).post('/api/auth/otp/send').send({ phone: '9876511111' });
    expect(sendRes.status).toBe(200);
    expect(sendRes.body.demoOtp).toMatch(/^\d{6}$/);

    // 123456 bypass should fail when DEMO_OTP_BYPASS=false (unless actual generated code happened to be 123456)
    const wrongOtp = sendRes.body.demoOtp === '123456' ? '654321' : '123456';
    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post('/api/auth/otp/verify')
        .send({ phone: '9876511111', otp: wrongOtp });
      expect(res.status).toBe(401);
    }

    // Even real code is locked out after 5 attempts
    const lockedRes = await request(app)
      .post('/api/auth/otp/verify')
      .send({ phone: '9876511111', otp: sendRes.body.demoOtp });
    expect(lockedRes.status).toBe(401);
  });

  it('6 & 7. Enforces JWT_SECRET in production, pins HS256, sets helmet & 100kb limit & JSON error handler', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.JWT_SECRET;

    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'short-secret';
    expect(() => validateJwtConfig()).toThrow(/JWT_SECRET/);

    process.env.NODE_ENV = prevEnv;
    process.env.JWT_SECRET = prevSecret;

    // Unsigned / alg:none JWT is rejected without leaking jwt error details
    const badRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer eyJhbGciOiJub25lIn0.eyJ1c2VySWQiOiIxIn0.');
    expect(badRes.status).toBe(401);
    expect(badRes.body.error).toBeUndefined();

    // Helmet header present
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');

    // Malformed JSON returns 400 JSON
    const badJson = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad-json');
    expect(badJson.status).toBe(400);
    expect(badJson.body.success).toBe(false);

    // Payload > 100kb returns 413 JSON
    const hugeRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'x'.repeat(120 * 1024) });
    expect(hugeRes.status).toBe(413);

    // Verify HS256 token works
    const token = jwt.sign(
      { userId: 'nonexistent-user', role: 'worker' },
      process.env.JWT_SECRET || 'insparx-dev-secret-change-in-production-32chars',
      { algorithm: 'HS256' }
    );
    const meRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(404);
  });

  it('10 & 11. New users start with 0 fake claims; paidThisMonth counts current IST PAID only', async () => {
    const { token, userId } = await registerAndOnboardWorker('cleanuser@insparx.in', 'Mumbai');
    const claimsRes = await request(app)
      .get('/api/claims')
      .set('Authorization', `Bearer ${token}`);
    expect(claimsRes.status).toBe(200);
    expect(claimsRes.body.history).toHaveLength(0);
    expect(claimsRes.body.paidThisMonthValue).toBe(0);
    expect(claimsRes.body.paidTotalValue).toBe(0);
    expect(claimsRes.body.coverageRemaining).toBe(35000);

    // Insert an old-month PAID claim + an APPROVED claim + a current-month PAID claim
    const nowIso = new Date().toISOString();
    const lastYearIso = '2024-01-10T10:00:00.000Z';
    await dataStore.createClaim({
      id: 'old-paid-1',
      userId,
      claimNumber: 'CLM-100001',
      icon: 'CloudRain',
      title: 'Old Paid',
      category: 'WEATHER',
      triggerSource: 'MANUAL',
      status: 'PAID',
      detail: 'Settled long ago',
      amountValue: 1000,
      amount: '₹1,000',
      disruptionHours: 2,
      telemetryConfidence: 90,
      color: 'green',
      createdAt: lastYearIso,
      updatedAt: lastYearIso,
      paidAt: lastYearIso,
    });
    await dataStore.createClaim({
      id: 'approved-1',
      userId,
      claimNumber: 'CLM-100002',
      icon: 'CloudRain',
      title: 'Approved Not Paid',
      category: 'WEATHER',
      triggerSource: 'MANUAL',
      status: 'APPROVED',
      detail: 'Approved',
      amountValue: 500,
      amount: '₹500',
      disruptionHours: 2,
      telemetryConfidence: 90,
      color: 'green',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    await dataStore.createClaim({
      id: 'curr-paid-1',
      userId,
      claimNumber: 'CLM-100003',
      icon: 'CloudRain',
      title: 'Current Month Paid',
      category: 'WEATHER',
      triggerSource: 'MANUAL',
      status: 'PAID',
      detail: 'Paid now',
      amountValue: 400,
      amount: '₹400',
      disruptionHours: 2,
      telemetryConfidence: 90,
      color: 'green',
      createdAt: nowIso,
      updatedAt: nowIso,
      paidAt: nowIso,
    });

    const metricsRes = await request(app)
      .get('/api/claims')
      .set('Authorization', `Bearer ${token}`);
    expect(metricsRes.body.paidThisMonthValue).toBe(400);
    expect(metricsRes.body.paidTotalValue).toBe(1400);
    expect(metricsRes.body.coverageRemaining).toBe(35000 - (1000 + 500 + 400));
  });

  it('14. Reassessing policy preserves PAUSED status and marks older Active history as Adjusted', async () => {
    const { userId } = await registerAndOnboardWorker('pausedpol@insparx.in', 'Mumbai');
    const user = (await dataStore.findUserById(userId))!;
    const existing = (await dataStore.getPolicyByUserId(userId))!;
    const paused = await dataStore.upsertPolicy({ ...existing, status: 'PAUSED' });

    const { policy: refreshed } = await createOrRefreshPolicyForUser(user, paused.tier, paused.addons, paused);
    expect(refreshed.status).toBe('PAUSED');
    expect(refreshed.premiumHistory[0].status).toBe('Active');
    const olderEntries = refreshed.premiumHistory.slice(1);
    expect(olderEntries.some((h) => h.status === 'Active')).toBe(false);
    expect(olderEntries.some((h) => h.status === 'Adjusted')).toBe(true);
  });

  it('15. Zod validation returns 400 with issues[] and enforces password complexity', async () => {
    const weakPw = await request(app).post('/api/auth/register').send({
      email: 'weak@insparx.in',
      password: 'passwordonly',
    });
    expect(weakPw.status).toBe(400);
    expect(Array.isArray(weakPw.body.issues)).toBe(true);
    expect(weakPw.body.issues.length).toBeGreaterThan(0);

    const shortPw = await request(app).post('/api/auth/register').send({
      email: 'short@insparx.in',
      password: 'Abc12',
    });
    expect(shortPw.status).toBe(400);
    expect(Array.isArray(shortPw.body.issues)).toBe(true);
  });
});

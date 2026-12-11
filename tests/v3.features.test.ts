import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../server.js';
import { dataStore, resetLocalStoreCache } from '../server/services/dataStore.js';
import { evaluateExifFlags, extractExifMetadata } from '../server/services/evidenceService.js';
import { clearForecastCache, computeForecastProbabilities } from '../server/services/forecastService.js';
import { computeFraudScoreForClaim } from '../server/services/fraudService.js';
import { autoEndExpiredShifts } from '../server/services/shiftService.js';
import { DEFAULT_VERSIONED_RULES } from '../server/services/triggerRulesService.js';
import { getWalletBalance, recordWalletEntry } from '../server/services/walletService.js';
import { clearWeatherCache, setSimulatedEvent } from '../server/services/weatherService.js';

let tmpDir: string;
let uploadsDir: string;
let app: Express;

async function createOnboardedWorker(
  email: string,
  city = 'Mumbai',
  opts: Record<string, unknown> = {},
  headers: Record<string, string> = {}
) {
  const regReq = request(app).post('/api/auth/register');
  for (const [k, v] of Object.entries(headers)) regReq.set(k, v);
  const reg = await regReq.send({
    email,
    password: 'Password1',
    name: 'V3 Rider',
  });
  expect(reg.status).toBe(201);
  const token = reg.body.token as string;
  const userId = reg.body.user.id as string;

  const onboard = await request(app)
    .post('/api/profile/register')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: 'V3 Rider',
      city,
      platform: 'Swiggy',
      workType: 'Full-Time',
      workingHours: 8,
      dailyEarnings: 800,
      locationPermission: true,
      notificationOptIn: true,
      ...opts,
    });
  expect(onboard.status).toBe(200);
  return { token, userId, user: onboard.body.profile, policy: onboard.body.policy };
}

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'insparx-v3-'));
  uploadsDir = path.join(tmpDir, 'uploads');
  process.env.INSPARX_DATA_DIR = tmpDir;
  process.env.INSPARX_UPLOADS_DIR = uploadsDir;
  process.env.NODE_ENV = 'test';
  process.env.LIVE_WEATHER = 'false';
  process.env.RATE_LIMIT_DISABLED = 'true';
  delete process.env.GEMINI_API_KEY;
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  resetLocalStoreCache();
  app = await createApp({ withFrontend: false });
});

beforeEach(() => {
  clearWeatherCache();
  clearForecastCache();
  delete process.env.GEMINI_API_KEY;
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('InsparX v3 Feature Suite (P1, P2, P3)', () => {
  it('1. Shift Mode: trigger outside a shift pays nothing, hourly rates bill on shift end, and 14h shifts auto-end', async () => {
    const w = await createOnboardedWorker('shift1@insparx.in', 'Pune', {
      upiId: 'shift1@okaxis',
    });

    // Switch to Sanctuary Pro + hourly billing (₹2.4/hr)
    const polRes = await request(app)
      .post('/api/policies/select')
      .set('Authorization', `Bearer ${w.token}`)
      .send({ tier: 'Sanctuary Pro', addons: [], billingMode: 'hourly' });
    expect(polRes.status).toBe(200);
    expect(polRes.body.policy.billingMode).toBe('hourly');
    expect(polRes.body.policy.hourlyRate).toBe(2.4);

    // Trigger HEAVY_RAIN in Pune while OFF shift -> pays nothing
    setSimulatedEvent('Pune', 'HEAVY_RAIN', 30);
    const offShiftCheck = await request(app)
      .post('/api/claims/auto-check')
      .set('Authorization', `Bearer ${w.token}`);
    expect(offShiftCheck.status).toBe(200);
    expect(offShiftCheck.body.createdClaims).toHaveLength(0);
    expect(offShiftCheck.body.skipped.some((s: { reason: string }) => /shift/i.test(s.reason))).toBe(true);

    // Go ON shift -> trigger pays & credits wallet
    const startRes = await request(app)
      .post('/api/shifts/start')
      .set('Authorization', `Bearer ${w.token}`)
      .send({ city: 'Pune' });
    expect(startRes.status).toBe(200);
    expect(startRes.body.shift.status).toBe('ACTIVE');

    const onShiftCheck = await request(app)
      .post('/api/claims/auto-check')
      .set('Authorization', `Bearer ${w.token}`);
    expect(onShiftCheck.status).toBe(200);
    expect(onShiftCheck.body.createdClaims).toHaveLength(1);
    expect(onShiftCheck.body.createdClaims[0].status).toBe('PAID');

    // End shift -> hourly premium debited
    const endRes = await request(app)
      .post('/api/shifts/end')
      .set('Authorization', `Bearer ${w.token}`);
    expect(endRes.status).toBe(200);
    expect(endRes.body.shift.status).toBe('ENDED');
    expect(endRes.body.shift.minutes).toBeGreaterThanOrEqual(1);
    expect(endRes.body.shift.billedAmount).toBeGreaterThan(0);

    // 14-hour auto-end test
    const staleStart = new Date(Date.now() - 15 * 60 * 60 * 1000).toISOString();
    await dataStore.createShift({
      id: 'stale-shift-1',
      userId: w.userId,
      city: 'Pune',
      startTime: staleStart,
      status: 'ACTIVE',
      minutes: 0,
      createdAt: staleStart,
      updatedAt: staleStart,
    });
    const endedCount = await autoEndExpiredShifts(w.userId);
    expect(endedCount).toBe(1);
    const shifts = await dataStore.getShiftsByUserId(w.userId);
    const closed = shifts.find((s) => s.id === 'stale-shift-1');
    expect(closed?.status).toBe('AUTO_ENDED');
    expect(closed?.minutes).toBe(14 * 60);
  });

  it('2. Wallet & Ledger: balance always equals sum of entries, Monday billing skips PAUSED, AutoPay mandate & unpaid deduction work', async () => {
    const w = await createOnboardedWorker('wallet1@insparx.in', 'Mumbai', {
      upiId: 'wallet@okaxis',
    });

    await recordWalletEntry(w.userId, 'PREMIUM_DEBIT', 45, 'Week 1 premium');
    await recordWalletEntry(w.userId, 'PAYOUT_CREDIT', 255, 'Rain payout');
    await recordWalletEntry(w.userId, 'REFUND', 10, 'Promo refund');
    await recordWalletEntry(w.userId, 'REFERRAL_BONUS', 50, 'Referral credit');

    const walletRes = await request(app)
      .get('/api/wallet')
      .set('Authorization', `Bearer ${w.token}`);
    expect(walletRes.status).toBe(200);
    const entries = walletRes.body.entries as Array<{ amount: number }>;
    const sum = Number(entries.reduce((s, e) => s + e.amount, 0).toFixed(2));
    expect(walletRes.body.balance).toBe(sum);
    expect(walletRes.body.balance).toBe(270);

    // Filter by type
    const filtered = await request(app)
      .get('/api/wallet?type=PAYOUT_CREDIT')
      .set('Authorization', `Bearer ${w.token}`);
    expect(filtered.body.entries).toHaveLength(1);
    expect(filtered.body.entries[0].type).toBe('PAYOUT_CREDIT');

    // AutoPay mandate create -> pause -> revoke
    const m1 = await request(app)
      .post('/api/wallet/mandate')
      .set('Authorization', `Bearer ${w.token}`)
      .send({ action: 'create', upiId: 'wallet@okaxis' });
    expect(m1.body.mandate.status).toBe('ACTIVE');

    const m2 = await request(app)
      .post('/api/wallet/mandate')
      .set('Authorization', `Bearer ${w.token}`)
      .send({ action: 'pause' });
    expect(m2.body.mandate.status).toBe('PAUSED');

    // Enable deduct unpaid from payout -> weekly billing defers unpaid premium
    await request(app)
      .patch('/api/wallet/settings')
      .set('Authorization', `Bearer ${w.token}`)
      .send({ deductUnpaidFromPayout: true });

    const billRes = await request(app)
      .post('/api/wallet/simulate-weekly-billing')
      .set('Authorization', `Bearer ${w.token}`);
    expect(billRes.body.billingResult.status).toBe('DEFERRED');
    expect(billRes.body.unpaidPremiumBalance).toBeGreaterThan(0);

    // Paused policy skips billing
    const wPaused = await createOnboardedWorker('wallet_paused@insparx.in', 'Mumbai');
    await request(app).post('/api/policies/pause').set('Authorization', `Bearer ${wPaused.token}`);
    const pausedBill = await request(app)
      .post('/api/wallet/simulate-weekly-billing')
      .set('Authorization', `Bearer ${wPaused.token}`);
    expect(pausedBill.body.billingResult.status).toBe('SKIPPED_PAUSED');

    // Revoke mandate
    const m3 = await request(app)
      .post('/api/wallet/mandate')
      .set('Authorization', `Bearer ${w.token}`)
      .send({ action: 'revoke' });
    expect(m3.body.mandate.status).toBe('REVOKED');

    // Verify real ledger metrics in Admin analytics
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@insparx.in', password: 'Admin@1234' });
    const analytics = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);
    expect(analytics.status).toBe(200);
    expect(analytics.body.ledgerMetrics.premiumCollected).toBeGreaterThan(0);
    expect(analytics.body.ledgerMetrics.payoutsDisbursed).toBeGreaterThan(0);
  });

  it('3. Forecast Alerts: computes probabilities from mocked payload, triggers >=60% notification once/day, and handles missing VAPID', async () => {
    const policy = {
      id: 'p1',
      userId: 'u1',
      policyNumber: 'INSPX-1',
      tier: 'Shield Plus' as const,
      status: 'ACTIVE' as const,
      basePremium: 45,
      dynamicPremium: 45,
      coverageLimit: 35000,
      addons: [] as string[],
      riskScore: 30,
      riskTier: 'Low' as const,
      safetyIndex: 88,
      premiumReasoning: 'Test',
      premiumHistory: [],
      updatedAt: new Date().toISOString(),
    };

    const hourly = {
      time: Array.from({ length: 24 }, (_, i) => `2026-12-11T${String(i).padStart(2, '0')}:00:00Z`),
      precipitation: Array.from({ length: 24 }, (_, i) => (i === 14 ? 8.2 : 0.2)),
      temperature_2m: Array.from({ length: 24 }, () => 30),
      wind_speed_10m: Array.from({ length: 24 }, () => 18),
    };

    const result = computeForecastProbabilities(hourly, policy, DEFAULT_VERSIONED_RULES);
    const rainItem = result.items.find((i) => i.id === 'HEAVY_RAIN')!;
    expect(rainItem.probability).toBeGreaterThanOrEqual(70);
    expect(rainItem.suggestMonsoonRider).toBe(true);
    expect(rainItem.withMonsoonRiderProbability).toBeGreaterThan(rainItem.probability);

    // VAPID fallback endpoint
    const vapidRes = await request(app).get('/api/notifications/vapid-public-key');
    expect(vapidRes.status).toBe(200);
    expect(vapidRes.body.configured).toBe(false);

    // Forecast route sends >= 60% WEATHER notification at most once per day
    const w = await createOnboardedWorker('forecast@insparx.in', 'Delhi');
    const fc1 = await request(app)
      .get('/api/weather/forecast')
      .set('Authorization', `Bearer ${w.token}`);
    expect(fc1.status).toBe(200);
    expect(fc1.body.forecast.items.length).toBeGreaterThan(0);

    const notifs1 = await dataStore.getNotificationsByUserId(w.userId, 20);
    const weatherNotifs1 = notifs1.filter((n) => n.type === 'WEATHER');
    expect(weatherNotifs1.length).toBeGreaterThanOrEqual(1);

    // Calling again same day should not duplicate
    await request(app).get('/api/weather/forecast').set('Authorization', `Bearer ${w.token}`);
    const notifs2 = await dataStore.getNotificationsByUserId(w.userId, 20);
    const weatherNotifs2 = notifs2.filter((n) => n.type === 'WEATHER');
    expect(weatherNotifs2.length).toBe(weatherNotifs1.length);
  });

  it('4. Claim Evidence + AI Verification: EXIF flag logic, EXIF stripping, and fallback AI verification without Gemini', async () => {
    const cityCoords = { city: 'Mumbai', lat: 19.076, lon: 72.8777, zoneLabel: 'Mumbai' };
    const staleDate = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const nowIso = new Date().toISOString();

    // Stale (>24h) + far GPS (Delhi ~1150 km from Mumbai)
    const flags = evaluateExifFlags(staleDate, 28.6139, 77.209, nowIso, cityCoords);
    expect(flags).toContain('EXIF_STALE_TIMESTAMP');
    expect(flags).toContain('EXIF_GPS_MISMATCH');

    // Fresh + nearby GPS -> no flags
    const cleanFlags = evaluateExifFlags(nowIso, 19.1, 72.9, nowIso, cityCoords);
    expect(cleanFlags).toHaveLength(0);

    // Upload real JPEG generated with EXIF via sharp, verify EXIF stripped on disk & fallback AI runs
    const jpegWithExif = await sharp({
      create: { width: 40, height: 40, channels: 3, background: { r: 30, g: 120, b: 210 } },
    })
      .withMetadata({
        exif: {
          IFD0: { Make: 'TestCam' },
          IFD2: { DateTimeOriginal: '2020:01:01 10:00:00' },
        },
      })
      .jpeg()
      .toBuffer();

    const w = await createOnboardedWorker('evidence@insparx.in', 'Mumbai');
    const claimRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${w.token}`)
      .field('title', 'Flooded street in Andheri')
      .field('category', 'WEATHER')
      .field('disruptionHours', '2')
      .attach('photos', jpegWithExif, { filename: 'flood.jpg', contentType: 'image/jpeg' });

    expect(claimRes.status).toBe(201);
    const created = claimRes.body.claim;
    expect(created.evidencePhotos).toHaveLength(1);
    expect(created.evidencePhotos[0].flags).toContain('EXIF_STALE_TIMESTAMP');
    expect(created.reviewRequired).toBe(true);
    expect(created.aiVerification.source).toBe('heuristic');
    expect(created.aiVerification.hazardType).toBeTruthy();

    // Verify stored file on disk has EXIF stripped
    const savedRel = created.evidencePhotos[0].url.replace('/uploads/', '');
    const savedBuf = fs.readFileSync(path.join(uploadsDir, savedRel));
    const parsedAfterStrip = await extractExifMetadata(savedBuf);
    expect(parsedAfterStrip.exifTimestamp).toBeUndefined();
  });

  it('5. Fraud & Anomaly Scoring: >=70 on 4 claims in 2 days on dry days, forces review, and admin can freeze payouts', async () => {
    const w = await createOnboardedWorker('fraudv3@insparx.in', 'Kurnool');
    const user = (await dataStore.findUserById(w.userId))!;
    const now = new Date().toISOString();

    const priorClaims = [1, 2, 3].map((i) => ({
      id: `dry-${i}`,
      userId: w.userId,
      claimNumber: `CLM-DRY-${i}`,
      icon: 'CloudRain',
      title: `Dry Claim ${i}`,
      category: 'WEATHER' as const,
      triggerSource: 'MANUAL' as const,
      status: 'PENDING' as const,
      detail: 'Test',
      amountValue: 200,
      amount: '₹200',
      disruptionHours: 2,
      telemetryConfidence: 40,
      color: 'amber' as const,
      createdAt: now,
      updatedAt: now,
    }));

    const fraud = computeFraudScoreForClaim({
      user,
      claimCategory: 'WEATHER',
      allUserClaims: priorClaims,
      allClaims: priorClaims,
      allUsers: [user],
      weather: {
        city: 'Kurnool',
        zoneLabel: 'Kurnool',
        lat: 15.8,
        lon: 78.0,
        temperatureC: 32,
        apparentTemperatureC: 33,
        precipitationMmH: 0,
        weatherCode: 0,
        condition: 'Clear Sky',
        windSpeedKmh: 10,
        humidityPct: 40,
        visibilityKm: 10,
        usAqi: 70,
        pm25: 20,
        isDay: true,
        source: 'simulated',
        observedAt: now,
      },
    });

    expect(fraud.score).toBeGreaterThanOrEqual(70);
    expect(fraud.forceHumanReview).toBe(true);

    // Admin freeze payouts writes audit log and blocks payout
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@insparx.in', password: 'Admin@1234' });
    const adminToken = adminLogin.body.token as string;

    const freezeRes = await request(app)
      .post(`/api/admin/users/${w.userId}/freeze-payouts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ frozen: true, reason: 'Velocity anomaly' });
    expect(freezeRes.status).toBe(200);
    expect(freezeRes.body.user.payoutsFrozen).toBe(true);

    const logsRes = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(logsRes.body.logs.some((l: { action: string }) => l.action === 'FREEZE_PAYOUTS')).toBe(true);
  });

  it('6 & 7 & 8 & 9. Assistant (EN/HI/TE + confirmation card), Safe Rider Rewards, Referrals (no double-earn), and Nominee + Accident Cash', async () => {
    const referrer = await createOnboardedWorker(
      'referrer@insparx.in',
      'Mumbai',
      {
        behavioral: {
          avgDailyTrips: 20,
          nightShiftRatio: 10,
          safetyDrivingScore: 92,
          harshBrakingEvents: 1,
          zoneRiskLevel: 'Low',
          weatherExposureHours: 5,
        },
      },
      { 'X-Device-Fingerprint': 'dev-ref-1' }
    );

    const refInfo = await request(app)
      .get('/api/referrals')
      .set('Authorization', `Bearer ${referrer.token}`);
    expect(refInfo.status).toBe(200);
    const code = refInfo.body.referralCode as string;

    // Referred rider on a different device
    const referee = await createOnboardedWorker(
      'referee@insparx.in',
      'Mumbai',
      {},
      { 'X-Device-Fingerprint': 'dev-ref-2' }
    );

    // Self-referral blocked
    const selfRes = await request(app)
      .post('/api/referrals/apply')
      .set('Authorization', `Bearer ${referrer.token}`)
      .send({ referralCode: code });
    expect(selfRes.status).toBe(400);

    // Apply referral code
    const applyRes = await request(app)
      .post('/api/referrals/apply')
      .set('Authorization', `Bearer ${referee.token}`)
      .send({ referralCode: code });
    expect(applyRes.status).toBe(200);

    // First premium debit unlocks ₹50 for both
    await recordWalletEntry(referee.userId, 'PREMIUM_DEBIT', 45, 'First weekly premium');
    // Second debit must NOT award again
    await recordWalletEntry(referee.userId, 'PREMIUM_DEBIT', 45, 'Second weekly premium');

    const refBal = await getWalletBalance(referrer.userId);
    const eeBal = await getWalletBalance(referee.userId);
    expect(refBal).toBe(50);
    expect(eeBal).toBe(-40); // -45 - 45 + 50

    // Safe Rider Rewards: advance 4 qualifying weeks -> badge + ₹1 discount
    for (let i = 0; i < 4; i++) {
      await request(app).post('/api/rewards/check-week').set('Authorization', `Bearer ${referrer.token}`);
    }
    await request(app)
      .post('/api/rewards/opt-in')
      .set('Authorization', `Bearer ${referrer.token}`)
      .send({ optIn: true });

    const rewRes = await request(app)
      .get('/api/rewards/status')
      .set('Authorization', `Bearer ${referrer.token}`);
    expect(rewRes.body.streakWeeks).toBeGreaterThanOrEqual(4);
    expect(rewRes.body.badges).toContain('4-Week Safe Streak');
    expect(rewRes.body.discountInr).toBeGreaterThanOrEqual(1);
    expect(rewRes.body.leaderboard[0].initials).toBe('V.R.');

    // Assistant: FAQ fallback in Hindi + confirmation card (never files automatically)
    const chatHi = await request(app)
      .post('/api/assistant/chat')
      .set('Authorization', `Bearer ${referrer.token}`)
      .send({ message: 'मेरा वॉलेट बैलेंस क्या है?', language: 'hi' });
    expect(chatHi.status).toBe(200);
    expect(chatHi.body.toolsCalled.some((t: { toolName: string }) => t.toolName === 'get_wallet')).toBe(true);

    const chatDraft = await request(app)
      .post('/api/assistant/chat')
      .set('Authorization', `Bearer ${referrer.token}`)
      .send({ message: 'Please file a rain claim for 3 hours', language: 'en' });
    expect(chatDraft.status).toBe(200);
    expect(chatDraft.body.pendingClaimDraft).toBeTruthy();

    // Nominee & Accident + Hospital Cash add-on (+₹9/wk)
    const nomRes = await request(app)
      .patch('/api/profile/nominee')
      .set('Authorization', `Bearer ${referrer.token}`)
      .send({ name: 'Anita Verma', relation: 'Spouse', phone: '9876500099' });
    expect(nomRes.status).toBe(200);
    expect(nomRes.body.nominee.name).toBe('Anita Verma');

    await request(app)
      .post('/api/policies/select')
      .set('Authorization', `Bearer ${referrer.token}`)
      .send({ tier: 'Shield Plus', addons: ['Accident & Hospital Cash'] });

    // Without document upload, Accident + Hospital Cash fails 400
    const noDocAcc = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${referrer.token}`)
      .send({ title: 'Road fall', category: 'ACCIDENT', disruptionHours: 2, hospitalDays: 2 });
    expect(noDocAcc.status).toBe(400);

    const pngBuf = await sharp({
      create: { width: 20, height: 20, channels: 3, background: { r: 200, g: 50, b: 50 } },
    })
      .png()
      .toBuffer();

    const accWithDoc = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${referrer.token}`)
      .field('title', 'Hospitalized after road fall')
      .field('category', 'ACCIDENT')
      .field('disruptionHours', '2')
      .field('hospitalDays', '3')
      .attach('photos', pngBuf, { filename: 'hospital.png', contentType: 'image/png' });
    expect(accWithDoc.status).toBe(201);
    expect(accWithDoc.body.claim.reviewRequired).toBe(true);
    expect(accWithDoc.body.claim.hospitalDays).toBe(3);
    // 2h * 100 * 0.85 = 170 + 3*500 = 1670
    expect(accWithDoc.body.claim.amountValue).toBe(1670);
  });

  it('10 & 11 & 12. Trigger Rules Admin (past claims unchanged), Public Transparency Log (no auth/no PII), and Partner CSV Portal', async () => {
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@insparx.in', password: 'Admin@1234' });
    const adminToken = adminLogin.body.token as string;

    // Worker goes on shift in Surat, triggers rain under v1 rule
    const w = await createOnboardedWorker('rules_worker@insparx.in', 'Surat');
    await request(app).post('/api/shifts/start').set('Authorization', `Bearer ${w.token}`).send({ city: 'Surat' });
    setSimulatedEvent('Surat', 'HEAVY_RAIN', 30);
    const check1 = await request(app).post('/api/claims/auto-check').set('Authorization', `Bearer ${w.token}`);
    expect(check1.body.createdClaims).toHaveLength(1);
    const pastClaimId = check1.body.createdClaims[0].id as string;
    const pastThreshold = check1.body.createdClaims[0].ruleSnapshot.threshold;
    expect(pastThreshold).toBe(7.5);

    // Admin updates HEAVY_RAIN threshold to 12.0 mm/h + dry run
    const rulesRes = await request(app)
      .get('/api/admin/trigger-rules')
      .set('Authorization', `Bearer ${adminToken}`);
    const updatedRules = rulesRes.body.activeVersion.rules.map((r: any) =>
      r.id === 'HEAVY_RAIN' ? { ...r, baseThreshold: 12 } : r
    );

    const dryRunRes = await request(app)
      .post('/api/admin/trigger-rules/dry-run')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ rules: updatedRules });
    expect(dryRunRes.status).toBe(200);
    expect(typeof dryRunRes.body.dryRun.simulatedWorkersPaid).toBe('number');

    const pubRes = await request(app)
      .post('/api/admin/trigger-rules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ rules: updatedRules, reason: 'Raise monsoon rain threshold' });
    expect(pubRes.status).toBe(201);
    expect(pubRes.body.activeVersion.version).toBeGreaterThan(1);

    // Past claim remains unaltered
    const pastClaimAfter = await dataStore.findClaimByIdOnly(pastClaimId);
    expect(pastClaimAfter?.ruleSnapshot?.threshold).toBe(7.5);

    // Public Transparency Log requires NO auth and exposes NO personal data
    const publicRes = await request(app).get('/api/public/triggers');
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.logs.length).toBeGreaterThanOrEqual(1);
    const serialized = JSON.stringify(publicRes.body.logs);
    expect(serialized).not.toContain('rules_worker@insparx.in');
    expect(serialized).not.toContain('userId');

    // Partner Portal: CSV bulk enrollment & aggregate-only overview
    const partnerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'partner@insparx.in', password: 'Partner@1234' });
    expect(partnerLogin.status).toBe(200);
    const partnerToken = partnerLogin.body.token as string;

    const csvPayload = [
      'name,phone,email,city,platform,tier,dailyEarnings',
      'Fleet Rider One,9800011122,fleet1@insparx.in,Mumbai,Swiggy,Shield Plus,900',
      'Fleet Rider Two,9800011133,fleet2@insparx.in,Mumbai,Zepto,Essential,800',
    ].join('\n');

    const enrollRes = await request(app)
      .post('/api/partner/enroll-csv')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ csv: csvPayload });
    expect(enrollRes.status).toBe(201);
    expect(enrollRes.body.enrolledCount).toBe(2);
    expect(enrollRes.body.totalPremiumPaid).toBeGreaterThan(0);

    const overviewRes = await request(app)
      .get('/api/partner/overview')
      .set('Authorization', `Bearer ${partnerToken}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.totalRiders).toBe(2);
    expect(overviewRes.body.claims).toBeUndefined();
  });
});

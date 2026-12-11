import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../server.js';
import * as authMiddleware from '../server/middleware/auth.js';
import { dataStore, resetLocalStoreCache } from '../server/services/dataStore.js';
import { clearWeatherCache, setSimulatedEvent } from '../server/services/weatherService.js';

let tmpDir: string;
let app: Express;

async function setupWorker(email: string, city = 'Mumbai') {
  const reg = await request(app).post('/api/auth/register').send({
    email,
    password: 'Password1',
    name: 'Matrix Worker',
  });
  const token = reg.body.token as string;
  const userId = reg.body.user.id as string;
  await request(app)
    .post('/api/profile/register')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: 'Matrix Worker',
      city,
      platform: 'Swiggy',
      workType: 'Full-Time',
      workingHours: 8,
      dailyEarnings: 800,
      locationPermission: true,
      notificationOptIn: true,
    });
  return { token, userId };
}

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'insparx-phase4-'));
  process.env.INSPARX_DATA_DIR = tmpDir;
  process.env.NODE_ENV = 'test';
  process.env.LIVE_WEATHER = 'false';
  process.env.RATE_LIMIT_DISABLED = 'true';
  resetLocalStoreCache();
  app = await createApp({ withFrontend: false });
});

beforeEach(() => {
  clearWeatherCache();
  vi.restoreAllMocks();
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Phase 4 Additional Backend Coverage', () => {
  it('Auth: user-enumeration dummy scrypt path runs when email does not exist and /me returns user + policy', async () => {
    const dummySpy = vi.spyOn(authMiddleware, 'runDummyPasswordCheck');
    const missing = await request(app)
      .post('/api/auth/login')
      .send({ email: 'does-not-exist@insparx.in', password: 'Password1' });
    expect(missing.status).toBe(401);
    expect(dummySpy).toHaveBeenCalledTimes(1);

    const { token } = await setupWorker('me_check@insparx.in');
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('me_check@insparx.in');
    expect(me.body.user.passwordHash).toBeUndefined();
    expect(me.body.policy.policyNumber).toMatch(/^INSPX-/);
  });

  it('Claims: coverage cap clamps new claim amount and blocks admin APPROVE when remaining coverage exceeded', async () => {
    const { token, userId } = await setupWorker('covcap@insparx.in', 'Mumbai');
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@insparx.in', password: 'Admin@1234' });
    const adminToken = adminLogin.body.token as string;

    const policy = (await dataStore.getPolicyByUserId(userId))!;
    await dataStore.upsertPolicy({ ...policy, coverageLimit: 400 });

    // 8h * (800/8) * 0.85 = 680 -> clamped to coverageRemaining = 400
    const c1 = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Rain Clamp', category: 'WEATHER', disruptionHours: 8 });
    expect(c1.status).toBe(201);
    expect(c1.body.claim.amountValue).toBe(400);

    // Second claim while first is still PENDING (so remaining is still 400)
    const c2 = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Second Rain', category: 'WEATHER', disruptionHours: 8 });
    expect(c2.status).toBe(201);

    // Admin approves c1 (uses all 400 coverage)
    const approve1 = await request(app)
      .post(`/api/admin/claims/${c1.body.claim.id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'APPROVE' });
    expect(approve1.status).toBe(200);

    // Admin approving c2 fails with 409 because coverage remaining is 0
    const approve2 = await request(app)
      .post(`/api/admin/claims/${c2.body.claim.id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'APPROVE' });
    expect(approve2.status).toBe(409);
  });

  it('Claims: full state transition matrix & notifications emitted for every claim lifecycle event', async () => {
    const { token, userId } = await setupWorker('statematrix@insparx.in', 'Mumbai');
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@insparx.in', password: 'Admin@1234' });
    const adminToken = adminLogin.body.token as string;

    setSimulatedEvent('Mumbai', 'HEAVY_RAIN', 30);

    // 1. Accident claim creates CLAIM notification, escalates, and admin can reject even after APPROVE
    const acc = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Slip on wet road', category: 'ACCIDENT', disruptionHours: 2 });
    const accId = acc.body.claim.id as string;

    // PENDING -> PROCESSING (escalated)
    const p1 = await request(app).post(`/api/claims/${accId}/process`).set('Authorization', `Bearer ${token}`);
    expect(p1.status).toBe(200);
    expect(p1.body.claim.status).toBe('PROCESSING');

    // Admin APPROVE -> APPROVED
    const admApprove = await request(app)
      .post(`/api/admin/claims/${accId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'APPROVE' });
    expect(admApprove.status).toBe(200);
    expect(admApprove.body.claim.status).toBe('APPROVED');

    // Admin REJECT from APPROVED -> REJECTED (allowed for admin only)
    const admRejectApproved = await request(app)
      .post(`/api/admin/claims/${accId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'REJECT', note: 'Duplicate doc' });
    expect(admRejectApproved.status).toBe(200);
    expect(admRejectApproved.body.claim.status).toBe('REJECTED');

    // Re-approving REJECTED -> 409
    const reApprove = await request(app)
      .post(`/api/admin/claims/${accId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'APPROVE' });
    expect(reApprove.status).toBe(409);

    // Processing REJECTED -> 409
    const procRejected = await request(app)
      .post(`/api/claims/${accId}/process`)
      .set('Authorization', `Bearer ${token}`);
    expect(procRejected.status).toBe(409);

    // Notifications recorded for claim created, escalated, approved, rejected
    const notifs = await dataStore.getNotificationsByUserId(userId, 20);
    const titles = notifs.map((n) => n.title);
    expect(titles.some((t) => t.includes('Queued for Review'))).toBe(true);
    expect(titles.some((t) => t.includes('Escalated'))).toBe(true);
    expect(titles.some((t) => t.includes('Approved'))).toBe(true);
    expect(titles.some((t) => t.includes('Rejected'))).toBe(true);
  });
});

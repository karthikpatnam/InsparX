import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../server.js';
import { dataStore, resetLocalStoreCache } from '../server/services/dataStore.js';
import { clearWeatherCache, getWeatherForCity, setSimulatedEvent } from '../server/services/weatherService.js';

let tmpDir: string;
let app: Express;

async function createWorker(email: string, city: string, opts: Record<string, unknown> = {}) {
  const reg = await request(app).post('/api/auth/register').send({
    email,
    password: 'Password1',
    name: 'Phase1 Worker',
  });
  expect(reg.status).toBe(201);
  const token = reg.body.token as string;
  const userId = reg.body.user.id as string;

  const onboard = await request(app)
    .post('/api/profile/register')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: 'Phase1 Worker',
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
  return { token, userId };
}

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'insparx-phase1-'));
  process.env.INSPARX_DATA_DIR = tmpDir;
  process.env.NODE_ENV = 'test';
  process.env.LIVE_WEATHER = 'false';
  process.env.RATE_LIMIT_DISABLED = 'true';
  resetLocalStoreCache();
  app = await createApp({ withFrontend: false });
});

beforeEach(() => {
  clearWeatherCache();
  process.env.LIVE_WEATHER = 'false';
  vi.restoreAllMocks();
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Phase 1 Backend Features', () => {
  it('WeatherService: parses Open-Meteo payload, caches for TTL, and falls back to simulation on error', async () => {
    process.env.LIVE_WEATHER = 'true';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('air-quality-api.open-meteo.com')) {
        return new Response(
          JSON.stringify({ current: { us_aqi: 142, pm2_5: 55.4 } }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          current: {
            interval: 900,
            temperature_2m: 31.5,
            apparent_temperature: 34.2,
            precipitation: 2.0,
            weather_code: 63,
            wind_speed_10m: 24.5,
            relative_humidity_2m: 84,
            visibility: 4500,
            is_day: 1,
          },
        }),
        { status: 200 }
      );
    });

    const first = await getWeatherForCity('Kurnool');
    expect(first.source).toBe('open-meteo');
    expect(first.precipitationMmH).toBe(8); // 2.0 * (3600 / 900)
    expect(first.visibilityKm).toBe(4.5);
    expect(first.usAqi).toBe(142);

    // Cached call should not hit fetch again
    const second = await getWeatherForCity('Kurnool');
    expect(second.observedAt).toBe(first.observedAt);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Clear cache and make fetch throw -> falls back cleanly to simulated
    clearWeatherCache();
    fetchSpy.mockRejectedValue(new Error('Network timeout'));
    const fallback = await getWeatherForCity('Kurnool');
    expect(fallback.source).toBe('simulated');
    expect(fallback.city).toBe('Kurnool');
  });

  it('Parametric Engine: fires thresholds, enforces Monsoon rider, tier gate, consent gate, idempotency, Sanctuary Pro auto-payout, and coverage cap', async () => {
    // Worker 1: Essential tier in Pune with no location consent
    const w1 = await createWorker('p1_essential@insparx.in', 'Pune', { locationPermission: false });
    await request(app)
      .post('/api/policies/select')
      .set('Authorization', `Bearer ${w1.token}`)
      .send({ tier: 'Essential', addons: [] });

    setSimulatedEvent('Pune', 'HEATWAVE', 30);
    // Essential tier cannot trigger HEATWAVE (requires Shield Plus) and has no location consent
    const check1 = await request(app)
      .post('/api/claims/auto-check')
      .set('Authorization', `Bearer ${w1.token}`);
    expect(check1.status).toBe(200);
    expect(check1.body.createdClaims).toHaveLength(0);
    const heatTrigger = check1.body.triggers.find((t: { id: string }) => t.id === 'HEATWAVE');
    expect(heatTrigger.firing).toBe(true);
    expect(heatTrigger.eligible).toBe(false);

    // Worker 2: Shield Plus with Monsoon Surge Cover in Jaipur -> rain 5.5 mm/h triggers only with rider (+1h = 4h)
    const w2 = await createWorker('p1_monsoon@insparx.in', 'Jaipur', {
      upiId: 'jaipur.rider@okaxis',
    });
    await request(app)
      .post('/api/policies/select')
      .set('Authorization', `Bearer ${w2.token}`)
      .send({ tier: 'Sanctuary Pro', addons: ['Monsoon Surge Cover'] });
    await request(app)
      .post('/api/shifts/start')
      .set('Authorization', `Bearer ${w2.token}`)
      .send({ city: 'Jaipur' });

    setSimulatedEvent('Jaipur', 'HEAVY_RAIN', 30);
    const check2 = await request(app)
      .post('/api/claims/auto-check')
      .set('Authorization', `Bearer ${w2.token}`);
    expect(check2.status).toBe(200);
    expect(check2.body.createdClaims).toHaveLength(1);
    const created = check2.body.createdClaims[0];
    expect(created.triggerSource).toBe('ZERO_TOUCH');
    // Sanctuary Pro + UPI ID -> immediately PAID, Monsoon rider adds +1h (3+1=4h) -> 4*100*0.85 = 340
    expect(created.status).toBe('PAID');
    expect(created.disruptionHours).toBe(4);
    expect(created.amountValue).toBe(340);
    expect(created.payoutMethod).toContain('ja•••@okaxis');
    expect(created.triggerEvidence.trigger).toBe('HEAVY_RAIN');

    // Idempotency: calling auto-check again on the same day creates 0 new claims
    const check2Again = await request(app)
      .post('/api/claims/auto-check')
      .set('Authorization', `Bearer ${w2.token}`);
    expect(check2Again.body.createdClaims).toHaveLength(0);

    // STORM & SEVERE_AQI also trigger when simulated
    setSimulatedEvent('Jaipur', 'STORM', 30);
    const checkStorm = await request(app)
      .post('/api/claims/auto-check')
      .set('Authorization', `Bearer ${w2.token}`);
    expect(checkStorm.body.createdClaims).toHaveLength(1);
    expect(checkStorm.body.createdClaims[0].triggerEvidence.trigger).toBe('STORM');

    // Exhaust coverage (340 + 255 = 595 used) -> cap to 595 so remaining is 0, then trigger skips
    const pol = (await dataStore.getPolicyByUserId(w2.userId))!;
    await dataStore.upsertPolicy({ ...pol, coverageLimit: 595 });
    setSimulatedEvent('Jaipur', 'SEVERE_AQI', 30);
    const exhausted = await request(app)
      .post('/api/claims/auto-check')
      .set('Authorization', `Bearer ${w2.token}`);
    expect(exhausted.body.createdClaims).toHaveLength(0);
  });

  it('Notifications & SSE: stream token scoping, invalid token rejection, and live SSE delivery', async () => {
    const w = await createWorker('sse_worker@insparx.in', 'Chennai');

    const streamTokenRes = await request(app)
      .post('/api/auth/stream-token')
      .set('Authorization', `Bearer ${w.token}`);
    expect(streamTokenRes.status).toBe(200);
    const streamToken = streamTokenRes.body.token as string;

    // Normal API endpoints must reject SSE stream tokens
    const apiWithStreamToken = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${streamToken}`);
    expect(apiWithStreamToken.status).toBe(401);

    // SSE endpoint must reject normal API JWT tokens and missing tokens
    const sseWithApiToken = await request(app).get(`/api/notifications/stream?token=${w.token}`);
    expect(sseWithApiToken.status).toBe(401);

    // Connect live HTTP SSE client and verify pushed notification event
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address() as { port: number };

    try {
      const receivedEvents: string[] = [];
      const sseConnected = new Promise<void>((resolve, reject) => {
        const req = http.get(
          `http://127.0.0.1:${address.port}/api/notifications/stream?token=${encodeURIComponent(streamToken)}`,
          (res) => {
            expect(res.statusCode).toBe(200);
            res.on('data', (chunk: Buffer) => {
              const text = chunk.toString('utf8');
              receivedEvents.push(text);
              if (text.includes('event: notification')) {
                req.destroy();
                resolve();
              }
            });
          }
        );
        req.on('error', (err) => {
          if (!receivedEvents.join('').includes('event: notification')) reject(err);
        });
      });

      // Trigger a policy pause which sends a POLICY notification over SSE
      await new Promise((r) => setTimeout(r, 80));
      const pauseRes = await request(app)
        .post('/api/policies/pause')
        .set('Authorization', `Bearer ${w.token}`);
      expect(pauseRes.status).toBe(200);
      expect(pauseRes.body.policy.status).toBe('PAUSED');

      await sseConnected;
      expect(receivedEvents.join('')).toContain('Policy Cover Paused');

      const listRes = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${w.token}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.unreadCount).toBeGreaterThanOrEqual(1);

      const readRes = await request(app)
        .post('/api/notifications/read')
        .set('Authorization', `Bearer ${w.token}`)
        .send({});
      expect(readRes.status).toBe(200);
      expect(readRes.body.unreadCount).toBe(0);
    } finally {
      server.close();
    }
  });

  it('Admin module: RBAC 403, analytics shape, CSV formula escaping, simulate-event city isolation, and audit logs', async () => {
    const worker = await createWorker('nonadmin@insparx.in', 'Hyderabad');
    const koWorker = await createWorker('kurnool_only@insparx.in', 'Kurnool');
    await request(app)
      .post('/api/shifts/start')
      .set('Authorization', `Bearer ${koWorker.token}`)
      .send({ city: 'Kurnool' });

    // Worker creates a claim with CSV formula injection title
    await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${worker.token}`)
      .send({ title: '=HYPERLINK("http://evil.com","Click")', category: 'TRAFFIC', disruptionHours: 2 });

    // Non-admin gets 403 on admin endpoints
    const nonAdminRes = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${worker.token}`);
    expect(nonAdminRes.status).toBe(403);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@insparx.in', password: 'Admin@1234' });
    const adminToken = adminLogin.body.token as string;

    // Simulate HEAVY_RAIN in Kurnool only
    const simRes = await request(app)
      .post('/api/admin/simulate-event')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ city: 'Kurnool', event: 'HEAVY_RAIN', minutes: 45 });
    expect(simRes.status).toBe(200);
    expect(simRes.body.sweepResult.claimsCreated.length).toBeGreaterThanOrEqual(1);
    for (const c of simRes.body.sweepResult.claimsCreated) {
      expect(c.userId).toBe(koWorker.userId);
    }

    const analyticsRes = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.claimsByStatus).toHaveProperty('PAID');
    expect(analyticsRes.body.claimsByCategory).toHaveProperty('WEATHER');
    expect(analyticsRes.body.riskTierDistribution).toHaveProperty('Low');
    expect(analyticsRes.body.dailySeries).toHaveLength(14);
    expect(typeof analyticsRes.body.weeklyPremiumPool).toBe('number');
    expect(typeof analyticsRes.body.lossRatio30d).toBe('number');
    expect(typeof analyticsRes.body.zeroTouchShare).toBe('number');

    const csvRes = await request(app)
      .get('/api/admin/claims.csv')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain(`"'=HYPERLINK`);

    const auditRes = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.logs.some((l: { action: string }) => l.action === 'SIMULATE_WEATHER_EVENT')).toBe(
      true
    );
  });
});

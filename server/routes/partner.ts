import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authenticateJWT, AuthenticatedRequest, hashPassword, requirePartner } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { dataStore, DEFAULT_BEHAVIORAL_INPUTS } from '../services/dataStore.js';
import { createOrRefreshPolicyForUser, PolicyTierConfig } from '../services/riskEngine.js';
import { recordWalletEntry, roundMoney } from '../services/walletService.js';

const router = Router();
router.use(authenticateJWT, requirePartner);

const enrollCsvSchema = z.object({
  csv: z.string().trim().min(5, 'CSV data is required.').max(150000),
});

function parseCsvRows(csv: string): Array<Record<string, string>> {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string) =>
    line.split(',').map((cell) => cell.trim().replace(/^"(.*)"$/, '$1').trim());

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  const rows: Array<Record<string, string>> = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = splitLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cells[idx] ?? '';
    });
    rows.push(row);
  }
  return rows;
}

router.get('/overview', async (req: AuthenticatedRequest, res) => {
  try {
    const partnerId = req.user!.userId;
    const isAdmin = req.user!.role === 'admin';

    const [allUsers, allPolicies, allClaims, batches] = await Promise.all([
      dataStore.getAllUsers(),
      dataStore.getAllPolicies(),
      dataStore.getAllClaims(),
      dataStore.getPartnerBatches(partnerId),
    ]);

    const riders = allUsers.filter((u) =>
      isAdmin ? Boolean(u.partnerId) : u.partnerId === partnerId
    );
    const riderIds = new Set(riders.map((r) => r.id));

    const riderPolicies = allPolicies.filter((p) => riderIds.has(p.userId));
    const riderClaims = allClaims.filter((c) => riderIds.has(c.userId));

    const activeCoverageCount = riderPolicies.filter((p) => p.status === 'ACTIVE').length;
    const totalCoverageLimit = riderPolicies.reduce((sum, p) => sum + p.coverageLimit, 0);
    const totalWeeklyPremium = riderPolicies.reduce((sum, p) => sum + p.dynamicPremium, 0);
    const paidClaims = riderClaims.filter((c) => c.status === 'PAID');
    const totalPayoutsDisbursed = paidClaims.reduce((sum, c) => sum + c.amountValue, 0);
    const totalPremiumPaidByPartner = batches.reduce((sum, b) => sum + b.totalPremiumPaid, 0);

    // Aggregate by city only — NO personal details or individual claim records exposed
    const cityMap = new Map<string, { city: string; riders: number; activePolicies: number; payoutsDisbursed: number }>();
    const riderCityById = new Map(riders.map((r) => [r.id, r.city || 'Mumbai']));

    for (const r of riders) {
      const c = r.city || 'Mumbai';
      if (!cityMap.has(c)) {
        cityMap.set(c, { city: c, riders: 0, activePolicies: 0, payoutsDisbursed: 0 });
      }
      cityMap.get(c)!.riders += 1;
    }
    for (const p of riderPolicies) {
      if (p.status !== 'ACTIVE') continue;
      const c = riderCityById.get(p.userId) || 'Mumbai';
      if (cityMap.has(c)) cityMap.get(c)!.activePolicies += 1;
    }
    for (const cl of paidClaims) {
      const c = riderCityById.get(cl.userId) || 'Mumbai';
      if (cityMap.has(c)) cityMap.get(c)!.payoutsDisbursed += cl.amountValue;
    }

    res.json({
      success: true,
      totalRiders: riders.length,
      activeCoverageCount,
      totalCoverageLimit,
      totalWeeklyPremium,
      totalPremiumPaidByPartner,
      aggregateClaimsCount: riderClaims.length,
      aggregatePaidClaimsCount: paidClaims.length,
      totalPayoutsDisbursed,
      cityBreakdown: Array.from(cityMap.values()),
      batches,
    });
  } catch (error) {
    console.error('[Partner] /overview error:', error);
    res.status(500).json({ success: false, message: 'Failed to load partner portal overview' });
  }
});

router.post('/enroll-csv', validateBody(enrollCsvSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const partnerId = req.user!.userId;
    const { csv } = req.body as z.infer<typeof enrollCsvSchema>;
    const rows = parseCsvRows(csv);

    if (rows.length === 0) {
      res.status(400).json({
        success: false,
        message: 'CSV must include header row (name,phone,email,city,platform,tier,dailyEarnings) and at least one rider row.',
      });
      return;
    }
    if (rows.length > 200) {
      res.status(400).json({ success: false, message: 'Maximum 200 riders per CSV batch.' });
      return;
    }

    const enrolled: Array<{ userId: string; name: string; city: string; tier: string; weeklyPremium: number }> = [];
    const skipped: Array<{ row: number; reason: string }> = [];
    let totalPremiumPaid = 0;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const name = (r.name || '').trim();
      const phone = (r.phone || '').replace(/\D/g, '').slice(-10);
      const email = (r.email || '').trim().toLowerCase() || undefined;
      const city = (r.city || 'Mumbai').trim();
      const platform = (r.platform || 'Swiggy').trim();
      const rawTier = (r.tier || 'Shield Plus').trim();
      const tier: PolicyTierConfig['tier'] =
        rawTier === 'Essential' || rawTier === 'Sanctuary Pro' ? rawTier : 'Shield Plus';
      const dailyEarnings = Math.max(200, Math.min(20000, Number(r.dailyearnings || r.daily_earnings || 900) || 900));

      if (!name) {
        skipped.push({ row: i + 2, reason: 'Missing rider name' });
        continue;
      }

      const existingByEmail = email ? await dataStore.findUserByEmail(email) : null;
      const existingByPhone = phone.length === 10 ? await dataStore.findUserByPhone(phone) : null;
      let user = existingByEmail || existingByPhone;

      if (!user) {
        user = await dataStore.createUser({
          name,
          phone,
          email,
          passwordHash: hashPassword(`Rider@${crypto.randomInt(1000, 9999)}`),
          role: 'worker',
          authProvider: email ? 'email' : 'otp',
          city,
          platform,
          workType: 'Full-Time',
          workingHours: 8,
          dailyEarnings,
          locationPermission: true,
          notificationOptIn: true,
          onboarded: true,
          partnerId,
          behavioral: { ...DEFAULT_BEHAVIORAL_INPUTS },
        });
      } else if (!user.partnerId) {
        user = (await dataStore.updateUser(user.id, { partnerId })) || user;
      }

      const existingPolicy = await dataStore.getPolicyByUserId(user.id);
      const { policy } = await createOrRefreshPolicyForUser(user, tier, existingPolicy?.addons || [], existingPolicy);
      const savedPolicy = await dataStore.upsertPolicy(policy);

      await recordWalletEntry(
        user.id,
        'PREMIUM_DEBIT',
        savedPolicy.dynamicPremium,
        `Partner-sponsored weekly premium (${savedPolicy.tier})`,
        `PARTNER-${partnerId.slice(0, 8)}`
      );

      totalPremiumPaid = roundMoney(totalPremiumPaid + savedPolicy.dynamicPremium);
      enrolled.push({
        userId: user.id,
        name: user.name,
        city: user.city,
        tier: savedPolicy.tier,
        weeklyPremium: savedPolicy.dynamicPremium,
      });
    }

    const batch = await dataStore.createPartnerBatch({
      id: crypto.randomUUID(),
      partnerUserId: partnerId,
      totalRiders: enrolled.length,
      totalPremiumPaid,
      riderUserIds: enrolled.map((e) => e.userId),
      createdAt: new Date().toISOString(),
    });

    res.status(201).json({
      success: true,
      batch,
      enrolledCount: enrolled.length,
      totalPremiumPaid,
      enrolled,
      skipped,
    });
  } catch (error) {
    console.error('[Partner] /enroll-csv error:', error);
    res.status(500).json({ success: false, message: 'Failed to process partner CSV enrollment' });
  }
});

export default router;

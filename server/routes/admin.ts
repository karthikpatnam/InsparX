import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { isMongoConnected, isSupabaseConnected } from '../config/db.js';
import { authenticateJWT, AuthenticatedRequest, requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { ClaimRecord } from '../models/schemas.js';
import {
  assertValidTransition,
  calculateCoverageRemaining,
  ClaimError,
  generatePayoutReference,
  maskUpiId,
} from '../services/claimService.js';
import { dataStore } from '../services/dataStore.js';
import { computeUserAggregateFraudScore } from '../services/fraudService.js';
import { getISTDateString, toISTDate } from '../services/istDate.js';
import { getLiveConnectionCount, notifyUser } from '../services/notificationService.js';
import {
  dryRunTriggerRules,
  getLastSweepResult,
  sweepAllCities,
  sweepCity,
} from '../services/parametricEngine.js';
import {
  getActiveTriggerRuleVersion,
  publishTriggerRuleVersion,
} from '../services/triggerRulesService.js';
import {
  computeLedgerMetrics,
  creditClaimPayoutToWallet,
  recordWalletEntry,
  simulateWeeklyBillingAll,
} from '../services/walletService.js';
import { getActiveSimulations, setSimulatedEvent } from '../services/weatherService.js';
import { toPublicUser } from './auth.js';

const router = Router();
router.use(authenticateJWT, requireAdmin);

const decisionSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'PAYOUT']),
  note: z.string().trim().max(300).optional(),
});

const simulateEventSchema = z.object({
  city: z.string().trim().min(1, 'City is required.').max(80),
  event: z.enum(['HEAVY_RAIN', 'HEATWAVE', 'SEVERE_AQI', 'STORM', 'CLEAR']),
  minutes: z.coerce.number().min(1).max(1440).default(60),
});

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

async function writeAuditLog(
  req: AuthenticatedRequest,
  action: string,
  targetType: string,
  targetId: string | undefined,
  summary: string,
  meta?: Record<string, unknown>
) {
  await dataStore.createAuditLog({
    id: crypto.randomUUID(),
    actorUserId: req.user!.userId,
    actorEmail: req.user?.email,
    action,
    targetType,
    targetId,
    summary,
    meta,
    createdAt: new Date().toISOString(),
  });
}

router.get('/overview', async (_req: AuthenticatedRequest, res) => {
  try {
    const [users, policies, claims] = await Promise.all([
      dataStore.getAllUsers(),
      dataStore.getAllPolicies(),
      dataStore.getAllClaims(),
    ]);

    const databaseMode = isSupabaseConnected()
      ? 'supabase'
      : isMongoConnected()
      ? 'mongodb'
      : 'local-json-fallback';

    const pendingClaimsCount = claims.filter((c) => c.status === 'PENDING' || c.status === 'PROCESSING').length;
    const reviewQueueCount = claims.filter(
      (c) => (c.status === 'PENDING' || c.status === 'PROCESSING') && c.reviewRequired
    ).length;
    const totalPaidOut = claims
      .filter((c) => c.status === 'PAID')
      .reduce((sum, c) => sum + c.amountValue, 0);

    res.json({
      success: true,
      databaseMode,
      totalUsers: users.length,
      onboardedUsers: users.filter((u) => u.onboarded).length,
      activePoliciesCount: policies.filter((p) => p.status === 'ACTIVE').length,
      pendingClaimsCount,
      reviewQueueCount,
      totalPaidOut,
      liveConnections: getLiveConnectionCount(),
      activeSimulations: getActiveSimulations(),
      lastSweepResult: getLastSweepResult(),
      users: users.map(toPublicUser),
      policies,
      claims,
    });
  } catch (error) {
    console.error('[Admin] /overview error:', error);
    res.status(500).json({ success: false, message: 'Failed to load admin overview' });
  }
});

router.get('/analytics', async (_req: AuthenticatedRequest, res) => {
  try {
    const [policies, claims, walletEntries] = await Promise.all([
      dataStore.getAllPolicies(),
      dataStore.getAllClaims(),
      dataStore.getAllWalletEntries(),
    ]);

    const claimsByStatus = {
      PENDING: 0,
      PROCESSING: 0,
      APPROVED: 0,
      PAID: 0,
      REJECTED: 0,
    };
    const claimsByCategory = {
      WEATHER: 0,
      TRAFFIC: 0,
      HEALTH: 0,
      ACCIDENT: 0,
    };

    for (const c of claims) {
      claimsByStatus[c.status] += 1;
      claimsByCategory[c.category] += 1;
    }

    const riskTierDistribution = {
      Low: 0,
      Moderate: 0,
      Elevated: 0,
      High: 0,
    };
    for (const p of policies) {
      riskTierDistribution[p.riskTier] += 1;
    }

    const nowMs = Date.now();
    const dailyMap = new Map<string, { date: string; label: string; claimsCount: number; payoutsAmount: number }>();
    const dayKeys: string[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(nowMs - i * 24 * 60 * 60 * 1000);
      const key = getISTDateString(d);
      const ist = toISTDate(d);
      const label = ist.toLocaleDateString('en-IN', {
        month: 'short',
        day: '2-digit',
        timeZone: 'UTC',
      });
      dayKeys.push(key);
      dailyMap.set(key, { date: key, label, claimsCount: 0, payoutsAmount: 0 });
    }

    for (const c of claims) {
      const createdKey = getISTDateString(c.createdAt);
      const dayEntry = dailyMap.get(createdKey);
      if (dayEntry) {
        dayEntry.claimsCount += 1;
      }
      if (c.status === 'PAID') {
        const paidKey = getISTDateString(c.paidAt || c.updatedAt);
        const paidEntry = dailyMap.get(paidKey);
        if (paidEntry) {
          paidEntry.payoutsAmount += c.amountValue;
        }
      }
    }

    const dailySeries = dayKeys.map((k) => dailyMap.get(k)!);

    const activePolicies = policies.filter((p) => p.status === 'ACTIVE');
    const weeklyPremiumPool = activePolicies.reduce((sum, p) => sum + p.dynamicPremium, 0);
    const averagePremium =
      policies.length > 0
        ? Math.round(policies.reduce((sum, p) => sum + p.dynamicPremium, 0) / policies.length)
        : 0;

    const thirtyDaysAgoMs = nowMs - 30 * 24 * 60 * 60 * 1000;
    const paidLast30Days = claims
      .filter((c) => {
        if (c.status !== 'PAID') return false;
        const ts = new Date(c.paidAt || c.updatedAt).getTime();
        return Number.isFinite(ts) && ts >= thirtyDaysAgoMs;
      })
      .reduce((sum, c) => sum + c.amountValue, 0);

    const monthlyPremiumEstimate = weeklyPremiumPool * (30 / 7);
    const lossRatio30d =
      monthlyPremiumEstimate > 0
        ? Number(((paidLast30Days / monthlyPremiumEstimate) * 100).toFixed(1))
        : 0;

    const zeroTouchCount = claims.filter((c) => c.triggerSource === 'ZERO_TOUCH').length;
    const zeroTouchShare = claims.length > 0 ? Math.round((zeroTouchCount / claims.length) * 100) : 0;
    const ledgerMetrics = computeLedgerMetrics(walletEntries);

    res.json({
      success: true,
      claimsByStatus,
      claimsByCategory,
      riskTierDistribution,
      dailySeries,
      weeklyPremiumPool,
      averagePremium,
      paidLast30Days,
      lossRatio30d,
      zeroTouchShare,
      ledgerMetrics,
    });
  } catch (error) {
    console.error('[Admin] /analytics error:', error);
    res.status(500).json({ success: false, message: 'Failed to load admin analytics' });
  }
});

router.get('/claims.csv', async (req: AuthenticatedRequest, res) => {
  try {
    const [claims, users] = await Promise.all([dataStore.getAllClaims(), dataStore.getAllUsers()]);
    const userById = new Map(users.map((u) => [u.id, u]));

    const header = [
      'Claim Number',
      'Worker Name',
      'Worker Email',
      'City',
      'Title',
      'Category',
      'Trigger Source',
      'Status',
      'Amount (INR)',
      'Disruption Hours',
      'Confidence %',
      'Review Required',
      'Payout Reference',
      'Created At',
    ];

    const rows = claims.map((c) => {
      const owner = userById.get(c.userId);
      return [
        c.claimNumber,
        owner?.name || 'Worker',
        owner?.email || owner?.phone || c.userId,
        owner?.city || '',
        c.title,
        c.category,
        c.triggerSource,
        c.status,
        c.amountValue,
        c.disruptionHours,
        c.telemetryConfidence,
        c.reviewRequired ? 'YES' : 'NO',
        c.payoutReference || '',
        c.createdAt,
      ]
        .map(escapeCsvCell)
        .join(',');
    });

    const csv = [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    await writeAuditLog(req, 'EXPORT_CLAIMS_CSV', 'claim', undefined, `Exported ${claims.length} claims to CSV.`);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="insparx-claims.csv"');
    res.send(csv);
  } catch (error) {
    console.error('[Admin] /claims.csv error:', error);
    res.status(500).json({ success: false, message: 'Failed to export claims CSV' });
  }
});

router.post('/claims/:id/decision', validateBody(decisionSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const claim = await dataStore.findClaimByIdOnly(req.params.id);
    if (!claim) {
      res.status(404).json({ success: false, message: 'Claim not found' });
      return;
    }

    const { action, note } = req.body as z.infer<typeof decisionSchema>;
    const [owner, policy, userClaims] = await Promise.all([
      dataStore.findUserById(claim.userId),
      dataStore.getPolicyByUserId(claim.userId),
      dataStore.getClaimsByUserId(claim.userId),
    ]);

    let patch: Partial<ClaimRecord>;

    if (action === 'APPROVE') {
      assertValidTransition(claim.status, 'APPROVED', 'admin');
      const remaining = calculateCoverageRemaining(userClaims, policy?.coverageLimit ?? 35000);
      if (claim.amountValue > remaining) {
        throw new ClaimError(
          409,
          `Cannot approve: claim ₹${claim.amountValue} exceeds remaining coverage ₹${remaining}.`
        );
      }
      patch = {
        status: 'APPROVED',
        reviewRequired: false,
        detail: note
          ? `Approved by Admin (${note}) — ready for payout`
          : 'Approved by InsparX Operations Admin — ready for payout',
        color: 'green',
      };
    } else if (action === 'REJECT') {
      assertValidTransition(claim.status, 'REJECTED', 'admin');
      patch = {
        status: 'REJECTED',
        reviewRequired: false,
        detail: note ? `Rejected by Admin: ${note}` : 'Rejected during admin telemetry review',
        color: 'red',
      };
    } else {
      if (owner?.payoutsFrozen) {
        throw new ClaimError(403, 'Payouts are frozen for this worker pending fraud review.');
      }
      assertValidTransition(claim.status, 'PAID', 'admin');
      const ref = generatePayoutReference('UPI-ADM');
      const maskedUpi = maskUpiId(owner?.upiId);
      const method = maskedUpi ? `Admin UPI (${maskedUpi})` : 'Admin UPI Instant Transfer';
      patch = {
        status: 'PAID',
        detail: `Disbursed by Admin via ${method} (${ref})${note ? ` · ${note}` : ''}`,
        color: 'green',
        payoutMethod: method,
        payoutReference: ref,
        paidAt: new Date().toISOString(),
      };
    }

    const updated = await dataStore.updateClaim(claim.userId, claim.id, patch);

    if (updated) {
      if (action === 'PAYOUT' && owner) {
        await creditClaimPayoutToWallet(owner, policy, updated);
      }
      const notifType = action === 'PAYOUT' ? 'PAYOUT' : 'CLAIM';
      const notifTitle =
        action === 'APPROVE'
          ? `Claim ${updated.claimNumber} Approved`
          : action === 'REJECT'
          ? `Claim ${updated.claimNumber} Rejected`
          : `UPI Payout Settled (${updated.amount})`;
      await notifyUser(claim.userId, notifType, notifTitle, updated.detail);
      await writeAuditLog(
        req,
        `CLAIM_${action}`,
        'claim',
        claim.id,
        `${action} on ${claim.claimNumber} (${claim.amount})${note ? ` — ${note}` : ''}`,
        { claimNumber: claim.claimNumber, ownerId: claim.userId, note }
      );
    }

    res.json({ success: true, claim: updated });
  } catch (error) {
    if (error instanceof ClaimError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[Admin] /claims/:id/decision error:', error);
    res.status(500).json({ success: false, message: 'Failed to apply admin decision' });
  }
});

router.post('/simulate-event', validateBody(simulateEventSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const { city, event, minutes } = req.body as z.infer<typeof simulateEventSchema>;
    const simulation = setSimulatedEvent(city, event, minutes);
    const sweepResult = await sweepCity(city);

    await writeAuditLog(
      req,
      'SIMULATE_WEATHER_EVENT',
      'weather',
      city,
      `Simulated ${event} in ${city} for ${minutes}m (${sweepResult.claimsCreated.length} zero-touch claim(s) created).`,
      { city, event, minutes, claimsCreated: sweepResult.claimsCreated.length }
    );

    res.json({
      success: true,
      simulation,
      activeSimulations: getActiveSimulations(),
      sweepResult,
    });
  } catch (error) {
    console.error('[Admin] /simulate-event error:', error);
    res.status(500).json({ success: false, message: 'Failed to simulate weather event' });
  }
});

router.post('/sweep', async (req: AuthenticatedRequest, res) => {
  try {
    const sweepResult = await sweepAllCities();
    await writeAuditLog(
      req,
      'PARAMETRIC_SWEEP',
      'system',
      undefined,
      `Manual sweep checked ${sweepResult.citiesChecked.length} cities and created ${sweepResult.claimsCreated.length} claim(s).`,
      {
        citiesChecked: sweepResult.citiesChecked.length,
        triggersFired: sweepResult.triggersFired,
        claimsCreated: sweepResult.claimsCreated.length,
      }
    );

    res.json({ success: true, sweepResult });
  } catch (error) {
    console.error('[Admin] /sweep error:', error);
    res.status(500).json({ success: false, message: 'Failed to execute parametric sweep' });
  }
});

router.get('/audit-logs', async (_req: AuthenticatedRequest, res) => {
  try {
    const logs = await dataStore.getAuditLogs(100);
    res.json({ success: true, logs });
  } catch (error) {
    console.error('[Admin] /audit-logs error:', error);
    res.status(500).json({ success: false, message: 'Failed to load audit logs' });
  }
});

// --- Fraud & Anomaly Scoring ---
router.get('/fraud', async (_req: AuthenticatedRequest, res) => {
  try {
    const [users, claims] = await Promise.all([
      dataStore.getAllUsers(),
      dataStore.getAllClaims(),
    ]);

    const ranked = users
      .filter((u) => u.role !== 'admin' && u.role !== 'partner')
      .map((u) => {
        const evalResult = computeUserAggregateFraudScore(u, claims, users);
        return {
          userId: u.id,
          name: u.name || 'Worker',
          email: u.email,
          phone: u.phone,
          city: u.city || 'Mumbai',
          fraudScore: evalResult.score,
          signals: evalResult.signals,
          forceHumanReview: evalResult.forceHumanReview,
          payoutsFrozen: Boolean(u.payoutsFrozen),
          payoutsFrozenReason: u.payoutsFrozenReason || null,
          claimCount: claims.filter((c) => c.userId === u.id).length,
        };
      })
      .sort((a, b) => b.fraudScore - a.fraudScore);

    res.json({ success: true, users: ranked });
  } catch (error) {
    console.error('[Admin] /fraud error:', error);
    res.status(500).json({ success: false, message: 'Failed to compute fraud risk ranking' });
  }
});

const freezePayoutsSchema = z.object({
  frozen: z.boolean().default(true),
  reason: z.string().trim().max(300).optional(),
});

router.post('/users/:id/freeze-payouts', validateBody(freezePayoutsSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const target = await dataStore.findUserById(req.params.id);
    if (!target) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const { frozen, reason } = req.body as z.infer<typeof freezePayoutsSchema>;
    const updated = await dataStore.updateUser(target.id, {
      payoutsFrozen: frozen,
      payoutsFrozenReason: frozen ? reason || 'Flagged by risk & fraud review' : undefined,
    });

    await writeAuditLog(
      req,
      frozen ? 'FREEZE_PAYOUTS' : 'UNFREEZE_PAYOUTS',
      'user',
      target.id,
      `${frozen ? 'Froze' : 'Unfroze'} payouts for ${target.email || target.name || target.id}${
        reason ? ` — ${reason}` : ''
      }`,
      { frozen, reason }
    );

    await notifyUser(
      target.id,
      'POLICY',
      frozen ? 'Account Payouts Frozen' : 'Account Payouts Restored',
      frozen
        ? `Your payouts have been temporarily frozen for risk review${reason ? `: ${reason}` : '.'}`
        : 'Your account payout eligibility has been restored.'
    );

    res.json({ success: true, user: updated ? toPublicUser(updated) : null });
  } catch (error) {
    console.error('[Admin] /freeze-payouts error:', error);
    res.status(500).json({ success: false, message: 'Failed to update payout freeze status' });
  }
});

// --- Trigger Rules Admin ---
const versionedRuleSchema = z.object({
  id: z.enum(['HEAVY_RAIN', 'STORM', 'HEATWAVE', 'SEVERE_AQI']),
  name: z.string().trim().min(1).max(80),
  category: z.enum(['WEATHER', 'HEALTH']),
  metric: z.string().trim().min(1).max(80),
  baseThreshold: z.coerce.number().min(0.1).max(1000),
  monsoonRiderThreshold: z.coerce.number().min(0.1).max(1000).optional(),
  unit: z.string().trim().min(1).max(20),
  baseLostHours: z.coerce.number().min(0.5).max(12),
  monsoonRiderExtraHours: z.coerce.number().min(0).max(6).optional(),
  minimumTier: z.enum(['Essential', 'Shield Plus', 'Sanctuary Pro']),
  activeHoursStart: z.coerce.number().int().min(0).max(23).default(0),
  activeHoursEnd: z.coerce.number().int().min(0).max(23).default(23),
  icon: z.string().trim().min(1).max(40).default('CloudRain'),
});

const publishRulesSchema = z.object({
  rules: z.array(versionedRuleSchema).min(1).max(10),
  reason: z.string().trim().min(3, 'A reason for changing trigger rules is required.').max(300),
});

const dryRunRulesSchema = z.object({
  rules: z.array(versionedRuleSchema).min(1).max(10),
});

router.get('/trigger-rules', async (_req: AuthenticatedRequest, res) => {
  try {
    const activeVersion = await getActiveTriggerRuleVersion();
    const versions = await dataStore.getTriggerRuleVersions();
    res.json({ success: true, activeVersion, versions });
  } catch (error) {
    console.error('[Admin] GET /trigger-rules error:', error);
    res.status(500).json({ success: false, message: 'Failed to load trigger rule versions' });
  }
});

router.post('/trigger-rules', validateBody(publishRulesSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const { rules, reason } = req.body as z.infer<typeof publishRulesSchema>;
    const published = await publishTriggerRuleVersion(
      rules,
      req.user!.userId,
      req.user?.email,
      reason
    );

    await writeAuditLog(
      req,
      'PUBLISH_TRIGGER_RULES',
      'trigger_rules',
      published.id,
      `Published trigger rules v${published.version}: ${reason}`,
      { version: published.version, reason }
    );

    const versions = await dataStore.getTriggerRuleVersions();
    res.status(201).json({ success: true, activeVersion: published, versions });
  } catch (error) {
    console.error('[Admin] POST /trigger-rules error:', error);
    res.status(500).json({ success: false, message: 'Failed to publish trigger rules' });
  }
});

router.post('/trigger-rules/dry-run', validateBody(dryRunRulesSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const { rules } = req.body as z.infer<typeof dryRunRulesSchema>;
    const result = await dryRunTriggerRules(rules);
    res.json({ success: true, dryRun: result });
  } catch (error) {
    console.error('[Admin] /trigger-rules/dry-run error:', error);
    res.status(500).json({ success: false, message: 'Failed to execute trigger rules dry run' });
  }
});

router.post('/billing/run', async (req: AuthenticatedRequest, res) => {
  try {
    const summary = await simulateWeeklyBillingAll();
    await writeAuditLog(
      req,
      'RUN_WEEKLY_BILLING',
      'wallet',
      summary.weekKey,
      `Weekly billing run for ${summary.weekKey}: ${summary.billed} billed, ${summary.deferred} deferred, ${summary.skippedPaused} paused.`,
      summary
    );
    res.json({ success: true, summary });
  } catch (error) {
    console.error('[Admin] /billing/run error:', error);
    res.status(500).json({ success: false, message: 'Failed to run weekly billing' });
  }
});

const refundSchema = z.object({
  userId: z.string().min(1),
  amount: z.coerce.number().min(1).max(10000),
  description: z.string().trim().min(2).max(200),
});

router.post('/wallet/refund', validateBody(refundSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const { userId, amount, description } = req.body as z.infer<typeof refundSchema>;
    const user = await dataStore.findUserById(userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    const entry = await recordWalletEntry(userId, 'REFUND', amount, description, `ADM-REF-${Date.now()}`);
    await writeAuditLog(req, 'WALLET_REFUND', 'wallet', userId, `Issued ₹${amount} refund: ${description}`);
    res.status(201).json({ success: true, entry });
  } catch (error) {
    console.error('[Admin] /wallet/refund error:', error);
    res.status(500).json({ success: false, message: 'Failed to issue refund' });
  }
});

export default router;

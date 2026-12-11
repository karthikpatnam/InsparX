import { Router } from 'express';
import { z } from 'zod';
import { authenticateJWT, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { dataStore } from '../services/dataStore.js';
import { notifyUser } from '../services/notificationService.js';
import {
  ADDON_PRICING,
  createOrRefreshPolicyForUser,
  POLICY_TIERS,
  PolicyTierConfig,
} from '../services/riskEngine.js';
import { HOURLY_TIER_RATES } from '../services/shiftService.js';

const router = Router();
router.use(authenticateJWT);

const selectPolicySchema = z.object({
  tier: z.enum(['Essential', 'Shield Plus', 'Sanctuary Pro']),
  addons: z.array(z.string()).default([]),
  billingMode: z.enum(['weekly', 'hourly']).optional(),
});

router.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    let policy = await dataStore.getPolicyByUserId(user.id);
    if (!policy) {
      const created = await createOrRefreshPolicyForUser(user, 'Shield Plus', []);
      policy = await dataStore.upsertPolicy(created.policy);
    }

    res.json({
      success: true,
      policy,
      availableTiers: Object.values(POLICY_TIERS),
      availableAddons: Object.entries(ADDON_PRICING).map(([name, weeklyPrice]) => ({ name, weeklyPrice })),
      hourlyRates: HOURLY_TIER_RATES,
    });
  } catch (error) {
    console.error('[Policy] GET error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch policy data' });
  }
});

router.post('/select', validateBody(selectPolicySchema), async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const body = req.body as z.infer<typeof selectPolicySchema>;
    const tier: PolicyTierConfig['tier'] = body.tier;
    const addons = body.addons.filter((a) => Boolean(ADDON_PRICING[a]));

    const existing = await dataStore.getPolicyByUserId(user.id);
    const { policy, assessment } = await createOrRefreshPolicyForUser(
      user,
      tier,
      addons,
      existing,
      body.billingMode
    );
    const saved = await dataStore.upsertPolicy(policy);

    res.json({ success: true, policy: saved, assessment });
  } catch (error) {
    console.error('[Policy] select error:', error);
    res.status(500).json({ success: false, message: 'Failed to update policy configuration' });
  }
});

router.post('/assess', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const existing = await dataStore.getPolicyByUserId(user.id);
    const { policy, assessment } = await createOrRefreshPolicyForUser(
      user,
      existing?.tier || 'Shield Plus',
      existing?.addons || [],
      existing
    );
    const saved = await dataStore.upsertPolicy(policy);

    res.json({ success: true, policy: saved, assessment });
  } catch (error) {
    console.error('[Policy] assess error:', error);
    res.status(500).json({ success: false, message: 'Risk assessment failed' });
  }
});

router.post('/pause', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    let policy = await dataStore.getPolicyByUserId(user.id);
    if (!policy) {
      const created = await createOrRefreshPolicyForUser(user, 'Shield Plus', []);
      policy = created.policy;
    }

    if (policy.status === 'PAUSED') {
      res.json({ success: true, policy });
      return;
    }

    const updated = await dataStore.upsertPolicy({
      ...policy,
      status: 'PAUSED',
      updatedAt: new Date().toISOString(),
    });

    await notifyUser(
      user.id,
      'POLICY',
      'Policy Cover Paused',
      `Policy ${updated.policyNumber} is paused. No weekly premiums will be charged and parametric triggers are suspended until you resume.`
    );

    res.json({ success: true, policy: updated });
  } catch (error) {
    console.error('[Policy] pause error:', error);
    res.status(500).json({ success: false, message: 'Failed to pause policy cover' });
  }
});

router.post('/resume', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    let policy = await dataStore.getPolicyByUserId(user.id);
    if (!policy) {
      const created = await createOrRefreshPolicyForUser(user, 'Shield Plus', []);
      policy = created.policy;
    }

    const nextStatus = policy.riskTier === 'High' ? 'REVIEW' : 'ACTIVE';
    const updated = await dataStore.upsertPolicy({
      ...policy,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });

    await notifyUser(
      user.id,
      'POLICY',
      nextStatus === 'ACTIVE' ? 'Policy Cover Resumed' : 'Policy Resumed (Under Review)',
      nextStatus === 'ACTIVE'
        ? `Policy ${updated.policyNumber} is ACTIVE again. Zero-touch weather protection is armed.`
        : `Policy ${updated.policyNumber} resumed in REVIEW status due to High risk tier.`
    );

    res.json({ success: true, policy: updated });
  } catch (error) {
    console.error('[Policy] resume error:', error);
    res.status(500).json({ success: false, message: 'Failed to resume policy cover' });
  }
});

export default router;

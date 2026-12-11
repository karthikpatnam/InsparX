import { Router } from 'express';
import { z } from 'zod';
import { authenticateJWT, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { dataStore } from '../services/dataStore.js';
import {
  getWalletBalance,
  simulateWeeklyBillingForUser,
  updateAutoPayMandate,
} from '../services/walletService.js';

const router = Router();
router.use(authenticateJWT);

const mandateSchema = z.object({
  action: z.enum(['create', 'pause', 'revoke']),
  upiId: z.string().trim().max(120).optional(),
  maxAmount: z.coerce.number().min(50).max(5000).optional(),
});

const settingsSchema = z.object({
  deductUnpaidFromPayout: z.boolean(),
});

router.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const typeFilter = typeof req.query.type === 'string' ? req.query.type.toUpperCase() : undefined;

    const [entries, balance, policy] = await Promise.all([
      dataStore.getWalletEntriesByUserId(userId),
      getWalletBalance(userId),
      dataStore.getPolicyByUserId(userId),
    ]);

    const filteredEntries =
      typeFilter && ['PREMIUM_DEBIT', 'PAYOUT_CREDIT', 'REFUND', 'REFERRAL_BONUS'].includes(typeFilter)
        ? entries.filter((e) => e.type === typeFilter)
        : entries;

    res.json({
      success: true,
      balance,
      entries: filteredEntries,
      allEntriesCount: entries.length,
      unpaidPremiumBalance: policy?.unpaidPremiumBalance || 0,
      deductUnpaidFromPayout: Boolean(policy?.deductUnpaidFromPayout),
      mandate: policy?.autoPayMandate || null,
      billingMode: policy?.billingMode || 'weekly',
      hourlyRate: policy?.hourlyRate ?? 1.6,
      dynamicPremium: policy?.dynamicPremium ?? 45,
      policyStatus: policy?.status || 'ACTIVE',
    });
  } catch (error) {
    console.error('[Wallet] GET error:', error);
    res.status(500).json({ success: false, message: 'Failed to load wallet ledger' });
  }
});

router.post('/mandate', validateBody(mandateSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as z.infer<typeof mandateSchema>;
    const mandate = await updateAutoPayMandate(
      req.user!.userId,
      body.action,
      body.upiId,
      body.maxAmount ?? 500
    );
    res.json({ success: true, mandate });
  } catch (error) {
    res.status(400).json({ success: false, message: (error as Error).message || 'Mandate update failed' });
  }
});

router.patch('/settings', validateBody(settingsSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const body = req.body as z.infer<typeof settingsSchema>;
    const policy = await dataStore.getPolicyByUserId(userId);
    if (!policy) {
      res.status(404).json({ success: false, message: 'Policy not found' });
      return;
    }
    const updated = await dataStore.upsertPolicy({
      ...policy,
      deductUnpaidFromPayout: body.deductUnpaidFromPayout,
      updatedAt: new Date().toISOString(),
    });
    res.json({
      success: true,
      deductUnpaidFromPayout: Boolean(updated.deductUnpaidFromPayout),
    });
  } catch (error) {
    console.error('[Wallet] settings error:', error);
    res.status(500).json({ success: false, message: 'Failed to update wallet settings' });
  }
});

router.post('/simulate-weekly-billing', async (req: AuthenticatedRequest, res) => {
  try {
    const result = await simulateWeeklyBillingForUser(req.user!.userId);
    const [balance, entries, policy] = await Promise.all([
      getWalletBalance(req.user!.userId),
      dataStore.getWalletEntriesByUserId(req.user!.userId),
      dataStore.getPolicyByUserId(req.user!.userId),
    ]);
    res.json({
      success: true,
      billingResult: result,
      balance,
      entries,
      unpaidPremiumBalance: policy?.unpaidPremiumBalance || 0,
    });
  } catch (error) {
    console.error('[Wallet] simulate billing error:', error);
    res.status(500).json({ success: false, message: 'Failed to simulate weekly billing' });
  }
});

export default router;

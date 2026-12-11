import { Router } from 'express';
import { z } from 'zod';
import { authenticateJWT, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { dataStore } from '../services/dataStore.js';
import { REFERRAL_BONUS_INR } from '../services/walletService.js';

const router = Router();
router.use(authenticateJWT);

const applyReferralSchema = z.object({
  referralCode: z.string().trim().min(3, 'Referral code is required.').max(32),
});

router.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const [allUsers, walletEntries] = await Promise.all([
      dataStore.getAllUsers(),
      dataStore.getWalletEntriesByUserId(user.id),
    ]);

    const referredRiders = allUsers.filter((u) => u.referredByUserId === user.id);
    const totalBonusEarned = walletEntries
      .filter((e) => e.type === 'REFERRAL_BONUS')
      .reduce((sum, e) => sum + Math.max(0, e.amount), 0);

    const code = user.referralCode || `INSPX-${user.id.slice(0, 6).toUpperCase()}`;
    const baseUrl = process.env.PUBLIC_APP_URL?.trim() || 'https://insparx.in';

    res.json({
      success: true,
      referralCode: code,
      shareLink: `${baseUrl}/?ref=${encodeURIComponent(code)}`,
      referredByApplied: Boolean(user.referredByUserId),
      referralRewarded: Boolean(user.referralRewarded),
      bonusAmount: REFERRAL_BONUS_INR,
      referredCount: referredRiders.length,
      rewardedCount: referredRiders.filter((r) => r.referralRewarded).length,
      totalBonusEarned,
    });
  } catch (error) {
    console.error('[Referrals] GET error:', error);
    res.status(500).json({ success: false, message: 'Failed to load referral details' });
  }
});

router.post('/apply', validateBody(applyReferralSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    if (user.referredByUserId) {
      res.status(409).json({ success: false, message: 'A referral code has already been applied to your account.' });
      return;
    }

    const { referralCode } = req.body as z.infer<typeof applyReferralSchema>;
    const referrer = await dataStore.findUserByReferralCode(referralCode);
    if (!referrer) {
      res.status(404).json({ success: false, message: 'Referral code not found.' });
      return;
    }

    if (referrer.id === user.id) {
      res.status(400).json({ success: false, message: 'Self-referral is not allowed.' });
      return;
    }

    if (
      user.deviceFingerprint &&
      referrer.deviceFingerprint &&
      user.deviceFingerprint === referrer.deviceFingerprint
    ) {
      res.status(400).json({
        success: false,
        message: 'Referral blocked: same device fingerprint detected.',
      });
      return;
    }

    if (user.phone && referrer.phone && user.phone === referrer.phone) {
      res.status(400).json({
        success: false,
        message: 'Referral blocked: phone number already associated with referrer.',
      });
      return;
    }

    await dataStore.updateUser(user.id, {
      referredByUserId: referrer.id,
    });

    res.json({
      success: true,
      message: `Referral code ${referrer.referralCode} applied! ₹${REFERRAL_BONUS_INR} bonus unlocks for both of you when your first premium is collected.`,
    });
  } catch (error) {
    console.error('[Referrals] /apply error:', error);
    res.status(500).json({ success: false, message: 'Failed to apply referral code' });
  }
});

export default router;

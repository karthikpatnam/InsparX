import { Router } from 'express';
import { z } from 'zod';
import { authenticateJWT, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { dataStore } from '../services/dataStore.js';
import {
  getCityLeaderboard,
  getSafeRiderStatusForUser,
  recordWeeklySafetyCheckForUser,
} from '../services/rewardsService.js';
import { createOrRefreshPolicyForUser } from '../services/riskEngine.js';

const router = Router();
router.use(authenticateJWT);

const optInSchema = z.object({
  optIn: z.boolean(),
});

router.get('/status', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const status = getSafeRiderStatusForUser(user);
    const rawLeaderboard = await getCityLeaderboard(user.city || 'Mumbai');
    const leaderboard = rawLeaderboard.map((entry, index) => ({
      rank: index + 1,
      initials: entry.initials,
      streakWeeks: entry.streakWeeks,
      safetyScore: entry.safetyScore,
      badges: entry.badges,
      isYou: entry.isCurrentUserId === user.id,
    }));

    res.json({
      success: true,
      city: user.city || 'Mumbai',
      ...status,
      leaderboard,
    });
  } catch (error) {
    console.error('[Rewards] /status error:', error);
    res.status(500).json({ success: false, message: 'Failed to load Safe Rider rewards' });
  }
});

router.post('/opt-in', validateBody(optInSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const { optIn } = req.body as z.infer<typeof optInSchema>;
    const updated = await dataStore.updateUser(req.user!.userId, { leaderboardOptIn: optIn });
    if (!updated) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    res.json({ success: true, leaderboardOptIn: Boolean(updated.leaderboardOptIn) });
  } catch (error) {
    console.error('[Rewards] /opt-in error:', error);
    res.status(500).json({ success: false, message: 'Failed to update leaderboard preference' });
  }
});

router.post('/check-week', async (req: AuthenticatedRequest, res) => {
  try {
    const status = await recordWeeklySafetyCheckForUser(req.user!.userId);
    const user = (await dataStore.findUserById(req.user!.userId))!;
    const existingPolicy = await dataStore.getPolicyByUserId(user.id);
    if (existingPolicy) {
      const { policy } = await createOrRefreshPolicyForUser(
        user,
        existingPolicy.tier,
        existingPolicy.addons,
        existingPolicy
      );
      await dataStore.upsertPolicy(policy);
    }
    res.json({ success: true, ...status });
  } catch (error) {
    console.error('[Rewards] /check-week error:', error);
    res.status(500).json({ success: false, message: 'Failed to evaluate weekly safety streak' });
  }
});

export default router;

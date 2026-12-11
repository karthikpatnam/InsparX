import { Router } from 'express';
import { z } from 'zod';
import { authenticateJWT, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { endShift, getShiftSummary, startShift } from '../services/shiftService.js';

const router = Router();
router.use(authenticateJWT);

const startShiftSchema = z.object({
  city: z.string().trim().max(80).optional(),
});

router.get('/status', async (req: AuthenticatedRequest, res) => {
  try {
    const summary = await getShiftSummary(req.user!.userId);
    res.json({ success: true, ...summary });
  } catch (error) {
    console.error('[Shifts] /status error:', error);
    res.status(500).json({ success: false, message: 'Failed to load shift status' });
  }
});

router.post('/start', validateBody(startShiftSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as z.infer<typeof startShiftSchema>;
    const shift = await startShift(req.user!.userId, body.city);
    const summary = await getShiftSummary(req.user!.userId);
    res.json({ success: true, shift, ...summary });
  } catch (error) {
    console.error('[Shifts] /start error:', error);
    res.status(500).json({ success: false, message: 'Failed to start shift' });
  }
});

router.post('/end', async (req: AuthenticatedRequest, res) => {
  try {
    const shift = await endShift(req.user!.userId);
    const summary = await getShiftSummary(req.user!.userId);
    res.json({ success: true, shift, ...summary });
  } catch (error) {
    console.error('[Shifts] /end error:', error);
    res.status(500).json({ success: false, message: 'Failed to end shift' });
  }
});

export default router;

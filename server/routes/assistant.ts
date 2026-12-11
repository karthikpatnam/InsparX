import { Router } from 'express';
import { z } from 'zod';
import { authenticateJWT, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { runAssistantChat } from '../services/assistantService.js';
import { dataStore } from '../services/dataStore.js';

const router = Router();
router.use(authenticateJWT);

const chatSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty.').max(1000),
  language: z.enum(['en', 'hi', 'te']).default('en'),
});

router.post('/chat', validateBody(chatSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as z.infer<typeof chatSchema>;
    const reply = await runAssistantChat({
      userId: req.user!.userId,
      message: body.message,
      language: body.language,
    });
    res.json({ success: true, ...reply });
  } catch (error) {
    console.error('[Assistant] /chat error:', error);
    res.status(500).json({ success: false, message: 'Assistant failed to respond' });
  }
});

router.get('/logs', async (req: AuthenticatedRequest, res) => {
  try {
    const logs = await dataStore.getAssistantToolLogsByUserId(req.user!.userId, 25);
    res.json({ success: true, logs });
  } catch (error) {
    console.error('[Assistant] /logs error:', error);
    res.status(500).json({ success: false, message: 'Failed to load assistant tool logs' });
  }
});

export default router;

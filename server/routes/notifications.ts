import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authenticateJWT, AuthenticatedRequest, verifyAuthToken } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { dataStore } from '../services/dataStore.js';
import { registerSseClient } from '../services/notificationService.js';
import { getVapidPublicKey, isVapidConfigured } from '../services/pushService.js';

const router = Router();

const markReadSchema = z.object({
  ids: z.array(z.string().min(1)).optional(),
});

const pushSubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

router.get('/vapid-public-key', (_req, res) => {
  res.json({
    success: true,
    configured: isVapidConfigured(),
    publicKey: getVapidPublicKey(),
  });
});

router.post('/push-subscribe', authenticateJWT, validateBody(pushSubscribeSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as z.infer<typeof pushSubscribeSchema>;
    const saved = await dataStore.upsertPushSubscription({
      id: crypto.randomUUID(),
      userId: req.user!.userId,
      endpoint: body.endpoint,
      keys: body.keys,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ success: true, subscriptionId: saved.id, vapidConfigured: isVapidConfigured() });
  } catch (error) {
    console.error('[Notifications] push-subscribe error:', error);
    res.status(500).json({ success: false, message: 'Failed to save push subscription' });
  }
});

router.delete('/push-subscribe', authenticateJWT, async (req: AuthenticatedRequest, res) => {
  try {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    if (endpoint) {
      await dataStore.deletePushSubscription(req.user!.userId, endpoint);
    }
    res.json({ success: true });
  } catch (error) {
    console.error('[Notifications] delete push subscription error:', error);
    res.status(500).json({ success: false, message: 'Failed to remove push subscription' });
  }
});

router.get('/stream', (req, res) => {
  const token = String(req.query.token || '').trim();
  if (!token) {
    res.status(401).json({ success: false, message: 'Missing stream token.' });
    return;
  }

  let userId: string;
  try {
    const decoded = verifyAuthToken(token);
    if (decoded.scope !== 'sse' || !decoded.userId) {
      res.status(401).json({ success: false, message: 'Invalid stream token scope.' });
      return;
    }
    userId = decoded.userId;
  } catch {
    res.status(401).json({ success: false, message: 'Expired or invalid stream token.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ userId, connectedAt: new Date().toISOString() })}\n\n`);

  const unregister = registerSseClient(userId, res);
  req.on('close', () => {
    unregister();
  });
});

router.get('/', authenticateJWT, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const [notifications, unreadCount] = await Promise.all([
      dataStore.getNotificationsByUserId(userId, 30),
      dataStore.getUnreadNotificationCount(userId),
    ]);

    res.json({
      success: true,
      notifications,
      unreadCount,
    });
  } catch (error) {
    console.error('[Notifications] GET error:', error);
    res.status(500).json({ success: false, message: 'Failed to load notifications' });
  }
});

router.post('/read', authenticateJWT, validateBody(markReadSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const { ids } = req.body as z.infer<typeof markReadSchema>;
    await dataStore.markNotificationsRead(userId, ids);
    const unreadCount = await dataStore.getUnreadNotificationCount(userId);
    res.json({ success: true, unreadCount });
  } catch (error) {
    console.error('[Notifications] mark read error:', error);
    res.status(500).json({ success: false, message: 'Failed to mark notifications read' });
  }
});

export default router;

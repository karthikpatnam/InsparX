import type webpushTypes from 'web-push';
import { dataStore } from './dataStore.js';

let vapidConfigured = false;
let lastConfiguredKeyPair = '';

async function getWebPush(): Promise<typeof webpushTypes | null> {
  try {
    const mod = await import('web-push');
    return ((mod as unknown as { default?: typeof webpushTypes }).default || mod) as typeof webpushTypes;
  } catch (err) {
    console.warn('[WebPush] web-push unavailable:', (err as Error).message);
    return null;
  }
}

export function isVapidConfigured(): boolean {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim() || '';
  const priv = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  return Boolean(pub && priv && !pub.includes('your-') && !priv.includes('your-'));
}

export function getVapidPublicKey(): string | null {
  return isVapidConfigured() ? process.env.VAPID_PUBLIC_KEY!.trim() : null;
}

async function ensureVapidConfigured(webpush: typeof webpushTypes): Promise<boolean> {
  if (!isVapidConfigured()) return false;
  const pub = process.env.VAPID_PUBLIC_KEY!.trim();
  const priv = process.env.VAPID_PRIVATE_KEY!.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@insparx.in';
  const keyPair = `${pub}:${priv}:${subject}`;
  if (!vapidConfigured || lastConfiguredKeyPair !== keyPair) {
    try {
      webpush.setVapidDetails(subject, pub, priv);
      vapidConfigured = true;
      lastConfiguredKeyPair = keyPair;
    } catch (err) {
      console.warn('[WebPush] Invalid VAPID keys, falling back to in-app notifications:', (err as Error).message);
      return false;
    }
  }
  return true;
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<{ sent: number; fallbackInAppOnly: boolean }> {
  const webpush = await getWebPush();
  if (!webpush || !(await ensureVapidConfigured(webpush))) {
    return { sent: 0, fallbackInAppOnly: true };
  }

  const subs = await dataStore.getPushSubscriptionsByUserId(userId);
  if (subs.length === 0) {
    return { sent: 0, fallbackInAppOnly: false };
  }

  let sent = 0;
  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/',
    tag: payload.tag || 'insparx-alert',
  });

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: sub.keys,
        },
        body
      );
      sent += 1;
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await dataStore.deletePushSubscription(userId, sub.endpoint).catch(() => {});
      }
    }
  }

  return { sent, fallbackInAppOnly: false };
}

import crypto from 'crypto';
import type { Response } from 'express';
import { NotificationRecord, NotificationType } from '../models/schemas.js';
import { dataStore } from './dataStore.js';

interface StreamClient {
  userId: string;
  res: Response;
  heartbeatTimer: NodeJS.Timeout;
}

const clientsByUser = new Map<string, Set<StreamClient>>();

export function registerSseClient(userId: string, res: Response): () => void {
  const heartbeatTimer = setInterval(() => {
    try {
      res.write(': heartbeat\n\n');
    } catch {
      // Ignore write failure on closing socket
    }
  }, 25000);
  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }

  const client: StreamClient = { userId, res, heartbeatTimer };
  let set = clientsByUser.get(userId);
  if (!set) {
    set = new Set<StreamClient>();
    clientsByUser.set(userId, set);
  }
  set.add(client);

  return () => {
    clearInterval(heartbeatTimer);
    const currentSet = clientsByUser.get(userId);
    if (currentSet) {
      currentSet.delete(client);
      if (currentSet.size === 0) {
        clientsByUser.delete(userId);
      }
    }
  };
}

export function getLiveConnectionCount(): number {
  let total = 0;
  for (const set of clientsByUser.values()) {
    total += set.size;
  }
  return total;
}

export async function notifyUser(
  userId: string,
  type: NotificationType,
  title: string,
  body: string
): Promise<NotificationRecord> {
  const record: NotificationRecord = {
    id: crypto.randomUUID(),
    userId,
    type,
    title,
    body,
    read: false,
    createdAt: new Date().toISOString(),
  };

  const saved = await dataStore.createNotification(record);

  const clients = clientsByUser.get(userId);
  if (clients && clients.size > 0) {
    const payload = `event: notification\ndata: ${JSON.stringify(saved)}\n\n`;
    for (const client of clients) {
      try {
        client.res.write(payload);
      } catch {
        // Broken pipe handled on close
      }
    }
  }

  return saved;
}

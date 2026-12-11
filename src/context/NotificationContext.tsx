import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { api, getAuthToken } from '../services/api';

export interface NotificationItem {
  id: string;
  userId: string;
  type: 'CLAIM' | 'PAYOUT' | 'WEATHER' | 'POLICY' | 'SYSTEM';
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

interface NotificationContextValue {
  notifications: NotificationItem[];
  unreadCount: number;
  connected: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
  markAllRead: () => Promise<void>;
  markRead: (ids: string[]) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue>({
  notifications: [],
  unreadCount: 0,
  connected: false,
  loading: false,
  refresh: async () => {},
  markAllRead: async () => {},
  markRead: async () => {},
});

export const NotificationProvider: React.FC<{ enabled: boolean; children: React.ReactNode }> = ({
  enabled,
  children,
}) => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);

  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoffRef = useRef(2000);

  const refresh = useCallback(async () => {
    if (!enabled || !getAuthToken()) return;
    setLoading(true);
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications || []);
      setUnreadCount(Number(res.unreadCount || 0));
    } catch {
      // Quietly handle initial fetch errors if logged out
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    let cancelled = false;

    if (!enabled || !getAuthToken()) {
      setNotifications([]);
      setUnreadCount(0);
      setConnected(false);
      return;
    }

    refresh();

    let sseFailures = 0;
    const pollInterval = setInterval(() => {
      if (!cancelled && getAuthToken()) {
        refresh();
      }
    }, 30000);

    const connectSse = async () => {
      if (cancelled || !getAuthToken() || sseFailures >= 3) return;
      try {
        const { token } = await api.getStreamToken();
        if (cancelled) return;

        if (eventSourceRef.current) {
          eventSourceRef.current.close();
          eventSourceRef.current = null;
        }

        const es = new EventSource(`/api/notifications/stream?token=${encodeURIComponent(token)}`);
        eventSourceRef.current = es;

        es.addEventListener('connected', () => {
          backoffRef.current = 2000;
          sseFailures = 0;
          if (!cancelled) setConnected(true);
        });

        es.addEventListener('notification', (event: MessageEvent) => {
          try {
            const incoming = JSON.parse(event.data) as NotificationItem;
            setNotifications((prev) => {
              if (prev.some((n) => n.id === incoming.id)) return prev;
              return [incoming, ...prev].slice(0, 30);
            });
            setUnreadCount((c) => c + 1);
            if (incoming.type === 'PAYOUT') {
              toast.success(incoming.title, { description: incoming.body });
            } else {
              toast.info(incoming.title, { description: incoming.body });
            }
          } catch {
            // Ignore malformed event data
          }
        });

        es.onerror = () => {
          setConnected(false);
          sseFailures += 1;
          es.close();
          if (eventSourceRef.current === es) {
            eventSourceRef.current = null;
          }
          if (!cancelled && getAuthToken() && sseFailures < 3) {
            const delay = backoffRef.current;
            backoffRef.current = Math.min(30000, backoffRef.current * 2);
            reconnectTimerRef.current = setTimeout(connectSse, delay);
          }
        };
      } catch {
        setConnected(false);
        sseFailures += 1;
        if (!cancelled && getAuthToken() && sseFailures < 3) {
          const delay = backoffRef.current;
          backoffRef.current = Math.min(30000, backoffRef.current * 2);
          reconnectTimerRef.current = setTimeout(connectSse, delay);
        }
      }
    };

    if (typeof EventSource !== 'undefined') {
      connectSse();
    }

    return () => {
      cancelled = true;
      setConnected(false);
      clearInterval(pollInterval);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, [enabled, refresh]);

  const markAllRead = useCallback(async () => {
    try {
      const res = await api.markNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(res.unreadCount ?? 0);
    } catch (err) {
      toast.error((err as Error).message || 'Failed to mark notifications read');
    }
  }, []);

  const markRead = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    try {
      const res = await api.markNotificationsRead(ids);
      const idSet = new Set(ids);
      setNotifications((prev) => prev.map((n) => (idSet.has(n.id) ? { ...n, read: true } : n)));
      setUnreadCount(res.unreadCount);
    } catch (err) {
      toast.error((err as Error).message || 'Failed to mark notification read');
    }
  }, []);

  return (
    <NotificationContext.Provider
      value={{ notifications, unreadCount, connected, loading, refresh, markAllRead, markRead }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotifications() {
  return useContext(NotificationContext);
}

import React from 'react';
import { Icons } from './Icons';
import { LiveStatusDot } from './MotionPrimitives';
import { useNotifications } from '../context/NotificationContext';

export const NotificationsPage: React.FC = () => {
  const { notifications, unreadCount, connected, loading, refresh, markAllRead, markRead } =
    useNotifications();

  return (
    <div className="space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline font-bold text-2xl md:text-3xl text-ink tracking-tight">
            Alert Center
          </h1>
          <p className="text-ink-2 text-sm md:text-base mt-1">
            Real-time claim updates, zero-touch weather triggers, and UPI payout confirmations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${
              connected
                ? 'bg-success-soft text-success-ink'
                : 'bg-paper-2 text-ink-2 border border-rule'
            }`}
          >
            <LiveStatusDot active={connected} tone="success" />
            {connected ? 'Live SSE' : 'Polling'}
          </span>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="min-h-[40px] px-4 rounded-lg border border-rule bg-surface hover:bg-paper-2 text-xs font-semibold text-ink transition-colors"
          >
            Refresh
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="min-h-[40px] px-4 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-xs font-semibold transition-colors tabular-nums"
            >
              Mark all read ({unreadCount})
            </button>
          )}
        </div>
      </section>

      {notifications.length === 0 ? (
        <div className="insparx-card p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-lg bg-accent-soft text-accent-text flex items-center justify-center mx-auto">
            <Icons.Bell className="w-5 h-5" />
          </div>
          <h2 className="font-headline font-bold text-base text-ink">All caught up</h2>
          <p className="text-sm text-ink-2 max-w-md mx-auto">
            Notifications appear here whenever a claim transitions, a weather trigger fires, or a payout settles.
          </p>
        </div>
      ) : (
        <div className="insparx-card divide-y divide-rule overflow-hidden">
          {notifications.map((n) => (
            <button
              type="button"
              key={n.id}
              onClick={() => !n.read && markRead([n.id])}
              className={`w-full text-left p-4 md:p-5 transition-colors flex items-start justify-between gap-4 ${
                n.read
                  ? 'bg-surface hover:bg-paper-2/60 opacity-80'
                  : 'bg-accent-soft/40 hover:bg-accent-soft/65'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-paper-2 border border-rule text-ink-2">
                    {n.type}
                  </span>
                  <h3 className="font-headline font-bold text-ink text-sm md:text-base">{n.title}</h3>
                  {!n.read && <span className="w-2 h-2 rounded-full bg-accent shrink-0" />}
                </div>
                <p className="text-sm text-ink-2">{n.body}</p>
              </div>
              <span className="text-xs font-medium text-ink-2 shrink-0 tabular-nums">
                {new Date(n.createdAt).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

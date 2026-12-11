import React from 'react';
import { Icons } from './Icons';
import { useNotifications } from '../context/NotificationContext';

export const NotificationsPage: React.FC = () => {
  const { notifications, unreadCount, connected, loading, refresh, markAllRead, markRead } =
    useNotifications();

  return (
    <div className="space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline font-extrabold text-3xl md:text-4xl text-on-surface tracking-tight">
            Alert Center
          </h1>
          <p className="text-secondary text-sm md:text-base mt-1">
            Real-time claim updates, zero-touch weather triggers, and UPI payout confirmations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold ${
              connected
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-surface-container-low text-secondary'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-500 animate-pulse' : 'bg-secondary'}`} />
            {connected ? 'Live SSE' : 'Polling'}
          </span>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="min-h-[44px] px-4 rounded-xl bg-surface-container-low hover:bg-surface-container-high text-xs font-bold text-on-surface"
          >
            Refresh
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="min-h-[44px] px-4 rounded-xl bg-primary text-on-primary text-xs font-bold"
            >
              Mark all read ({unreadCount})
            </button>
          )}
        </div>
      </section>

      {notifications.length === 0 ? (
        <div className="bg-surface-container-lowest p-10 rounded-3xl text-center space-y-3 border border-outline-variant/40">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
            <Icons.Bell className="w-6 h-6" />
          </div>
          <h3 className="font-headline font-bold text-lg text-on-surface">All caught up</h3>
          <p className="text-sm text-secondary max-w-md mx-auto">
            Notifications will appear here instantly whenever a claim transitions, a weather trigger fires, or a payout settles.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              onClick={() => !n.read && markRead([n.id])}
              className={`p-5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-4 ${
                n.read
                  ? 'bg-surface-container-lowest border-outline-variant/40 opacity-80'
                  : 'bg-primary/5 border-primary/25 shadow-sm'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-surface-container-high text-secondary">
                    {n.type}
                  </span>
                  <h4 className="font-headline font-bold text-on-surface text-base">{n.title}</h4>
                  {!n.read && <span className="w-2 h-2 rounded-full bg-primary" />}
                </div>
                <p className="text-sm text-secondary">{n.body}</p>
              </div>
              <span className="text-[11px] font-medium text-secondary shrink-0">
                {new Date(n.createdAt).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

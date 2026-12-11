import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icons } from './Icons';
import { useNotifications } from '../context/NotificationContext';

export const NotificationBell: React.FC = () => {
  const { notifications, unreadCount, connected, markAllRead, markRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const latest = notifications.slice(0, 6);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Notifications"
        aria-expanded={open}
        className="relative min-w-[44px] min-h-[44px] flex items-center justify-center text-secondary hover:bg-primary/10 hover:text-primary rounded-full transition-all active:scale-95"
      >
        <Icons.Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span
            data-testid="notification-badge"
            className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-error text-white text-[10px] font-extrabold flex items-center justify-center leading-none shadow"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
        {connected && (
          <span
            title="Live notification stream connected"
            className="absolute bottom-2 right-2 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-surface-container-lowest"
          />
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-surface-container-lowest rounded-2xl shadow-2xl border border-outline-variant/60 z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-outline-variant/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-headline font-bold text-sm text-on-surface">Notifications</span>
              {unreadCount > 0 && (
                <span className="text-[10px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs font-bold text-primary hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-outline-variant/40">
            {latest.length === 0 ? (
              <div className="p-6 text-center text-xs text-secondary">
                No notifications yet. Live claim and weather alerts appear here.
              </div>
            ) : (
              latest.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (!item.read) markRead([item.id]);
                  }}
                  className={`w-full text-left px-4 py-3 hover:bg-surface-container-low transition-colors flex gap-3 ${
                    item.read ? 'opacity-70' : 'bg-primary/5'
                  }`}
                >
                  <div className="mt-1 shrink-0">
                    <span
                      className={`block w-2 h-2 rounded-full ${
                        item.read ? 'bg-outline-variant' : 'bg-primary'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-on-surface truncate">{item.title}</p>
                    <p className="text-[11px] text-secondary mt-0.5 line-clamp-2">{item.body}</p>
                    <p className="text-[10px] text-secondary/80 mt-1">
                      {new Date(item.createdAt).toLocaleString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        day: '2-digit',
                        month: 'short',
                      })}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="px-4 py-2.5 bg-surface-container-low border-t border-outline-variant/40 flex justify-between items-center">
            <span className="text-[11px] text-secondary">
              {connected ? 'Live SSE active' : 'Syncing alerts'}
            </span>
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-bold text-primary hover:underline"
            >
              View all alerts
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};

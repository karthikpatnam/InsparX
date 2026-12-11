import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router-dom';
import { Icons } from './Icons';
import { useNotifications } from '../context/NotificationContext';

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export const NotificationBell: React.FC = () => {
  const { notifications, unreadCount, connected, markAllRead, markRead } = useNotifications();
  const prefersReduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const latest = notifications.slice(0, 6);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Notifications"
        aria-expanded={open}
        className="relative min-w-[44px] min-h-[44px] flex items-center justify-center text-ink-2 hover:bg-paper-2 hover:text-ink rounded-lg"
      >
        <Icons.Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span
            data-testid="notification-badge"
            className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-error text-accent-ink text-xs font-semibold flex items-center justify-center leading-none tabular-nums"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
        {connected && unreadCount === 0 && (
          <span
            title="Live notification stream connected"
            className="absolute bottom-2.5 right-2.5 w-2 h-2 rounded-full bg-success"
          />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -4 }}
            animate={
              prefersReduced
                ? { opacity: 1, transition: { duration: 0.1 } }
                : { opacity: 1, scale: 1, y: 0, transition: { duration: 0.16, ease: EASE_OUT } }
            }
            exit={
              prefersReduced
                ? { opacity: 0, transition: { duration: 0.08 } }
                : { opacity: 0, scale: 0.97, y: -2, transition: { duration: 0.12, ease: EASE_OUT } }
            }
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 mt-2 w-80 sm:w-96 bg-surface rounded-xl shadow-lg border border-rule z-50 overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-rule flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-headline font-bold text-sm text-ink">Notifications</span>
                {unreadCount > 0 && (
                  <span className="text-xs font-medium bg-accent-soft text-accent-text px-2 py-0.5 rounded-md tabular-nums">
                    {unreadCount} new
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="text-xs font-semibold text-accent-text hover:underline"
                >
                  Mark all read
                </button>
              )}
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-rule">
              {latest.length === 0 ? (
                <div className="p-6 text-center text-xs text-ink-2">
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
                    className={`w-full text-left px-4 py-3 hover:bg-paper-2 flex gap-3 ${
                      item.read ? 'opacity-75' : 'bg-accent-soft/45'
                    }`}
                  >
                    <div className="mt-1.5 shrink-0">
                      <span
                        className={`block w-2 h-2 rounded-full ${
                          item.read ? 'bg-rule-2' : 'bg-accent'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-ink truncate">{item.title}</p>
                      <p className="text-xs text-ink-2 mt-0.5 line-clamp-2">{item.body}</p>
                      <p className="text-xs text-muted mt-1 tabular-nums">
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

            <div className="px-4 py-2.5 bg-paper-2 border-t border-rule flex justify-between items-center">
              <span className="text-xs text-ink-2">
                {connected ? 'Live stream active' : 'Syncing alerts'}
              </span>
              <Link
                to="/notifications"
                onClick={() => setOpen(false)}
                className="text-xs font-semibold text-accent-text hover:underline"
              >
                View all alerts
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

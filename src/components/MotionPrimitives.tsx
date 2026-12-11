import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

export interface SegmentedTabOption<T extends string> {
  id: T;
  label: string;
}

interface SegmentedTabsProps<T extends string> {
  options: readonly SegmentedTabOption<NoInfer<T>>[];
  value: T;
  onChange: (value: NoInfer<T>) => void;
  layoutId: string;
  ariaLabel?: string;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  ariaLabel = 'Filter options',
}: SegmentedTabsProps<T>) {
  const prefersReduced = useReducedMotion();

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex flex-wrap gap-1 bg-paper-2 border border-rule p-1 rounded-lg w-fit"
    >
      {options.map((tab) => {
        const isActive = value === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(tab.id)}
            className={`relative px-3.5 py-1.5 rounded-md text-xs font-semibold min-h-[36px] transition-colors ${
              isActive ? 'text-accent-text' : 'text-ink-2 hover:text-ink'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={
                  prefersReduced
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 460, damping: 36 }
                }
                className="absolute inset-0 rounded-md bg-surface border border-rule shadow-xs"
              />
            )}
            <span className="relative z-10">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Isolated perpetual live indicator for active shifts or live telemetry streams.
 * Memoized so parent layouts never re-render.
 */
export const LiveStatusDot: React.FC<{ active?: boolean; tone?: 'success' | 'accent' }> = React.memo(
  ({ active = true, tone = 'success' }) => {
    const dotBg = tone === 'success' ? 'bg-success' : 'bg-accent';
    return (
      <span className="relative inline-flex w-2.5 h-2.5 shrink-0 items-center justify-center" aria-hidden="true">
        {active && <span className={`insparx-live-ring absolute inset-0 rounded-full ${dotBg}`} />}
        <span className={`relative w-2 h-2 rounded-full ${active ? dotBg : 'bg-muted'}`} />
      </span>
    );
  }
);
LiveStatusDot.displayName = 'LiveStatusDot';

import React from 'react';

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
    <div className="h-20 rounded-xl bg-paper-2 border border-rule" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
      <div className="h-64 rounded-xl bg-paper-2 border border-rule md:col-span-2" />
      <div className="h-64 rounded-xl bg-paper-2 border border-rule" />
    </div>
    <div className="h-52 rounded-xl bg-paper-2 border border-rule" />
  </div>
);

export const CardsSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Loading content">
    <div className="h-10 w-64 rounded-lg bg-paper-2" />
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-32 rounded-xl bg-paper-2 border border-rule" />
      ))}
    </div>
    <div className="h-24 rounded-xl bg-paper-2 border border-rule" />
    <div className="h-24 rounded-xl bg-paper-2 border border-rule" />
  </div>
);

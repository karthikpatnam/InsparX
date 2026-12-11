import React from 'react';

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
    <div className="h-20 rounded-2xl bg-surface-container-high" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div className="h-72 rounded-3xl bg-surface-container-high" />
      <div className="h-72 rounded-3xl bg-surface-container-high md:col-span-2" />
    </div>
    <div className="h-56 rounded-3xl bg-surface-container-high" />
  </div>
);

export const CardsSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading content">
    <div className="h-12 w-64 rounded-2xl bg-surface-container-high" />
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-36 rounded-3xl bg-surface-container-high" />
      ))}
    </div>
    <div className="h-28 rounded-2xl bg-surface-container-high" />
    <div className="h-28 rounded-2xl bg-surface-container-high" />
  </div>
);

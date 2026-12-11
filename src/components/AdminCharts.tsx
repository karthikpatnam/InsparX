import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface AnalyticsPayload {
  claimsByStatus: Record<string, number>;
  riskTierDistribution: Record<string, number>;
  dailySeries: Array<{ date: string; label: string; claimsCount: number; payoutsAmount: number }>;
}

export const AdminCharts: React.FC<{ analytics: AnalyticsPayload }> = ({ analytics }) => {
  const statusData = Object.entries(analytics.claimsByStatus || {}).map(([name, count]) => ({
    name,
    count,
  }));
  const riskData = Object.entries(analytics.riskTierDistribution || {}).map(([name, count]) => ({
    name,
    count,
  }));

  const tooltipStyle = {
    backgroundColor: 'var(--insparx-surface)',
    borderColor: 'var(--insparx-rule)',
    borderRadius: '8px',
    color: 'var(--insparx-ink)',
    fontSize: '12px',
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="insparx-card p-5 lg:col-span-1">
        <h3 className="font-headline font-bold text-sm text-ink mb-3">14-Day Payouts (₹ IST)</h3>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={analytics.dailySeries || []} margin={{ top: 6, right: 16, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--insparx-chart-grid)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--insparx-chart-axis)' }} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--insparx-chart-axis)' }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Area
                type="monotone"
                dataKey="payoutsAmount"
                name="Payouts (₹)"
                stroke="var(--insparx-chart-series-1)"
                fill="var(--insparx-chart-series-1)"
                fillOpacity={0.16}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="insparx-card p-5">
        <h3 className="font-headline font-bold text-sm text-ink mb-3">Claims by Status</h3>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={statusData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--insparx-chart-grid)" />
              <XAxis dataKey="name" interval={0} tick={{ fontSize: 10, fill: 'var(--insparx-chart-axis)' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--insparx-chart-axis)' }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" name="Claims" fill="var(--insparx-chart-series-2)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="insparx-card p-5">
        <h3 className="font-headline font-bold text-sm text-ink mb-3">Policy Risk Tiers</h3>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={riskData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--insparx-chart-grid)" />
              <XAxis dataKey="name" interval={0} tick={{ fontSize: 10, fill: 'var(--insparx-chart-axis)' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--insparx-chart-axis)' }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" name="Policies" fill="var(--insparx-chart-series-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default AdminCharts;

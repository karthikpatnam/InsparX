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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40 shadow-sm lg:col-span-1">
        <h3 className="font-headline font-bold text-sm text-on-surface mb-3">14-Day Payouts (₹ IST)</h3>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={analytics.dailySeries || []} margin={{ top: 6, right: 18, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(115,118,134,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#515f74' }} />
              <YAxis tick={{ fontSize: 10, fill: '#515f74' }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="payoutsAmount"
                name="Payouts (₹)"
                stroke="#1a56db"
                fill="#1a56db"
                fillOpacity={0.18}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40 shadow-sm">
        <h3 className="font-headline font-bold text-sm text-on-surface mb-3">Claims by Status</h3>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={statusData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(115,118,134,0.2)" />
              <XAxis dataKey="name" interval={0} tick={{ fontSize: 9, fill: '#64748b' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#515f74' }} />
              <Tooltip />
              <Bar dataKey="count" name="Claims" fill="#059669" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40 shadow-sm">
        <h3 className="font-headline font-bold text-sm text-on-surface mb-3">Policy Risk Tiers</h3>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={riskData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(115,118,134,0.2)" />
              <XAxis dataKey="name" interval={0} tick={{ fontSize: 9, fill: '#64748b' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#515f74' }} />
              <Tooltip />
              <Bar dataKey="count" name="Policies" fill="#1a56db" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default AdminCharts;

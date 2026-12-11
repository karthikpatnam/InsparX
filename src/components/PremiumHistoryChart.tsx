import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface PremiumLog {
  date: string;
  amount: number;
  status: string;
  riskTier: string;
}

export const PremiumHistoryChart: React.FC<{ data: PremiumLog[] }> = ({ data }) => {
  const chartData = [...data].reverse();
  if (chartData.length === 0) return null;

  return (
    <div className="h-48 w-full mb-4 bg-paper-2 border border-rule rounded-lg p-3">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--insparx-chart-grid)" />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--insparx-chart-axis)' }} />
          <YAxis tick={{ fontSize: 11, fill: 'var(--insparx-chart-axis)' }} unit="₹" />
          <Tooltip
            formatter={(value: unknown) => [`₹${value}/wk`, 'Weekly Premium']}
            contentStyle={{
              backgroundColor: 'var(--insparx-surface)',
              borderColor: 'var(--insparx-rule)',
              borderRadius: '8px',
              color: 'var(--insparx-ink)',
              fontSize: '12px',
            }}
          />
          <Line
            type="monotone"
            dataKey="amount"
            stroke="var(--insparx-chart-series-1)"
            strokeWidth={2.5}
            dot={{ r: 3.5, fill: 'var(--insparx-chart-series-1)' }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default PremiumHistoryChart;

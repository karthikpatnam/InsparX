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
    <div className="h-48 w-full mb-4 bg-surface-container-low rounded-2xl p-3">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(115,118,134,0.2)" />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#515f74' }} />
          <YAxis tick={{ fontSize: 11, fill: '#515f74' }} unit="₹" />
          <Tooltip
            formatter={(value: unknown) => [`₹${value}/wk`, 'Weekly Premium']}
            contentStyle={{
              borderRadius: '12px',
              border: 'none',
              boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
              fontSize: '12px',
            }}
          />
          <Line
            type="monotone"
            dataKey="amount"
            stroke="#1a56db"
            strokeWidth={3}
            dot={{ r: 4, fill: '#003fb1' }}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default PremiumHistoryChart;

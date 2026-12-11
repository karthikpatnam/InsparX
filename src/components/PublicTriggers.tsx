import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icons } from './Icons';
import { api } from '../services/api';

export const PublicTriggers: React.FC<{ isLoggedIn?: boolean }> = ({ isLoggedIn = false }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = async () => {
    setError(null);
    try {
      const res = await api.getPublicTriggers();
      setData(res);
    } catch (err) {
      setError((err as Error).message || 'Failed to load public trigger log');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  return (
    <div className="min-h-screen bg-background text-on-surface p-4 md:p-8 max-w-6xl mx-auto space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant/40 pb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center">
            <Icons.ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-headline font-extrabold text-2xl md:text-3xl text-on-surface">
              InsparX Public Transparency Log
            </h1>
            <p className="text-xs text-secondary">
              Verifiable record of every parametric weather & AQI trigger fired across Indian cities. No personal data.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadLogs}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-surface-container-low text-xs font-bold flex items-center gap-1.5"
          >
            <Icons.RefreshCw className="w-3.5 h-3.5 text-primary" /> Refresh
          </button>
          <Link
            to="/"
            className="min-h-[42px] px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold flex items-center gap-1.5"
          >
            {isLoggedIn ? 'Back to Home' : 'Sign In'}
          </Link>
        </div>
      </header>

      {loading ? (
        <div className="p-12 text-center text-secondary text-sm">Loading public trigger ledger...</div>
      ) : error ? (
        <div className="p-8 text-center text-error font-bold bg-surface-container-lowest rounded-3xl">{error}</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40">
              <p className="text-xs font-bold text-secondary uppercase">Total Triggers Fired</p>
              <p className="font-headline font-extrabold text-3xl text-on-surface mt-1">{data.totalEvents}</p>
            </div>
            <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40">
              <p className="text-xs font-bold text-secondary uppercase">Total Workers Paid</p>
              <p className="font-headline font-extrabold text-3xl text-emerald-600 mt-1">{data.totalWorkersPaid}</p>
            </div>
            <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40">
              <p className="text-xs font-bold text-secondary uppercase">Active Rule Version</p>
              <p className="font-headline font-extrabold text-3xl text-primary mt-1">
                v{data.activeRuleVersion?.version || 1}
              </p>
            </div>
          </div>

          <section className="bg-surface-container-lowest rounded-3xl border border-outline-variant/40 overflow-hidden">
            <div className="px-6 py-4 border-b border-outline-variant/40 flex items-center justify-between">
              <h2 className="font-headline font-bold text-lg text-on-surface">Fired Parametric Events</h2>
              <span className="text-xs text-secondary font-semibold">Aggregate counts only</span>
            </div>
            {(data.logs || []).length === 0 ? (
              <div className="p-10 text-center text-sm text-secondary">
                No parametric trigger events have fired yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container-low text-secondary uppercase">
                    <tr>
                      <th className="px-4 py-3">City</th>
                      <th className="px-4 py-3">Trigger / Metric</th>
                      <th className="px-4 py-3">Observed</th>
                      <th className="px-4 py-3">Threshold</th>
                      <th className="px-4 py-3">Data Source</th>
                      <th className="px-4 py-3">Fired At (IST)</th>
                      <th className="px-4 py-3 text-right">Workers Paid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/30">
                    {data.logs.map((log: any) => (
                      <tr key={log.id} className="hover:bg-surface-container-low/50">
                        <td className="px-4 py-3 font-bold text-on-surface">{log.city}</td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-primary">{log.triggerName}</span>
                          <span className="block text-[11px] text-secondary">{log.metric}</span>
                        </td>
                        <td className="px-4 py-3 font-extrabold text-on-surface">
                          {log.observedValue} {log.unit}
                        </td>
                        <td className="px-4 py-3 text-secondary">
                          ≥ {log.threshold} {log.unit} (v{log.ruleVersion})
                        </td>
                        <td className="px-4 py-3">{log.dataSource}</td>
                        <td className="px-4 py-3 text-secondary">
                          {new Date(log.firedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </td>
                        <td className="px-4 py-3 text-right font-extrabold text-emerald-600">
                          {log.workersPaid}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};

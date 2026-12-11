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
    <div className="min-h-screen bg-paper text-ink p-4 md:p-8 max-w-6xl mx-auto space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-rule pb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-accent text-accent-ink flex items-center justify-center shrink-0">
            <Icons.ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-headline font-bold text-2xl md:text-3xl text-ink tracking-tight">
              InsparX Public Transparency Log
            </h1>
            <p className="text-xs text-ink-2 mt-0.5">
              Verifiable record of every parametric weather and AQI trigger fired across Indian cities. No personal data.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadLogs}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-rule bg-surface hover:bg-paper-2 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Icons.RefreshCw className="w-3.5 h-3.5 text-accent-text" />
            <span>Refresh</span>
          </button>
          <Link
            to="/"
            className="min-h-[40px] px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            {isLoggedIn ? 'Back to Home' : 'Sign In'}
          </Link>
        </div>
      </header>

      {loading ? (
        <div className="p-12 text-center text-ink-2 text-sm">Loading public trigger ledger…</div>
      ) : error ? (
        <div className="p-8 text-center text-error-ink font-semibold insparx-card border-error-rule">{error}</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 border border-rule rounded-xl overflow-hidden bg-surface divide-y sm:divide-y-0 sm:divide-x divide-rule">
            <div className="p-5">
              <p className="text-xs font-medium text-ink-2">Total Triggers Fired</p>
              <p className="font-headline font-bold text-3xl text-ink mt-1 tabular-nums">{data.totalEvents}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-ink-2">Total Workers Paid</p>
              <p className="font-headline font-bold text-3xl text-success-ink mt-1 tabular-nums">{data.totalWorkersPaid}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-ink-2">Active Rule Version</p>
              <p className="font-headline font-bold text-3xl text-accent-text mt-1 tabular-nums">
                v{data.activeRuleVersion?.version || 1}
              </p>
            </div>
          </div>

          <section className="insparx-card overflow-hidden">
            <div className="px-6 py-4 border-b border-rule flex items-center justify-between">
              <h2 className="font-headline font-bold text-base text-ink">Fired Parametric Events</h2>
              <span className="text-xs text-ink-2 font-medium">Aggregate counts only</span>
            </div>
            {(data.logs || []).length === 0 ? (
              <div className="p-10 text-center text-sm text-ink-2">
                No parametric trigger events have fired yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-paper-2 border-b border-rule text-ink-2 font-semibold">
                    <tr>
                      <th className="px-4 py-3 whitespace-nowrap">City</th>
                      <th className="px-4 py-3 whitespace-nowrap">Trigger / Metric</th>
                      <th className="px-4 py-3 whitespace-nowrap">Observed</th>
                      <th className="px-4 py-3 whitespace-nowrap">Threshold</th>
                      <th className="px-4 py-3 whitespace-nowrap">Data Source</th>
                      <th className="px-4 py-3 whitespace-nowrap">Fired At (IST)</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Workers Paid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule tabular-nums">
                    {data.logs.map((log: any) => (
                      <tr key={log.id} className="hover:bg-paper-2/50 transition-colors">
                        <td className="px-4 py-3 font-semibold text-ink">{log.city}</td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-accent-text">{log.triggerName}</span>
                          <span className="block text-xs text-ink-2">{log.metric}</span>
                        </td>
                        <td className="px-4 py-3 font-bold text-ink">
                          {log.observedValue} {log.unit}
                        </td>
                        <td className="px-4 py-3 text-ink-2">
                          ≥ {log.threshold} {log.unit} (v{log.ruleVersion})
                        </td>
                        <td className="px-4 py-3 text-ink">{log.dataSource}</td>
                        <td className="px-4 py-3 text-ink-2 whitespace-nowrap">
                          {new Date(log.firedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-success-ink">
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

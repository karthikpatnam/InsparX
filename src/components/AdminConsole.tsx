import React, { Suspense, lazy, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { CardsSkeleton } from './Skeletons';
import { api } from '../services/api';

const AdminCharts = lazy(() => import('./AdminCharts'));

const CITIES = ['Mumbai', 'Delhi', 'Bengaluru', 'Hyderabad', 'Chennai', 'Kolkata', 'Pune', 'Kurnool'];
const EVENTS = ['HEAVY_RAIN', 'HEATWAVE', 'SEVERE_AQI', 'STORM', 'CLEAR'] as const;

export const AdminConsole: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [simCity, setSimCity] = useState('Mumbai');
  const [simEvent, setSimEvent] = useState<(typeof EVENTS)[number]>('HEAVY_RAIN');
  const [simMinutes, setSimMinutes] = useState(60);
  const [simRunning, setSimRunning] = useState(false);
  const [sweepRunning, setSweepRunning] = useState(false);
  const [activeTab, setActiveTab] = useState<'operations' | 'fraud' | 'rules'>('operations');
  const [fraudUsers, setFraudUsers] = useState<any[]>([]);
  const [ruleVersions, setRuleVersions] = useState<any[]>([]);
  const [draftRules, setDraftRules] = useState<any[]>([]);
  const [ruleReason, setRuleReason] = useState('');
  const [dryRunResult, setDryRunResult] = useState<any>(null);
  const [busyRuleAction, setBusyRuleAction] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setError(null);
    try {
      const [overviewRes, analyticsRes, logsRes, fraudRes, rulesRes] = await Promise.all([
        api.getAdminOverview(),
        api.getAdminAnalytics(),
        api.getAdminAuditLogs(),
        api.getAdminFraud().catch(() => ({ users: [] })),
        api.getTriggerRules().catch(() => ({ activeVersion: null, versions: [] })),
      ]);
      setData(overviewRes);
      setAnalytics(analyticsRes);
      setAuditLogs(logsRes.logs || []);
      setFraudUsers(fraudRes.users || []);
      setRuleVersions(rulesRes.versions || []);
      if (rulesRes.activeVersion?.rules) {
        setDraftRules(rulesRes.activeVersion.rules.map((r: any) => ({ ...r })));
      }
    } catch (err) {
      const msg = (err as Error).message || 'Failed to load admin console';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleDecision = async (claimId: string, action: 'APPROVE' | 'REJECT' | 'PAYOUT') => {
    setBusyClaimId(claimId);
    try {
      await api.adminClaimDecision(claimId, action, decisionNote.trim() || undefined);
      setDecisionNote('');
      await loadAll();
      toast.success(`Claim ${action.toLowerCase()} applied`);
    } catch (err) {
      const msg = (err as Error).message || 'Failed to apply decision';
      toast.error(msg);
    } finally {
      setBusyClaimId(null);
    }
  };

  const handleSimulateEvent = async () => {
    setSimRunning(true);
    try {
      const res = await api.simulateWeatherEvent({
        city: simCity,
        event: simEvent,
        minutes: simMinutes,
      });
      toast.success(
        `Simulated ${simEvent} in ${simCity}: ${res.sweepResult?.claimsCreated?.length || 0} zero-touch claim(s) created.`
      );
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message || 'Simulation failed');
    } finally {
      setSimRunning(false);
    }
  };

  const handleRunSweep = async () => {
    setSweepRunning(true);
    try {
      const res = await api.runParametricSweep();
      toast.success(
        `Sweep completed: ${res.sweepResult?.citiesChecked?.length || 0} cities checked, ${
          res.sweepResult?.claimsCreated?.length || 0
        } claim(s) created.`
      );
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message || 'Sweep failed');
    } finally {
      setSweepRunning(false);
    }
  };

  const handleDownloadCsv = async () => {
    try {
      await api.downloadClaimsCsv();
      toast.success('Downloaded claims CSV');
    } catch (err) {
      toast.error((err as Error).message || 'Failed to download CSV');
    }
  };

  const handleToggleFreeze = async (userId: string, currentlyFrozen: boolean) => {
    try {
      await api.freezeUserPayouts(
        userId,
        !currentlyFrozen,
        !currentlyFrozen ? 'Frozen from Risk & Fraud tab' : 'Unfrozen after review'
      );
      toast.success(!currentlyFrozen ? 'Payouts frozen & logged to audit log' : 'Payouts restored');
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message || 'Failed to update payout freeze');
    }
  };

  const handleDryRunRules = async () => {
    setBusyRuleAction(true);
    try {
      const res = await api.dryRunTriggerRules(draftRules);
      setDryRunResult(res.dryRun);
      toast.success(`Dry run evaluated ${res.dryRun.simulatedWorkersPaid} projected payout(s)`);
    } catch (err) {
      toast.error((err as Error).message || 'Dry run failed');
    } finally {
      setBusyRuleAction(false);
    }
  };

  const handlePublishRules = async () => {
    if (ruleReason.trim().length < 3) {
      toast.error('Please enter a reason for changing the trigger rules.');
      return;
    }
    setBusyRuleAction(true);
    try {
      const res = await api.publishTriggerRules(draftRules, ruleReason.trim());
      setRuleReason('');
      toast.success(`Published trigger rule version v${res.activeVersion?.version}`);
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message || 'Failed to publish rules');
    } finally {
      setBusyRuleAction(false);
    }
  };

  if (loading) return <CardsSkeleton count={4} />;
  if (error && !data) {
    return (
      <div className="p-8 text-center space-y-4 bg-surface-container-lowest rounded-3xl border border-error/20">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error font-bold">{error}</p>
        <button onClick={loadAll} className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-bold min-h-[44px]">
          Retry
        </button>
      </div>
    );
  }

  const userById = new Map<string, any>();
  for (const u of data.users || []) userById.set(u.id, u);
  const policyByUser = new Map<string, any>();
  for (const p of data.policies || []) policyByUser.set(p.userId, p);

  const allClaims: any[] = data.claims || [];
  const reviewQueue = allClaims.filter(
    (c) => (c.status === 'PENDING' || c.status === 'PROCESSING') && c.reviewRequired
  );
  const otherClaims = allClaims.filter(
    (c) => !((c.status === 'PENDING' || c.status === 'PROCESSING') && c.reviewRequired)
  );
  const orderedClaims = [...reviewQueue, ...otherClaims];

  return (
    <div className="space-y-8">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#081633] text-white text-[11px] font-bold mb-3">
            <Icons.ShieldCheck className="w-3.5 h-3.5" />
            Admin Operations Console ({data.databaseMode})
          </div>
          <h1 className="font-headline font-extrabold text-3xl md:text-4xl text-on-surface tracking-tight">
            Platform Risk & Claims Control
          </h1>
          <p className="text-secondary text-sm md:text-base mt-1">
            Audit telemetry, simulate parametric weather triggers, moderate claims, and export ledgers.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleRunSweep}
            disabled={sweepRunning}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-primary text-on-primary font-bold text-xs flex items-center gap-2 disabled:opacity-50"
          >
            <Icons.Zap className="w-4 h-4" />
            {sweepRunning ? 'Sweeping...' : 'Run sweep now'}
          </button>
          <button
            onClick={handleDownloadCsv}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container-high font-bold text-xs text-on-surface flex items-center gap-2"
          >
            <Icons.Download className="w-4 h-4 text-primary" />
            Download CSV
          </button>
          <button
            onClick={loadAll}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container-high font-bold text-xs text-on-surface flex items-center gap-2"
          >
            <Icons.RefreshCw className="w-4 h-4 text-primary" />
            Refresh
          </button>
        </div>
      </section>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Registered Workers" value={String(data.totalUsers)} icon={<Icons.User />} tone="primary" />
        <KpiCard
          label="Active Policies"
          value={String(data.activePoliciesCount)}
          icon={<Icons.ShieldCheck />}
          tone="emerald"
        />
        <KpiCard
          label="Review Queue / Pending"
          value={`${data.reviewQueueCount ?? 0} / ${data.pendingClaimsCount}`}
          icon={<Icons.Clock />}
          tone="amber"
        />
        <KpiCard
          label="Total Disbursed"
          value={`₹${Number(data.totalPaidOut || 0).toLocaleString('en-IN')}`}
          icon={<Icons.IndianRupee />}
          tone="cobalt"
        />
        {analytics && (
          <>
            <KpiCard
              label="Weekly Premium Pool"
              value={`₹${Number(analytics.weeklyPremiumPool || 0).toLocaleString('en-IN')}`}
              icon={<Icons.TrendingUp />}
              tone="primary"
            />
            <KpiCard
              label="30d Loss Ratio"
              value={`${analytics.lossRatio30d ?? 0}%`}
              icon={<Icons.Radar />}
              tone="amber"
            />
            <KpiCard
              label="Zero-Touch Share"
              value={`${analytics.zeroTouchShare ?? 0}%`}
              icon={<Icons.Zap />}
              tone="emerald"
            />
            <KpiCard
              label="Live SSE Clients"
              value={String(data.liveConnections ?? 0)}
              icon={<Icons.Bell />}
              tone="cobalt"
            />
            {analytics.ledgerMetrics && (
              <>
                <KpiCard
                  label="Ledger Premiums"
                  value={`₹${Number(analytics.ledgerMetrics.premiumCollected || 0).toLocaleString('en-IN')}`}
                  icon={<Icons.Wallet />}
                  tone="primary"
                />
                <KpiCard
                  label="Ledger Payouts / Loss"
                  value={`₹${Number(analytics.ledgerMetrics.payoutsDisbursed || 0).toLocaleString('en-IN')} (${analytics.ledgerMetrics.lossRatioPct}%)`}
                  icon={<Icons.TrendingUp />}
                  tone="emerald"
                />
              </>
            )}
          </>
        )}
      </div>

      {/* Console Sub-Navigation Tabs */}
      <div className="flex flex-wrap gap-2 bg-surface-container-low p-1.5 rounded-2xl w-fit">
        {(
          [
            { id: 'operations', label: 'Operations & Claims' },
            { id: 'fraud', label: `Risk & Fraud (${fraudUsers.filter((u) => u.fraudScore >= 70).length} high)` },
            { id: 'rules', label: `Trigger Rules (v${ruleVersions[0]?.version ?? 1})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all min-h-[40px] ${
              activeTab === tab.id ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-secondary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'fraud' && (
        <section className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/40 space-y-4">
          <div>
            <h2 className="font-headline font-bold text-xl text-on-surface">Risk & Fraud Anomaly Ranking</h2>
            <p className="text-xs text-secondary">
              Users ranked by claim velocity, dry-day mismatches, duplicate photo pHashes, shared devices/IPs, early payouts, and repeated rejections. Scores ≥ 70 force human review.
            </p>
          </div>
          <div className="space-y-3">
            {fraudUsers.map((u) => (
              <div
                key={u.userId}
                className="p-4 rounded-2xl bg-surface-container-low flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-headline font-bold text-on-surface">{u.name}</span>
                    <span className="text-xs text-secondary">{u.email || u.phone} • {u.city}</span>
                    <span
                      className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${
                        u.fraudScore >= 70
                          ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                          : u.fraudScore >= 40
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      Fraud Score: {u.fraudScore}/100
                    </span>
                    {u.payoutsFrozen && (
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-red-600 text-white">
                        Payouts Frozen
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(u.signals || []).length === 0 ? (
                      <span className="text-[11px] text-secondary">No anomaly signals detected</span>
                    ) : (
                      u.signals.map((s: any) => (
                        <span
                          key={s.code}
                          title={s.detail}
                          className="text-[10px] font-bold px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant/50 text-on-surface"
                        >
                          {s.label} (+{s.weight})
                        </span>
                      ))
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleFreeze(u.userId, u.payoutsFrozen)}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold shrink-0 ${
                    u.payoutsFrozen
                      ? 'bg-emerald-600 text-white'
                      : 'bg-red-600 text-white hover:bg-red-700'
                  }`}
                >
                  {u.payoutsFrozen ? 'Unfreeze Payouts' : 'Freeze Payouts'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'rules' && (
        <section className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/40 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-headline font-bold text-xl text-on-surface">
                Versioned Parametric Trigger Rules
              </h2>
              <p className="text-xs text-secondary">
                Changes apply only to triggers evaluated after publishing; past claims retain their original snapshots.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDryRunRules}
              disabled={busyRuleAction}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container-high text-xs font-bold text-primary"
            >
              Dry Run (Last 7 Days)
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {draftRules.map((rule, idx) => (
              <div key={rule.id} className="p-4 rounded-2xl bg-surface-container-low space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-headline font-bold text-sm text-on-surface">{rule.name}</span>
                  <span className="text-[10px] font-bold text-primary uppercase">{rule.id}</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="text-[10px] font-bold text-secondary uppercase">
                      Threshold ({rule.unit})
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={rule.baseThreshold}
                      onChange={(e) => {
                        const next = [...draftRules];
                        next[idx] = { ...next[idx], baseThreshold: Number(e.target.value) };
                        setDraftRules(next);
                      }}
                      className="w-full mt-1 bg-surface-container-lowest rounded-xl p-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-secondary uppercase">Lost Hours</label>
                    <input
                      type="number"
                      step="0.5"
                      value={rule.baseLostHours}
                      onChange={(e) => {
                        const next = [...draftRules];
                        next[idx] = { ...next[idx], baseLostHours: Number(e.target.value) };
                        setDraftRules(next);
                      }}
                      className="w-full mt-1 bg-surface-container-lowest rounded-xl p-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-secondary uppercase">IST Start Hr (0-23)</label>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={rule.activeHoursStart ?? 0}
                      onChange={(e) => {
                        const next = [...draftRules];
                        next[idx] = { ...next[idx], activeHoursStart: Number(e.target.value) };
                        setDraftRules(next);
                      }}
                      className="w-full mt-1 bg-surface-container-lowest rounded-xl p-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-secondary uppercase">Min Tier</label>
                    <select
                      value={rule.minimumTier}
                      onChange={(e) => {
                        const next = [...draftRules];
                        next[idx] = { ...next[idx], minimumTier: e.target.value };
                        setDraftRules(next);
                      }}
                      className="w-full mt-1 bg-surface-container-lowest rounded-xl p-2 font-bold"
                    >
                      <option value="Essential">Essential</option>
                      <option value="Shield Plus">Shield Plus</option>
                      <option value="Sanctuary Pro">Sanctuary Pro</option>
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {dryRunResult && (
            <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs text-blue-950 dark:text-blue-200 space-y-1">
              <p className="font-bold">
                Dry Run Projection (Last 7 Days): {dryRunResult.simulatedWorkersPaid} worker(s) would be paid · Total ₹{dryRunResult.simulatedPayoutTotal}
              </p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={ruleReason}
              onChange={(e) => setRuleReason(e.target.value)}
              placeholder="Reason for rule change (required for audit trail)..."
              className="flex-1 bg-surface-container-low rounded-xl px-4 py-3 text-xs font-semibold"
            />
            <button
              type="button"
              onClick={handlePublishRules}
              disabled={busyRuleAction}
              className="min-h-[44px] px-6 py-2.5 rounded-xl luminous-gradient text-white text-xs font-bold disabled:opacity-50"
            >
              Publish New Version
            </button>
          </div>

          {ruleVersions.length > 0 && (
            <div className="pt-2 space-y-2">
              <p className="text-xs font-bold text-secondary uppercase">Rule Version History</p>
              {ruleVersions.slice(0, 5).map((v) => (
                <div key={v.id} className="p-3 rounded-xl bg-surface-container-low flex justify-between text-xs">
                  <div>
                    <span className="font-bold text-primary">v{v.version}</span> • {v.reason}
                  </div>
                  <span className="text-secondary">
                    {v.createdByEmail || v.createdBy} • {new Date(v.createdAt).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'operations' && (
        <>

      {/* Simulate Weather Event Panel */}
      <section className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/40 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-headline font-bold text-lg text-on-surface">Simulate Weather Event & Sweep</h2>
            <p className="text-xs text-secondary">
              Triggers an immediate parametric city sweep and pushes live SSE alerts to affected riders.
            </p>
          </div>
          {data.activeSimulations?.length > 0 && (
            <span className="text-xs font-bold text-amber-800 bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 px-3 py-1 rounded-full">
              {data.activeSimulations.length} active simulation(s)
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label htmlFor="sim-city" className="text-[10px] font-bold text-secondary uppercase">
              City
            </label>
            <select
              id="sim-city"
              value={simCity}
              onChange={(e) => setSimCity(e.target.value)}
              className="w-full mt-1 bg-surface-container-low rounded-xl p-3 text-sm font-bold"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sim-event" className="text-[10px] font-bold text-secondary uppercase">
              Event
            </label>
            <select
              id="sim-event"
              value={simEvent}
              onChange={(e) => setSimEvent(e.target.value as (typeof EVENTS)[number])}
              className="w-full mt-1 bg-surface-container-low rounded-xl p-3 text-sm font-bold"
            >
              {EVENTS.map((ev) => (
                <option key={ev} value={ev}>
                  {ev}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sim-minutes" className="text-[10px] font-bold text-secondary uppercase">
              Duration (min)
            </label>
            <input
              id="sim-minutes"
              type="number"
              min={1}
              max={1440}
              value={simMinutes}
              onChange={(e) => setSimMinutes(Number(e.target.value))}
              className="w-full mt-1 bg-surface-container-low rounded-xl p-3 text-sm font-bold"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={handleSimulateEvent}
              disabled={simRunning}
              className="w-full min-h-[46px] luminous-gradient text-white rounded-xl font-bold text-xs disabled:opacity-50"
            >
              {simRunning ? 'Simulating...' : 'Trigger Event & Sweep'}
            </button>
          </div>
        </div>
      </section>

      {/* Recharts Analytics */}
      {analytics && (
        <Suspense
          fallback={
            <div className="h-52 bg-surface-container-lowest rounded-2xl flex items-center justify-center text-xs text-secondary">
              Loading analytics charts...
            </div>
          }
        >
          <AdminCharts analytics={analytics} />
        </Suspense>
      )}

      {/* Claims Moderation Queue (Review Queue First) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-headline font-bold text-xl text-on-surface">
              Claims Moderation Queue ({reviewQueue.length} escalated)
            </h2>
            <p className="text-xs text-secondary">
              Human-review claims appear first. Actions follow the strict state machine (PAYOUT requires APPROVED).
            </p>
          </div>
          <input
            type="text"
            value={decisionNote}
            onChange={(e) => setDecisionNote(e.target.value)}
            placeholder="Optional admin decision note..."
            className="bg-surface-container-low rounded-xl px-3.5 py-2 text-xs font-medium w-full sm:w-64"
          />
        </div>

        <div className="space-y-3">
          {orderedClaims.map((claim: any) => {
            const owner = userById.get(claim.userId);
            const busy = busyClaimId === claim.id;
            const canApprove = claim.status === 'PENDING' || claim.status === 'PROCESSING';
            const canReject =
              claim.status === 'PENDING' || claim.status === 'PROCESSING' || claim.status === 'APPROVED';
            const canPayout = claim.status === 'APPROVED';

            return (
              <div
                key={claim.id}
                className={`bg-surface-container-lowest p-5 rounded-2xl shadow-sm border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  claim.reviewRequired && (claim.status === 'PENDING' || claim.status === 'PROCESSING')
                    ? 'border-purple-300'
                    : 'border-outline-variant/40'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-headline font-bold text-on-surface">{claim.title}</span>
                    <span className="text-[10px] font-bold bg-surface-container-low px-2 py-0.5 rounded text-secondary">
                      {claim.claimNumber}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                        claim.status === 'PAID' || claim.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : claim.status === 'REJECTED'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {claim.status}
                    </span>
                    {claim.reviewRequired && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-800">
                        Review Queue
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-secondary">
                    Worker: <strong>{owner?.name || owner?.email || owner?.phone || 'Unknown'}</strong> (
                    {owner?.city || '—'}) • {claim.detail}
                  </p>
                  {typeof claim.fraudScore === 'number' && claim.fraudScore > 0 && (
                    <p className="text-[11px] font-bold text-red-700">
                      Fraud Score: {claim.fraudScore}/100{' '}
                      {claim.fraudSignals?.length ? `(${claim.fraudSignals.map((s: any) => s.label).join(', ')})` : ''}
                    </p>
                  )}
                  {claim.aiVerification && (
                    <p className="text-[11px] text-primary font-semibold">
                      AI Vision: {claim.aiVerification.hazardType} · Severity {claim.aiVerification.severity}/10 ·{' '}
                      {claim.aiVerification.matchesClaim ? 'Matches' : 'Mismatch'} ({claim.aiVerification.source})
                    </p>
                  )}
                  {claim.evidencePhotos?.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {claim.evidencePhotos.map((p: any) => (
                        <div key={p.id} className="flex items-center gap-1.5 bg-surface-container-low px-2 py-1 rounded-lg">
                          <img src={p.url} alt={p.filename} className="w-8 h-8 rounded object-cover" />
                          {p.flags?.length > 0 && (
                            <span className="text-[10px] font-bold text-red-700 bg-red-100 px-1.5 py-0.5 rounded">
                              {p.flags.join(', ')}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-headline font-extrabold text-base text-on-surface mr-2">{claim.amount}</span>

                  {canApprove && (
                    <button
                      disabled={busy}
                      onClick={() => handleDecision(claim.id, 'APPROVE')}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Approve
                    </button>
                  )}

                  {canReject && (
                    <button
                      disabled={busy}
                      onClick={() => handleDecision(claim.id, 'REJECT')}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs font-bold hover:bg-red-100 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  )}

                  {canPayout && (
                    <button
                      disabled={busy}
                      onClick={() => handleDecision(claim.id, 'PAYOUT')}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#1D4ED8] text-white text-xs font-bold hover:bg-[#1E40AF] disabled:opacity-50"
                    >
                      Disburse UPI Payout
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Policyholders Directory */}
      <section className="space-y-4">
        <h2 className="font-headline font-bold text-xl text-on-surface">Policyholders & Risk Profiles</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data.users || []).map((u: any) => {
            const p = policyByUser.get(u.id);
            return (
              <div
                key={u.id}
                className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm border border-outline-variant/40 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-headline font-bold text-on-surface truncate">{u.name || 'Pending Onboarding'}</p>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        u.role === 'admin' ? 'bg-[#081633] text-white' : 'bg-primary/10 text-primary'
                      }`}
                    >
                      {u.role || 'worker'}
                    </span>
                  </div>
                  <p className="text-xs text-secondary truncate mt-0.5">
                    {u.email || (u.phone ? `+91 ${u.phone}` : u.id)} • {u.city || 'No city'} ({u.platform || 'Unassigned'})
                  </p>
                </div>
                {p ? (
                  <div className="text-right shrink-0">
                    <p className="font-headline font-extrabold text-primary text-sm">₹{p.dynamicPremium}/wk</p>
                    <p className="text-[10px] font-bold text-secondary">
                      {p.tier} • {p.riskTier} ({p.status})
                    </p>
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-secondary">No policy</span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Audit Log Table */}
      <section className="space-y-4">
        <h2 className="font-headline font-bold text-xl text-on-surface">Admin Audit Log</h2>
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/40 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-container-low text-secondary uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 font-bold">Time (IST)</th>
                <th className="px-4 py-3 font-bold">Actor</th>
                <th className="px-4 py-3 font-bold">Action</th>
                <th className="px-4 py-3 font-bold">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/40">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-secondary">
                    No admin audit logs recorded yet.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 whitespace-nowrap text-secondary">
                      {new Date(log.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-semibold text-on-surface">{log.actorEmail || log.actorUserId}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-bold">{log.action}</span>
                    </td>
                    <td className="px-4 py-3 text-on-surface-variant">{log.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
        </>
      )}
    </div>
  );
};

const KpiCard = ({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: string;
  icon: React.ReactElement<{ className?: string }>;
  tone: 'primary' | 'emerald' | 'amber' | 'cobalt';
}) => {
  const toneClass =
    tone === 'emerald'
      ? 'bg-emerald-50 text-emerald-700'
      : tone === 'amber'
      ? 'bg-amber-50 text-amber-700'
      : tone === 'cobalt'
      ? 'bg-[#081633] text-white'
      : 'bg-primary/10 text-primary';

  return (
    <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm border border-outline-variant/40">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${toneClass}`}>
        {React.cloneElement(icon, { className: 'w-5 h-5' })}
      </div>
      <p className="text-[11px] font-bold text-secondary uppercase tracking-wider">{label}</p>
      <p className="font-headline font-extrabold text-2xl text-on-surface mt-1">{value}</p>
    </div>
  );
};

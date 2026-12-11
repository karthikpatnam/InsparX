import React, { Suspense, lazy, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { CardsSkeleton } from './Skeletons';
import { SegmentedTabs } from './MotionPrimitives';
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
      toast.success(!currentlyFrozen ? 'Payouts frozen and logged to audit log' : 'Payouts restored');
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
      <div className="p-8 text-center space-y-4 insparx-card border-error-rule">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error-ink font-semibold">{error}</p>
        <button
          type="button"
          onClick={loadAll}
          className="px-5 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-sm font-semibold min-h-[44px] transition-colors"
        >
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
    <div className="space-y-6 insparx-stagger">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-brand-navy text-brand-navy-ink text-xs font-semibold mb-2">
            <Icons.ShieldCheck className="w-3.5 h-3.5" />
            Admin Operations Console ({data.databaseMode})
          </span>
          <h1 className="font-headline font-bold text-2xl md:text-3xl text-ink tracking-tight">
            Platform Risk &amp; Claims Control
          </h1>
          <p className="text-ink-2 text-sm md:text-base mt-1">
            Audit telemetry, simulate parametric weather triggers, moderate claims, and export ledgers.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleRunSweep}
            disabled={sweepRunning}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink font-semibold text-xs flex items-center gap-2 disabled:opacity-55 transition-colors whitespace-nowrap"
          >
            <Icons.Zap className="w-4 h-4" />
            <span>{sweepRunning ? 'Sweeping…' : 'Run sweep now'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="min-h-[42px] px-4 py-2 rounded-lg border border-rule bg-surface hover:bg-paper-2 font-semibold text-xs text-ink flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Icons.Download className="w-4 h-4 text-accent-text" />
            <span>Download CSV</span>
          </button>
          <button
            type="button"
            onClick={loadAll}
            className="min-h-[42px] px-4 py-2 rounded-lg border border-rule bg-surface hover:bg-paper-2 font-semibold text-xs text-ink flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Icons.RefreshCw className="w-4 h-4 text-accent-text" />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Registered Workers" value={String(data.totalUsers)} icon={<Icons.User />} tone="primary" />
        <KpiCard
          label="Active Policies"
          value={String(data.activePoliciesCount)}
          icon={<Icons.ShieldCheck />}
          tone="success"
        />
        <KpiCard
          label="Review Queue / Pending"
          value={`${data.reviewQueueCount ?? 0} / ${data.pendingClaimsCount}`}
          icon={<Icons.Clock />}
          tone="warning"
        />
        <KpiCard
          label="Total Disbursed"
          value={`₹${Number(data.totalPaidOut || 0).toLocaleString('en-IN')}`}
          icon={<Icons.IndianRupee />}
          tone="navy"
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
              tone="warning"
            />
            <KpiCard
              label="Zero-Touch Share"
              value={`${analytics.zeroTouchShare ?? 0}%`}
              icon={<Icons.Zap />}
              tone="success"
            />
            <KpiCard
              label="Live SSE Clients"
              value={String(data.liveConnections ?? 0)}
              icon={<Icons.Bell />}
              tone="navy"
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
                  tone="success"
                />
              </>
            )}
          </>
        )}
      </div>

      {/* Console Sub-Navigation Tabs */}
      <SegmentedTabs
        layoutId="admin-console-tab"
        ariaLabel="Admin console sections"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { id: 'operations', label: 'Operations & Claims' },
          { id: 'fraud', label: `Risk & Fraud (${fraudUsers.filter((u) => u.fraudScore >= 70).length} high)` },
          { id: 'rules', label: `Trigger Rules (v${ruleVersions[0]?.version ?? 1})` },
        ]}
      />

      {activeTab === 'fraud' && (
        <section className="insparx-card p-6 space-y-4">
          <div>
            <h2 className="font-headline font-bold text-lg text-ink">Risk &amp; Fraud Anomaly Ranking</h2>
            <p className="text-xs text-ink-2 mt-0.5">
              Users ranked by claim velocity, dry-day mismatches, duplicate photo pHashes, shared devices/IPs, early payouts, and repeated rejections. Scores ≥ 70 force human review.
            </p>
          </div>
          <div className="divide-y divide-rule border border-rule rounded-lg bg-paper-2">
            {fraudUsers.map((u) => (
              <div
                key={u.userId}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-headline font-bold text-ink">{u.name}</span>
                    <span className="text-xs text-ink-2">
                      {u.email || u.phone}, {u.city}
                    </span>
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded-md tabular-nums ${
                        u.fraudScore >= 70
                          ? 'bg-error-soft text-error-ink'
                          : u.fraudScore >= 40
                          ? 'bg-warning-soft text-warning-ink'
                          : 'bg-success-soft text-success-ink'
                      }`}
                    >
                      Fraud Score: {u.fraudScore}/100
                    </span>
                    {u.payoutsFrozen && (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-error text-accent-ink">
                        Payouts Frozen
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(u.signals || []).length === 0 ? (
                      <span className="text-xs text-ink-2">No anomaly signals detected</span>
                    ) : (
                      u.signals.map((s: any) => (
                        <span
                          key={s.code}
                          title={s.detail}
                          className="text-xs font-medium px-2 py-0.5 rounded bg-surface border border-rule text-ink tabular-nums"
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
                  className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                    u.payoutsFrozen
                      ? 'bg-success hover:bg-success-ink text-accent-ink'
                      : 'bg-error hover:bg-error-ink text-accent-ink'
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
        <section className="insparx-card p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-headline font-bold text-lg text-ink">
                Versioned Parametric Trigger Rules
              </h2>
              <p className="text-xs text-ink-2 mt-0.5">
                Changes apply only to triggers evaluated after publishing; past claims retain their original snapshots.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDryRunRules}
              disabled={busyRuleAction}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-rule bg-paper-2 hover:bg-paper-3 text-xs font-semibold text-accent-text transition-colors"
            >
              Dry Run (Last 7 Days)
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {draftRules.map((rule, idx) => (
              <div key={rule.id} className="p-4 rounded-lg bg-paper-2 border border-rule space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-headline font-bold text-sm text-ink">{rule.name}</span>
                  <span className="text-xs font-mono font-semibold text-accent-text">{rule.id}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-xs font-medium text-ink-2 mb-1">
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
                      className="w-full insparx-input bg-surface px-2.5 text-sm font-semibold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-2 mb-1">Lost Hours</label>
                    <input
                      type="number"
                      step="0.5"
                      value={rule.baseLostHours}
                      onChange={(e) => {
                        const next = [...draftRules];
                        next[idx] = { ...next[idx], baseLostHours: Number(e.target.value) };
                        setDraftRules(next);
                      }}
                      className="w-full insparx-input bg-surface px-2.5 text-sm font-semibold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-2 mb-1">IST Start Hr (0–23)</label>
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
                      className="w-full insparx-input bg-surface px-2.5 text-sm font-semibold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-2 mb-1">Min Tier</label>
                    <select
                      value={rule.minimumTier}
                      onChange={(e) => {
                        const next = [...draftRules];
                        next[idx] = { ...next[idx], minimumTier: e.target.value };
                        setDraftRules(next);
                      }}
                      className="w-full insparx-input bg-surface px-2.5 text-sm font-semibold"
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
            <div className="p-4 rounded-lg bg-info-soft border border-info-rule text-xs text-info-ink tabular-nums">
              <p className="font-semibold">
                Dry Run Projection (Last 7 Days): {dryRunResult.simulatedWorkersPaid} worker(s) would be paid, Total ₹{dryRunResult.simulatedPayoutTotal}
              </p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={ruleReason}
              onChange={(e) => setRuleReason(e.target.value)}
              placeholder="Reason for rule change (required for audit trail)…"
              className="flex-1 insparx-input px-3.5 text-sm"
            />
            <button
              type="button"
              onClick={handlePublishRules}
              disabled={busyRuleAction}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-xs font-semibold disabled:opacity-55 transition-colors whitespace-nowrap"
            >
              Publish New Version
            </button>
          </div>

          {ruleVersions.length > 0 && (
            <div className="pt-2 space-y-2">
              <p className="text-xs font-semibold text-ink-2">Rule Version History</p>
              <div className="divide-y divide-rule border border-rule rounded-lg bg-paper-2">
                {ruleVersions.slice(0, 5).map((v) => (
                  <div key={v.id} className="p-3 flex justify-between text-xs tabular-nums">
                    <div>
                      <span className="font-bold text-accent-text">v{v.version}</span>: {v.reason}
                    </div>
                    <span className="text-ink-2">
                      {v.createdByEmail || v.createdBy}, {new Date(v.createdAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {activeTab === 'operations' && (
        <>
          {/* Simulate Weather Event Panel */}
          <section className="insparx-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-headline font-bold text-lg text-ink">Simulate Weather Event &amp; Sweep</h2>
                <p className="text-xs text-ink-2 mt-0.5">
                  Triggers an immediate parametric city sweep and pushes live SSE alerts to affected riders.
                </p>
              </div>
              {data.activeSimulations?.length > 0 && (
                <span className="text-xs font-semibold text-warning-ink bg-warning-soft px-3 py-1 rounded-md tabular-nums">
                  {data.activeSimulations.length} active simulation(s)
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="sim-city" className="block text-xs font-semibold text-ink-2 mb-1">
                  City
                </label>
                <select
                  id="sim-city"
                  value={simCity}
                  onChange={(e) => setSimCity(e.target.value)}
                  className="w-full insparx-input px-3 text-sm font-semibold"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sim-event" className="block text-xs font-semibold text-ink-2 mb-1">
                  Event
                </label>
                <select
                  id="sim-event"
                  value={simEvent}
                  onChange={(e) => setSimEvent(e.target.value as (typeof EVENTS)[number])}
                  className="w-full insparx-input px-3 text-sm font-semibold"
                >
                  {EVENTS.map((ev) => (
                    <option key={ev} value={ev}>
                      {ev}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sim-minutes" className="block text-xs font-semibold text-ink-2 mb-1">
                  Duration (min)
                </label>
                <input
                  id="sim-minutes"
                  type="number"
                  min={1}
                  max={1440}
                  value={simMinutes}
                  onChange={(e) => setSimMinutes(Number(e.target.value))}
                  className="w-full insparx-input px-3 text-sm font-semibold tabular-nums"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={handleSimulateEvent}
                  disabled={simRunning}
                  className="w-full min-h-[44px] bg-accent hover:bg-accent-hover text-accent-ink rounded-lg font-semibold text-xs disabled:opacity-55 transition-colors"
                >
                  {simRunning ? 'Simulating…' : 'Trigger Event & Sweep'}
                </button>
              </div>
            </div>
          </section>

          {/* Recharts Analytics */}
          {analytics && (
            <Suspense
              fallback={
                <div className="h-52 insparx-card flex items-center justify-center text-xs text-ink-2">
                  Loading analytics charts…
                </div>
              }
            >
              <AdminCharts analytics={analytics} />
            </Suspense>
          )}

          {/* Claims Moderation Queue */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-headline font-bold text-lg text-ink tabular-nums">
                  Claims Moderation Queue ({reviewQueue.length} escalated)
                </h2>
                <p className="text-xs text-ink-2">
                  Human-review claims appear first. Actions follow the strict state machine (PAYOUT requires APPROVED).
                </p>
              </div>
              <input
                type="text"
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder="Optional admin decision note…"
                className="insparx-input px-3.5 text-xs font-medium w-full sm:w-64"
              />
            </div>

            <div className="insparx-card divide-y divide-rule overflow-hidden">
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
                    className={`p-4 md:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      claim.reviewRequired && (claim.status === 'PENDING' || claim.status === 'PROCESSING')
                        ? 'bg-accent-soft/25'
                        : ''
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-headline font-bold text-ink text-sm md:text-base">{claim.title}</span>
                        <span className="text-xs font-mono bg-paper-2 border border-rule px-2 py-0.5 rounded text-ink-2">
                          {claim.claimNumber}
                        </span>
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded ${
                            claim.status === 'PAID' || claim.status === 'APPROVED'
                              ? 'bg-success-soft text-success-ink'
                              : claim.status === 'REJECTED'
                              ? 'bg-error-soft text-error-ink'
                              : 'bg-warning-soft text-warning-ink'
                          }`}
                        >
                          {claim.status}
                        </span>
                        {claim.reviewRequired && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-info-soft text-info-ink">
                            Review Queue
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-2">
                        Worker: <strong className="text-ink">{owner?.name || owner?.email || owner?.phone || 'Unknown'}</strong> (
                        {owner?.city || 'Unknown'}), {claim.detail}
                      </p>
                      {typeof claim.fraudScore === 'number' && claim.fraudScore > 0 && (
                        <p className="text-xs font-semibold text-error-ink tabular-nums">
                          Fraud Score: {claim.fraudScore}/100{' '}
                          {claim.fraudSignals?.length ? `(${claim.fraudSignals.map((s: any) => s.label).join(', ')})` : ''}
                        </p>
                      )}
                      {claim.aiVerification && (
                        <p className="text-xs text-accent-text font-medium tabular-nums">
                          AI Vision: {claim.aiVerification.hazardType}, Severity {claim.aiVerification.severity}/10,{' '}
                          {claim.aiVerification.matchesClaim ? 'Matches' : 'Mismatch'} ({claim.aiVerification.source})
                        </p>
                      )}
                      {claim.evidencePhotos?.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {claim.evidencePhotos.map((p: any) => (
                            <div key={p.id} className="flex items-center gap-1.5 bg-paper-2 border border-rule px-2 py-1 rounded-md">
                              <img src={p.url} alt={p.filename} className="w-8 h-8 rounded object-cover" />
                              {p.flags?.length > 0 && (
                                <span className="text-xs font-semibold text-error-ink bg-error-soft px-1.5 py-0.5 rounded">
                                  {p.flags.join(', ')}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="font-headline font-bold text-base text-ink mr-2 tabular-nums">{claim.amount}</span>

                      {canApprove && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision(claim.id, 'APPROVE')}
                          className="min-h-[40px] px-3.5 py-2 rounded-lg bg-success hover:bg-success-ink text-accent-ink text-xs font-semibold disabled:opacity-55 transition-colors"
                        >
                          Approve
                        </button>
                      )}

                      {canReject && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision(claim.id, 'REJECT')}
                          className="min-h-[40px] px-3.5 py-2 rounded-lg bg-error-soft text-error-ink border border-error-rule text-xs font-semibold hover:opacity-90 disabled:opacity-55 transition-opacity"
                        >
                          Reject
                        </button>
                      )}

                      {canPayout && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision(claim.id, 'PAYOUT')}
                          className="min-h-[40px] px-3.5 py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-xs font-semibold disabled:opacity-55 transition-colors"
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
            <h2 className="font-headline font-bold text-lg text-ink">Policyholders &amp; Risk Profiles</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {(data.users || []).map((u: any) => {
                const p = policyByUser.get(u.id);
                return (
                  <div
                    key={u.id}
                    className="insparx-card p-4 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-headline font-bold text-sm text-ink truncate">{u.name || 'Pending Onboarding'}</p>
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                            u.role === 'admin' ? 'bg-brand-navy text-brand-navy-ink' : 'bg-accent-soft text-accent-text'
                          }`}
                        >
                          {u.role || 'worker'}
                        </span>
                      </div>
                      <p className="text-xs text-ink-2 truncate mt-0.5">
                        {u.email || (u.phone ? `+91 ${u.phone}` : u.id)}, {u.city || 'No city'} ({u.platform || 'Unassigned'})
                      </p>
                    </div>
                    {p ? (
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-headline font-bold text-accent-text text-sm">₹{p.dynamicPremium}/wk</p>
                        <p className="text-xs text-ink-2">
                          {p.tier}, {p.riskTier} ({p.status})
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs font-medium text-ink-2">No policy</span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Audit Log Table */}
          <section className="space-y-4">
            <h2 className="font-headline font-bold text-lg text-ink">Admin Audit Log</h2>
            <div className="insparx-card overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-paper-2 border-b border-rule text-ink-2 font-semibold">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">Time (IST)</th>
                    <th className="px-4 py-3 whitespace-nowrap">Actor</th>
                    <th className="px-4 py-3 whitespace-nowrap">Action</th>
                    <th className="px-4 py-3 whitespace-nowrap">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule tabular-nums">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-ink-2">
                        No admin audit logs recorded yet.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-paper-2/50 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap text-ink-2">
                          {new Date(log.createdAt).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 font-semibold text-ink">{log.actorEmail || log.actorUserId}</td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded bg-accent-soft text-accent-text font-semibold">{log.action}</span>
                        </td>
                        <td className="px-4 py-3 text-ink-2">{log.summary}</td>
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
  tone: 'primary' | 'success' | 'warning' | 'navy';
}) => {
  const toneClass =
    tone === 'success'
      ? 'bg-success-soft text-success-ink'
      : tone === 'warning'
      ? 'bg-warning-soft text-warning-ink'
      : tone === 'navy'
      ? 'bg-brand-navy text-brand-navy-ink'
      : 'bg-accent-soft text-accent-text';

  return (
    <div className="insparx-card p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-ink-2 truncate">{label}</p>
        <p className="font-headline font-bold text-xl md:text-2xl text-ink mt-1 tabular-nums">{value}</p>
      </div>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${toneClass}`}>
        {React.cloneElement(icon, { className: 'w-4 h-4' })}
      </div>
    </div>
  );
};

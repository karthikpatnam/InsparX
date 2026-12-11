import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { AnimatedRupee } from './AnimatedNumber';
import { DashboardSkeleton } from './Skeletons';
import { useI18n } from '../context/I18nContext';
import { api } from '../services/api';
import { Modal } from './Modal';
import { LiveStatusDot } from './MotionPrimitives';
import { geminiService, AIPricingResult } from '../services/geminiService';
import { downloadPolicyCertificatePdf } from '../services/pdfCertificate';

const PremiumHistoryChart = lazy(() => import('./PremiumHistoryChart'));

export const Dashboard: React.FC = () => {
  const { t } = useI18n();
  const [data, setData] = useState<any>(null);
  const [policiesMeta, setPoliciesMeta] = useState<any>(null);
  const [aiPricing, setAiPricing] = useState<AIPricingResult | null>(null);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [loadingAI, setLoadingAI] = useState(false);
  const [checkingTriggers, setCheckingTriggers] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [behavioralDraft, setBehavioralDraft] = useState<any>(null);
  const [selectedTier, setSelectedTier] = useState<string>('Shield Plus');
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [selectedBillingMode, setSelectedBillingMode] = useState<'weekly' | 'hourly'>('weekly');
  const [togglingShift, setTogglingShift] = useState(false);
  const [shiftElapsedSec, setShiftElapsedSec] = useState(0);
  const [rewardsData, setRewardsData] = useState<any>(null);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [vapidConfigured, setVapidConfigured] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async (triggerAiRefresh = false) => {
    setError(null);
    try {
      const [dashboardData, policyInfo, rewardsRes, vapidRes] = await Promise.all([
        api.getDashboard(),
        api.getPolicies(),
        api.getRewardsStatus().catch(() => null),
        api.getVapidPublicKey().catch(() => ({ configured: false })),
      ]);
      setData(dashboardData);
      setPoliciesMeta(policyInfo);
      if (rewardsRes) setRewardsData(rewardsRes);
      setVapidConfigured(Boolean(vapidRes?.configured));
      setBehavioralDraft(dashboardData.behavioral);
      setSelectedTier(dashboardData.policyTier || 'Shield Plus');
      setSelectedAddons(dashboardData.addons || []);
      setSelectedBillingMode(dashboardData.billingMode === 'hourly' ? 'hourly' : 'weekly');
      if (dashboardData.aiPricing) {
        setAiPricing(dashboardData.aiPricing);
      }

      if (triggerAiRefresh || !dashboardData.aiPricing) {
        setLoadingAI(true);
        try {
          const aiResult = await geminiService.runRiskAssessment();
          setAiPricing(aiResult);
          const refreshed = await api.getDashboard();
          setData(refreshed);
        } catch (err) {
          toast.error((err as Error).message || 'AI risk assessment failed');
        } finally {
          setLoadingAI(false);
        }
      }
    } catch (err) {
      const msg = (err as Error).message || 'Failed to load dashboard';
      setError(msg);
      toast.error(msg);
    }
  };

  useEffect(() => {
    loadDashboard(false);
  }, []);

  useEffect(() => {
    const activeShift = data?.shiftSummary?.activeShift;
    if (!activeShift) {
      setShiftElapsedSec(0);
      return;
    }
    const updateTimer = () => {
      const startMs = new Date(activeShift.startTime).getTime();
      setShiftElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [data?.shiftSummary?.activeShift?.id, data?.shiftSummary?.activeShift?.startTime]);

  const handleToggleShift = async () => {
    setTogglingShift(true);
    try {
      const isOn = Boolean(data?.shiftSummary?.activeShift);
      if (isOn) {
        const res = await api.endShift();
        toast.success(`Shift ended (${res.shift?.minutes || 0} min covered)`);
      } else {
        await api.startShift(data?.city);
        toast.success('Shift started. Zero-touch parametric cover is armed.');
      }
      await loadDashboard(false);
    } catch (err) {
      toast.error((err as Error).message || 'Failed to toggle shift');
    } finally {
      setTogglingShift(false);
    }
  };

  const handleEnablePushAlerts = async () => {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        toast.info('Web Push not supported on this browser; using live in-app alerts.');
        return;
      }
      const vapid = await api.getVapidPublicKey();
      if (!vapid.configured || !vapid.publicKey) {
        toast.info('VAPID keys not configured on server; forecast alerts delivered in-app.');
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        toast.error('Notification permission denied.');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const padding = '='.repeat((4 - (vapid.publicKey.length % 4)) % 4);
      const base64 = (vapid.publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
      const rawData = atob(base64);
      const outputArray = new Uint8Array(rawData.length);
      for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: outputArray,
      });
      const json = sub.toJSON();
      if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
        await api.subscribePush({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        });
        setPushSubscribed(true);
        toast.success('Web Push alerts enabled for closed-app forecast warnings.');
      }
    } catch (err) {
      toast.error((err as Error).message || 'Could not enable push alerts');
    }
  };

  const handleToggleLeaderboard = async () => {
    if (!rewardsData) return;
    try {
      const res = await api.setLeaderboardOptIn(!rewardsData.leaderboardOptIn);
      const fresh = await api.getRewardsStatus();
      setRewardsData(fresh);
      toast.success(
        res.leaderboardOptIn ? 'Joined city Safe Rider leaderboard (initials only)' : 'Left city leaderboard'
      );
    } catch (err) {
      toast.error((err as Error).message || 'Failed to update leaderboard opt-in');
    }
  };

  const handleCheckLiveTriggers = async () => {
    setCheckingTriggers(true);
    try {
      const res = await api.autoCheckClaims();
      if (res.createdClaims?.length > 0) {
        toast.success(
          `Zero-touch trigger fired! Created ${res.createdClaims.length} claim(s) (${res.createdClaims
            .map((c: any) => c.amount)
            .join(', ')}).`
        );
      } else {
        toast.info('Live weather checked: no new parametric triggers crossed your threshold.');
      }
      await loadDashboard(false);
    } catch (err) {
      toast.error((err as Error).message || 'Failed to check live triggers');
    } finally {
      setCheckingTriggers(false);
    }
  };

  const handleRecalculateBehavioral = async () => {
    if (!behavioralDraft) return;
    setLoadingAI(true);
    try {
      const res = await api.updateBehavioral(behavioralDraft);
      setAiPricing(res.assessment);
      await loadDashboard(false);
      setActiveModal('ai_pricing');
      toast.success('Behavioral telemetry & weekly premium updated');
    } catch (err) {
      toast.error((err as Error).message || 'Failed to update behavioral telemetry');
    } finally {
      setLoadingAI(false);
    }
  };

  const handleSavePolicyConfig = async () => {
    setSavingPolicy(true);
    try {
      await api.selectPolicy(selectedTier, selectedAddons, selectedBillingMode);
      await loadDashboard(false);
      setActiveModal(null);
      toast.success('Policy plan updated');
    } catch (err) {
      toast.error((err as Error).message || 'Failed to update policy plan');
    } finally {
      setSavingPolicy(false);
    }
  };

  const toggleAddon = (name: string) => {
    setSelectedAddons((prev) => (prev.includes(name) ? prev.filter((a) => a !== name) : [...prev, name]));
  };

  const handleDownloadCertificate = () => {
    if (!data) return;
    downloadPolicyCertificatePdf({
      policyNumber: data.policyNumber,
      holderName: data.userName || 'InsparX Partner',
      city: data.city || 'Mumbai',
      platform: data.platform || 'Delivery Partner',
      policyTier: data.policyTier,
      policyStatus: data.policyStatus,
      addons: data.addons || [],
      weeklyPremium: aiPricing ? aiPricing.recommendedPremium : data.premium,
      coverageLimit: Number(data.coverageLimit || 35000),
      riskTier: data.riskScore,
      numericRiskScore: Number(data.numericRiskScore ?? 28),
      safetyIndex: Number(data.safetyIndex ?? 85),
    });
    toast.success('Downloaded A4 PDF Policy Certificate');
  };

  if (error && !data) {
    return (
      <div className="p-8 text-center space-y-4 insparx-card border-error-rule">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error-ink font-semibold">{error}</p>
        <button
          type="button"
          onClick={() => loadDashboard(false)}
          className="px-5 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-sm font-semibold min-h-[44px] transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return <DashboardSkeleton />;

  const numericRisk = Number(data.numericRiskScore ?? 28);
  const circumference = 2 * Math.PI * 68;
  const dashOffset = Math.max(20, Math.round(circumference - (numericRisk / 100) * circumference));
  const riskColorClass =
    data.riskScore === 'Low'
      ? 'text-success'
      : data.riskScore === 'Moderate'
      ? 'text-accent-text'
      : data.riskScore === 'Elevated'
      ? 'text-warning'
      : 'text-error';

  const latestClaim = data.latestClaim;
  const weather = data.liveWeather;
  const paramTriggers = data.parametricTriggers || [];
  const sourceBadge =
    weather?.source === 'open-meteo'
      ? { label: 'Open-Meteo live', cls: 'bg-success-soft text-success-ink' }
      : weather?.source === 'simulated_event'
      ? { label: 'Simulated event', cls: 'bg-warning-soft text-warning-ink' }
      : { label: 'Simulated', cls: 'bg-info-soft text-info-ink' };

  const anyFiring = paramTriggers.some((item: any) => item.firing);
  const isPaused = data.policyStatus === 'PAUSED';
  const activeShift = data.shiftSummary?.activeShift;
  const hrs = Math.floor(shiftElapsedSec / 3600);
  const mins = Math.floor((shiftElapsedSec % 3600) / 60);
  const secs = shiftElapsedSec % 60;
  const timerStr = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const coverageLimit = Number(data.coverageLimit || 35000);
  const coverageRemaining = Number(data.coverageRemaining ?? coverageLimit);
  const coveragePct = Math.min(100, Math.max(0, Math.round((coverageRemaining / coverageLimit) * 100)));

  return (
    <div className="space-y-6 insparx-stagger">
      {/* Operational Status & Shift Mode Control */}
      <section
        className={`insparx-card p-5 md:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 ${
          anyFiring && !isPaused ? 'border-error-rule' : ''
        }`}
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-md ${
                data.policyStatus === 'ACTIVE'
                  ? 'bg-success-soft text-success-ink'
                  : data.policyStatus === 'PAUSED'
                  ? 'bg-paper-3 text-ink-2'
                  : 'bg-warning-soft text-warning-ink'
              }`}
            >
              {activeShift && <LiveStatusDot active tone="success" />}
              {t('status.' + data.policyStatus, data.policyStatus)}
            </span>
            <span className="text-xs font-medium text-ink-2">
              {data.location} ({data.policyNumber})
            </span>
            <span className="text-xs font-medium text-accent-text bg-accent-soft px-2.5 py-0.5 rounded-md">
              {data.billingMode === 'hourly'
                ? `Pay-Per-Hour (₹${data.hourlyRate}/hr)`
                : `Weekly Plan (₹${data.premium}/wk)`}
            </span>
          </div>

          <h1 className="font-headline font-bold text-xl md:text-2xl text-ink tracking-tight">
            {isPaused
              ? 'Cover paused for this cycle'
              : activeShift
              ? 'On Shift: Parametric cover armed'
              : 'Shift Mode: Cover only while you ride'}
          </h1>

          <p className="text-sm text-ink-2">
            {isPaused
              ? 'Weekly premiums and zero-touch claims are suspended. Resume cover in Profile before going on shift.'
              : activeShift
              ? `Live shift timer: ${timerStr} (auto-ends at 14h). Covered ${data.shiftSummary?.coveredHoursThisWeek ?? 0} hrs this week.`
              : `${data.weatherAlert} Covered ${data.shiftSummary?.coveredHoursThisWeek ?? 0} hrs this week.`}
          </p>
          <p className="text-xs text-muted">{t('home.question')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleShift}
            disabled={togglingShift}
            className={`min-h-[44px] px-5 py-2.5 rounded-lg font-headline font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-55 whitespace-nowrap ${
              activeShift
                ? 'bg-error hover:bg-error-ink text-accent-ink'
                : 'bg-accent hover:bg-accent-hover text-accent-ink'
            }`}
          >
            {togglingShift ? (
              <Icons.Loader2 className="w-4 h-4 animate-spin" />
            ) : activeShift ? (
              <Icons.PauseCircle className="w-4 h-4" />
            ) : (
              <Icons.PlayCircle className="w-4 h-4" />
            )}
            <span>{activeShift ? 'End Shift' : 'Go On Shift'}</span>
          </button>
        </div>
      </section>

      {/* Financial Summary + Risk Score */}
      <div className="grid grid-cols-1 lg:grid-cols-12 grid-flow-dense gap-5">
        {/* Weekly Premium & Plan */}
        <section className="lg:col-span-8 insparx-card p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-ink-2">
                {data.policyTier} ({data.policyNumber})
              </p>
              <h2 className="font-headline font-bold text-lg text-ink mt-0.5">
                {t('home.weeklyPremium')}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {loadingAI && <Icons.Loader2 className="w-4 h-4 animate-spin text-accent-text" />}
              <button
                type="button"
                onClick={() => setActiveModal('policy_config')}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-rule bg-paper-2 hover:bg-paper-3 text-ink text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Configure Plan
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end">
            <div>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className="text-4xl md:text-5xl font-headline font-bold tracking-tight text-ink">
                  <AnimatedRupee value={aiPricing ? aiPricing.recommendedPremium : data.premium} />
                </span>
                <span className="text-sm font-medium text-ink-2">/ week</span>
              </div>
              <p className="text-sm text-ink-2 mt-2">
                {aiPricing ? aiPricing.adjustmentReason : data.premiumReasoning}
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs font-medium text-ink-2 tabular-nums">
                <span>Coverage remaining</span>
                <span className="font-semibold text-ink">
                  ₹{coverageRemaining.toLocaleString('en-IN')} / ₹{coverageLimit.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="h-2 w-full bg-paper-3 rounded-full overflow-hidden">
                <div className="h-full bg-success rounded-full" style={{ width: `${coveragePct}%` }} />
              </div>
              <p className="text-xs text-muted tabular-nums">{coveragePct}% of weekly cap available</p>
            </div>
          </div>

          <div className="pt-4 border-t border-rule flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveModal('ai_pricing')}
              className="text-xs font-semibold text-accent-text hover:underline inline-flex items-center gap-1.5 min-h-[36px]"
            >
              <Icons.Zap className="w-3.5 h-3.5" />
              <span>View AI Analysis</span>
            </button>
            <button
              type="button"
              onClick={() => loadDashboard(true)}
              disabled={loadingAI}
              className="text-xs font-semibold text-ink-2 hover:text-ink inline-flex items-center gap-1.5 disabled:opacity-55 min-h-[36px]"
            >
              <Icons.RefreshCw className="w-3.5 h-3.5" />
              <span>{loadingAI ? 'Recalculating…' : 'Re-run Assessment'}</span>
            </button>
          </div>
        </section>

        {/* Risk Score Gauge */}
        <section className="lg:col-span-4 insparx-card p-6 flex flex-col items-center justify-between text-center">
          <div className="w-full flex items-center justify-between mb-3">
            <h2 className="font-headline font-bold text-base text-ink">Cover &amp; Risk Score</h2>
            <span className="text-xs font-semibold bg-paper-2 border border-rule px-2.5 py-0.5 rounded-md text-ink-2 tabular-nums">
              {numericRisk}/100
            </span>
          </div>

          <div className="relative w-40 h-40 flex items-center justify-center my-2">
            <svg viewBox="0 0 160 160" aria-hidden="true" className="w-full h-full transform -rotate-90">
              <circle
                className="text-paper-3"
                cx="80"
                cy="80"
                fill="transparent"
                r="68"
                stroke="currentColor"
                strokeWidth="9"
              />
              <circle
                className={riskColorClass}
                cx="80"
                cy="80"
                fill="transparent"
                r="68"
                stroke="currentColor"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                strokeWidth="9"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center px-5">
              <span
                className={`${
                  String(data.riskScore).length > 5 ? 'text-lg' : 'text-xl'
                } font-headline font-bold ${riskColorClass}`}
              >
                {data.riskScore}
              </span>
              <span className="text-xs font-medium text-ink-2 mt-0.5 tabular-nums">
                Safety {data.safetyIndex}/100
              </span>
            </div>
          </div>

          <div className="w-full pt-3 border-t border-rule flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => setActiveModal('risk_details')}
              className="text-xs font-semibold text-accent-text hover:underline min-h-[36px]"
            >
              View Breakdown
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('behavioral_sim')}
              className="text-xs font-semibold text-ink-2 hover:text-ink inline-flex items-center gap-1 min-h-[36px]"
            >
              <Icons.SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Adjust Inputs</span>
            </button>
          </div>
        </section>
      </div>

      {/* Live Weather & Parametric Triggers */}
      {weather && (
        <section className="insparx-card p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-headline font-bold text-lg text-ink">
                  {t('home.liveWeather')}
                </h2>
                <span className={`text-xs font-medium px-2.5 py-0.5 rounded-md ${sourceBadge.cls}`}>
                  {sourceBadge.label}
                </span>
              </div>
              <p className="text-xs text-ink-2 mt-1 tabular-nums">
                {weather.city}, {weather.condition}, observed at{' '}
                {new Date(weather.observedAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCheckLiveTriggers}
              disabled={checkingTriggers}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-rule-2 bg-surface hover:bg-paper-2 text-ink font-semibold text-xs flex items-center gap-2 disabled:opacity-55 self-start sm:self-auto transition-colors whitespace-nowrap"
            >
              {checkingTriggers ? (
                <Icons.Loader2 className="w-4 h-4 animate-spin text-accent-text" />
              ) : (
                <Icons.Zap className="w-4 h-4 text-accent-text" />
              )}
              <span>{checkingTriggers ? t('home.checkingTriggers') : t('home.checkTriggers')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 border border-rule rounded-lg overflow-hidden bg-paper-2 divide-y sm:divide-y-0 sm:divide-x divide-rule">
            <WeatherStat icon={<Icons.Thermometer />} label="Temp" value={`${weather.temperatureC}°C`} />
            <WeatherStat icon={<Icons.CloudRain />} label="Rain" value={`${weather.precipitationMmH} mm/h`} />
            <WeatherStat icon={<Icons.Wind />} label="Wind" value={`${weather.windSpeedKmh} km/h`} />
            <WeatherStat icon={<Icons.AlertTriangle />} label="US AQI" value={String(weather.usAqi)} />
            <WeatherStat icon={<Icons.Droplets />} label="Humidity" value={`${weather.humidityPct}%`} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {paramTriggers.map((trig: any) => (
              <div key={trig.id} className="p-4 rounded-lg bg-paper-2 border border-rule space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-headline font-semibold text-sm text-ink">{trig.name}</span>
                    {trig.firing && (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-error-soft text-error-ink">
                        Firing
                      </span>
                    )}
                    {!trig.eligible && (
                      <span className="text-xs font-medium px-2 py-0.5 rounded bg-paper-3 text-ink-2">
                        Locked
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-semibold text-accent-text tabular-nums">
                    {trig.observed} / {trig.threshold} {trig.unit}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-paper-3 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      trig.firing ? 'bg-error' : trig.proximityPct >= 75 ? 'bg-warning' : 'bg-accent'
                    }`}
                    style={{ width: `${trig.proximityPct > 0 ? Math.min(100, Math.max(4, trig.proximityPct)) : 0}%` }}
                  />
                </div>
                <div className="flex justify-between items-center text-xs text-ink-2 tabular-nums">
                  <span>{trig.proximityPct}% to threshold</span>
                  <span>{trig.eligible ? `${trig.lostHours}h auto-payout` : trig.ineligibleReason}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 24h Forecast Alert + Safe Rider Rewards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {data.forecast && (
          <section className="insparx-card p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-warning-soft text-warning-ink">
                    24h Forecast
                  </span>
                  <span className="text-xs text-ink-2">
                    {data.forecast.source === 'open-meteo' ? 'Open-Meteo hourly' : 'Forecast model'}
                  </span>
                </div>
                <h2 className="font-headline font-bold text-lg text-ink mt-2">
                  {data.forecast.headline}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleEnablePushAlerts}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-rule bg-paper-2 hover:bg-paper-3 text-ink text-xs font-semibold shrink-0 flex items-center gap-1.5 transition-colors"
              >
                <Icons.Bell className="w-3.5 h-3.5 text-accent-text" />
                <span>{pushSubscribed ? 'Push Active' : vapidConfigured ? 'Enable Push' : 'In-App Alerts'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(data.forecast.items || []).map((item: any) => (
                <div key={item.id} className="p-3 rounded-lg bg-paper-2 border border-rule">
                  <p className="text-xs font-medium text-ink-2">{item.shortName}</p>
                  <p
                    className={`font-headline font-bold text-lg tabular-nums mt-0.5 ${
                      item.probability >= 60 ? 'text-warning-ink' : 'text-ink'
                    }`}
                  >
                    {item.probability}%
                  </p>
                  <p className="text-xs text-muted tabular-nums">
                    Peak {item.peakValue} {item.unit}
                  </p>
                </div>
              ))}
            </div>

            {data.forecast.suggestMonsoonRider && data.forecast.monsoonSuggestionText && (
              <div className="p-3.5 rounded-lg bg-info-soft border border-info-rule flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="text-xs text-info-ink font-medium">
                  {data.forecast.monsoonSuggestionText}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedAddons.includes('Monsoon Surge Cover')) {
                      setSelectedAddons([...selectedAddons, 'Monsoon Surge Cover']);
                    }
                    setActiveModal('policy_config');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-xs font-semibold shrink-0 transition-colors"
                >
                  Add Monsoon Rider
                </button>
              </div>
            )}
          </section>
        )}

        {rewardsData && (
          <section className="insparx-card p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-success-soft text-success-ink">
                    Safe Rider Rewards
                  </span>
                  {rewardsData.discountInr > 0 && (
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-accent-soft text-accent-text tabular-nums">
                      -₹{rewardsData.discountInr}/wk discount
                    </span>
                  )}
                </div>
                <h2 className="font-headline font-bold text-lg text-ink mt-2 tabular-nums">
                  {rewardsData.streakWeeks}-Week Safety Streak
                </h2>
                <p className="text-xs text-ink-2">
                  Qualifies when Safety Score ≥ 85 and Harsh Braking ≤ 2/wk.
                </p>
              </div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(rewardsData.leaderboardOptIn)}
                  onChange={handleToggleLeaderboard}
                  className="w-4 h-4 accent-accent"
                />
                <span>Leaderboard</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              {['4-Week Safe Streak', '12-Week Safe Streak', '26-Week Safe Streak'].map((b) => {
                const earned = (rewardsData.badges || []).includes(b);
                return (
                  <span
                    key={b}
                    className={`text-xs font-medium px-3 py-1 rounded-md flex items-center gap-1.5 ${
                      earned
                        ? 'bg-success-soft text-success-ink'
                        : 'bg-paper-2 text-ink-2 opacity-75'
                    }`}
                  >
                    <Icons.Award className="w-3.5 h-3.5" /> {b}
                  </span>
                );
              })}
            </div>

            <div className="pt-3 border-t border-rule space-y-2">
              <p className="text-xs font-semibold text-ink-2">
                {rewardsData.city} City Leaderboard (Initials Only)
              </p>
              {(rewardsData.leaderboard || []).length === 0 ? (
                <p className="text-xs text-ink-2">
                  Opt in above to appear on your city leaderboard with initials only.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {rewardsData.leaderboard.slice(0, 6).map((entry: any) => (
                    <div key={`${entry.rank}-${entry.initials}`} className="p-2.5 rounded-lg bg-paper-2 border border-rule text-xs tabular-nums">
                      <span className="font-bold text-accent-text">#{entry.rank} {entry.initials}</span>
                      <span className="block text-xs text-ink-2">
                        {entry.streakWeeks}w, {entry.safetyScore}/100
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Latest Claim Banner */}
      {latestClaim && (() => {
        const bannerStyles =
          latestClaim.status === 'PAID' || latestClaim.status === 'APPROVED'
            ? {
                accent: 'border-l-4 border-l-success',
                badge: 'bg-success-soft text-success-ink',
                iconWrap: 'bg-success-soft text-success-ink',
                icon: <Icons.CheckCircle className="w-5 h-5" />,
              }
            : latestClaim.status === 'REJECTED'
            ? {
                accent: 'border-l-4 border-l-error',
                badge: 'bg-error-soft text-error-ink',
                iconWrap: 'bg-error-soft text-error-ink',
                icon: <Icons.AlertTriangle className="w-5 h-5" />,
              }
            : latestClaim.status === 'PROCESSING'
            ? {
                accent: 'border-l-4 border-l-info',
                badge: 'bg-info-soft text-info-ink',
                iconWrap: 'bg-info-soft text-info-ink',
                icon: <Icons.Radar className="w-5 h-5" />,
              }
            : {
                accent: 'border-l-4 border-l-warning',
                badge: 'bg-warning-soft text-warning-ink',
                iconWrap: 'bg-warning-soft text-warning-ink',
                icon: <Icons.Clock className="w-5 h-5" />,
              };

        return (
          <div
            className={`insparx-card ${bannerStyles.accent} p-5 flex flex-col md:flex-row md:items-center justify-between gap-4`}
          >
            <div className="flex items-center gap-3.5">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${bannerStyles.iconWrap}`}>
                {bannerStyles.icon}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-headline font-bold text-base text-ink">
                    Latest Claim: {latestClaim.title}
                  </h3>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${bannerStyles.badge}`}>
                    {latestClaim.status}
                  </span>
                </div>
                <p className="text-ink-2 text-xs md:text-sm mt-0.5 tabular-nums">
                  {latestClaim.detail}. Payout <strong className="text-ink">{latestClaim.amount}</strong> ({latestClaim.claimNumber})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveModal('claim_details')}
              className="px-4 py-2 rounded-lg bg-paper-2 hover:bg-paper-3 text-ink font-semibold text-xs border border-rule transition-colors w-full md:w-auto min-h-[42px] shrink-0"
            >
              View Details
            </button>
          </div>
        );
      })()}

      {/* Policy Tools & Behavioral Risk Factors */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-4 space-y-3">
          <h2 className="font-headline font-bold text-base text-ink">Policy Tools</h2>
          <div className="insparx-card divide-y divide-rule overflow-hidden">
            <ActionRow
              icon={<Icons.History />}
              title="Premium History"
              desc="Trend chart and calculation logs"
              onClick={() => setActiveModal('premium_history')}
            />
            <ActionRow
              icon={<Icons.SlidersHorizontal />}
              title="Behavioral Simulator"
              desc="Test activity and safety impact"
              onClick={() => setActiveModal('behavioral_sim')}
            />
            <ActionRow
              icon={<Icons.Download />}
              title="Policy Certificate (PDF)"
              desc="Download A4 coverage certificate"
              onClick={handleDownloadCertificate}
            />
          </div>
        </section>

        <section className="lg:col-span-8 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="font-headline font-bold text-base text-ink">Behavioral Risk Factors</h2>
            <Link to="/monitoring" className="text-xs font-semibold text-accent-text hover:underline inline-flex items-center gap-1">
              <span>Open Live Corridor Map</span>
              <Icons.ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 grid-flow-dense gap-3.5">
            {data.triggers?.map((trigger: any, idx: number) => {
              const Icon = (Icons as any)[trigger.icon];
              const isOddLast = data.triggers.length % 2 === 1 && idx === data.triggers.length - 1;
              return (
                <div
                  key={trigger.id}
                  className={`insparx-card p-4 flex items-start gap-3.5 ${isOddLast ? 'sm:col-span-2' : ''}`}
                >
                  <div
                    className={`p-2.5 rounded-lg shrink-0 ${
                      trigger.color === 'emerald'
                        ? 'bg-success-soft text-success-ink'
                        : trigger.color === 'blue'
                        ? 'bg-info-soft text-info-ink'
                        : trigger.color === 'amber'
                        ? 'bg-warning-soft text-warning-ink'
                        : 'bg-error-soft text-error-ink'
                    }`}
                  >
                    {Icon && <Icon className="w-4 h-4" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-center gap-2 mb-0.5">
                      <span className="text-xs font-medium text-ink-2">
                        {trigger.type}
                      </span>
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          trigger.impact < 0
                            ? 'text-success-ink'
                            : trigger.impact > 0
                            ? 'text-error-ink'
                            : 'text-accent-text'
                        }`}
                      >
                        {trigger.impact === 0
                          ? 'Neutral'
                          : trigger.impact < 0
                          ? `-₹${Math.abs(trigger.impact)}`
                          : `+₹${trigger.impact}`}
                      </span>
                    </div>
                    <h3 className="font-semibold text-ink text-sm">{trigger.title}</h3>
                    <p className="text-xs text-ink-2 line-clamp-2 mt-0.5">{trigger.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Risk Details Modal */}
      <Modal isOpen={activeModal === 'risk_details'} onClose={() => setActiveModal(null)} title="Risk Score Breakdown">
        <div className="space-y-4">
          <p className="text-sm text-ink-2">
            Real-time scoring combines driving telemetry, shift timing, and zone hazards.
          </p>
          <dl className="divide-y divide-rule border border-rule rounded-lg bg-paper-2">
            <div className="flex justify-between items-center p-3.5 text-sm">
              <dt className="text-ink-2 font-medium">Safety Driving Score</dt>
              <dd className="text-success-ink font-semibold tabular-nums">{data.behavioral?.safetyDrivingScore}/100</dd>
            </div>
            <div className="flex justify-between items-center p-3.5 text-sm">
              <dt className="text-ink-2 font-medium">Zone Risk Level</dt>
              <dd className="text-accent-text font-semibold">{data.behavioral?.zoneRiskLevel}</dd>
            </div>
            <div className="flex justify-between items-center p-3.5 text-sm">
              <dt className="text-ink-2 font-medium">Night Shift Exposure</dt>
              <dd className="text-ink font-semibold tabular-nums">{data.behavioral?.nightShiftRatio}%</dd>
            </div>
            <div className="flex justify-between items-center p-3.5 text-sm">
              <dt className="text-ink-2 font-medium">Daily Trips / Harsh Braking</dt>
              <dd className="text-ink font-semibold tabular-nums">
                {data.behavioral?.avgDailyTrips} trips, {data.behavioral?.harshBrakingEvents} events
              </dd>
            </div>
          </dl>
        </div>
      </Modal>

      {/* Behavioral Simulator Modal */}
      <Modal
        isOpen={activeModal === 'behavioral_sim'}
        onClose={() => setActiveModal(null)}
        title="Behavioral & Activity Risk Simulator"
      >
        {behavioralDraft && (
          <div className="space-y-4">
            <p className="text-xs text-ink-2">
              Modify activity and telemetry inputs to recalculate your risk score and dynamic weekly premium.
            </p>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-ink-2">Safety Driving Score</span>
                  <span className="text-accent-text tabular-nums">{behavioralDraft.safetyDrivingScore}/100</span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={100}
                  value={behavioralDraft.safetyDrivingScore}
                  onChange={(e) =>
                    setBehavioralDraft({ ...behavioralDraft, safetyDrivingScore: Number(e.target.value) })
                  }
                  className="w-full accent-accent"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-ink-2">Night Shift Ratio</span>
                  <span className="text-accent-text tabular-nums">{behavioralDraft.nightShiftRatio}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={behavioralDraft.nightShiftRatio}
                  onChange={(e) =>
                    setBehavioralDraft({ ...behavioralDraft, nightShiftRatio: Number(e.target.value) })
                  }
                  className="w-full accent-accent"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-2 mb-1">Avg Daily Trips</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={behavioralDraft.avgDailyTrips}
                    onChange={(e) =>
                      setBehavioralDraft({ ...behavioralDraft, avgDailyTrips: Number(e.target.value) })
                    }
                    className="w-full insparx-input px-3 text-sm font-semibold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-2 mb-1">Harsh Braking / Wk</label>
                  <input
                    type="number"
                    min={0}
                    max={25}
                    value={behavioralDraft.harshBrakingEvents}
                    onChange={(e) =>
                      setBehavioralDraft({ ...behavioralDraft, harshBrakingEvents: Number(e.target.value) })
                    }
                    className="w-full insparx-input px-3 text-sm font-semibold tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-2 mb-1">Zone Risk</label>
                  <select
                    value={behavioralDraft.zoneRiskLevel}
                    onChange={(e) => setBehavioralDraft({ ...behavioralDraft, zoneRiskLevel: e.target.value })}
                    className="w-full insparx-input px-3 text-sm font-semibold"
                  >
                    <option value="Low">Low</option>
                    <option value="Moderate">Moderate</option>
                    <option value="High">High</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-2 mb-1">Outdoor Hrs / Day</label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={behavioralDraft.weatherExposureHours}
                    onChange={(e) =>
                      setBehavioralDraft({ ...behavioralDraft, weatherExposureHours: Number(e.target.value) })
                    }
                    className="w-full insparx-input px-3 text-sm font-semibold tabular-nums"
                  />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRecalculateBehavioral}
              disabled={loadingAI}
              className="w-full bg-accent hover:bg-accent-hover text-accent-ink py-3 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-55 min-h-[44px] transition-colors"
            >
              {loadingAI ? <Icons.Loader2 className="w-4 h-4 animate-spin" /> : <Icons.Zap className="w-4 h-4" />}
              <span>{loadingAI ? 'Recalculating…' : 'Apply & Recalculate AI Premium'}</span>
            </button>
          </div>
        )}
      </Modal>

      {/* Policy Tier & Add-on Manager */}
      <Modal
        isOpen={activeModal === 'policy_config'}
        onClose={() => setActiveModal(null)}
        title="Risk-Based Policy Configuration"
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-ink-2">Select Coverage Tier</p>
            {(policiesMeta?.availableTiers || []).map((tierOpt: any) => (
              <button
                type="button"
                key={tierOpt.tier}
                onClick={() => setSelectedTier(tierOpt.tier)}
                className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                  selectedTier === tierOpt.tier
                    ? 'border-accent bg-accent-soft'
                    : 'border-rule bg-paper-2 hover:bg-paper-3'
                }`}
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="font-headline font-bold text-ink text-sm">{tierOpt.tier}</span>
                  <span className="font-semibold text-accent-text text-xs tabular-nums">
                    Base ₹{tierOpt.basePremium}/wk · Cover ₹{tierOpt.coverageLimit.toLocaleString('en-IN')}
                  </span>
                </div>
                <p className="text-xs text-ink-2 mt-1">{tierOpt.description}</p>
              </button>
            ))}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-ink-2">Billing Option</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedBillingMode('weekly')}
                className={`p-3 rounded-lg border text-left text-xs font-semibold transition-colors ${
                  selectedBillingMode === 'weekly'
                    ? 'border-accent bg-accent-soft text-accent-text'
                    : 'border-rule bg-paper-2 text-ink'
                }`}
              >
                <span className="block whitespace-nowrap">Weekly Plan</span>
                <span className="block font-normal text-ink-2 mt-0.5">Fixed Monday 06:00 IST billing</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedBillingMode('hourly')}
                className={`p-3 rounded-lg border text-left text-xs font-semibold transition-colors ${
                  selectedBillingMode === 'hourly'
                    ? 'border-accent bg-accent-soft text-accent-text'
                    : 'border-rule bg-paper-2 text-ink'
                }`}
              >
                <span className="block whitespace-nowrap">Pay-Per-Active-Hour</span>
                <span className="block font-normal text-ink-2 mt-0.5 tabular-nums">
                  ₹{selectedTier === 'Essential' ? '1.2' : selectedTier === 'Sanctuary Pro' ? '2.4' : '1.6'}/hr while on shift
                </span>
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-ink-2">Optional Riders</p>
            {(policiesMeta?.availableAddons || []).map((a: any) => {
              const checked = selectedAddons.includes(a.name);
              return (
                <button
                  type="button"
                  key={a.name}
                  onClick={() => toggleAddon(a.name)}
                  className={`w-full flex justify-between items-center p-3 rounded-lg border text-sm font-semibold min-h-[44px] transition-colors ${
                    checked ? 'border-accent bg-accent-soft text-accent-text' : 'border-rule bg-paper-2 text-ink'
                  }`}
                >
                  <span>{a.name}</span>
                  <span className="tabular-nums">+₹{a.weeklyPrice}/wk</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={handleSavePolicyConfig}
            disabled={savingPolicy}
            className="w-full bg-accent hover:bg-accent-hover text-accent-ink py-3 rounded-lg font-semibold text-sm min-h-[44px] transition-colors disabled:opacity-55"
          >
            {savingPolicy ? 'Updating Policy…' : 'Save Policy & Recalculate'}
          </button>
        </div>
      </Modal>

      {/* Claim Details Modal */}
      <Modal
        isOpen={activeModal === 'claim_details'}
        onClose={() => setActiveModal(null)}
        title="Latest Claim Telemetry"
      >
        {latestClaim && (
          <div className="space-y-4">
            <div
              className={`p-4 rounded-lg border flex items-center gap-3.5 ${
                latestClaim.status === 'REJECTED'
                  ? 'bg-error-soft border-error-rule text-error-ink'
                  : latestClaim.status === 'PENDING'
                  ? 'bg-warning-soft border-warning-rule text-warning-ink'
                  : latestClaim.status === 'PROCESSING'
                  ? 'bg-info-soft border-info-rule text-info-ink'
                  : 'bg-success-soft border-success-rule text-success-ink'
              }`}
            >
              <Icons.ShieldCheck className="w-6 h-6 shrink-0" />
              <div>
                <h4 className="font-bold text-sm">
                  {latestClaim.title} ({latestClaim.status})
                </h4>
                <p className="text-xs opacity-90">{latestClaim.detail}</p>
              </div>
            </div>
            <dl className="divide-y divide-rule border border-rule rounded-lg bg-paper-2">
              <div className="flex justify-between p-3 text-sm">
                <dt className="text-ink-2">Claim ID</dt>
                <dd className="font-semibold font-mono text-ink">{latestClaim.claimNumber}</dd>
              </div>
              <div className="flex justify-between p-3 text-sm">
                <dt className="text-ink-2">Disruption Duration</dt>
                <dd className="font-semibold text-ink tabular-nums">{latestClaim.disruptionHours} Hours</dd>
              </div>
              <div className="flex justify-between p-3 text-sm">
                <dt className="text-ink-2">Telemetry Confidence</dt>
                <dd className="font-semibold text-ink tabular-nums">{latestClaim.telemetryConfidence}%</dd>
              </div>
              <div className="flex justify-between p-3 text-sm">
                <dt className="text-ink-2">Payout Amount</dt>
                <dd className="font-semibold text-success-ink tabular-nums">{latestClaim.amount}</dd>
              </div>
            </dl>
          </div>
        )}
      </Modal>

      {/* AI Pricing Modal */}
      <Modal
        isOpen={activeModal === 'ai_pricing'}
        onClose={() => setActiveModal(null)}
        title="AI Dynamic Pricing Analysis"
      >
        {aiPricing ? (
          <div className="space-y-5">
            <div className="bg-paper-2 p-5 rounded-lg border border-rule space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Icons.Zap className="text-accent-text w-4 h-4" />
                  <h4 className="font-headline font-bold text-ink text-base">Risk &amp; Pricing Engine</h4>
                </div>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-surface text-accent-text border border-rule">
                  {aiPricing.source === 'gemini' ? 'Gemini AI' : 'Actuarial Engine'}
                </span>
              </div>
              <p className="text-sm text-ink-2 leading-relaxed">{aiPricing.riskAnalysis}</p>
              <div className="p-3.5 bg-surface rounded-lg border border-rule space-y-2">
                <p className="text-xs font-medium text-ink-2">Adjustment</p>
                <p className="font-headline font-bold text-base text-accent-text">{aiPricing.adjustmentReason}</p>
                <div className="pt-2 border-t border-rule flex justify-between text-xs font-semibold tabular-nums">
                  <span className="text-ink-2">Safe Rider Streak Discount</span>
                  <span className="text-success-ink">
                    -₹{Number((aiPricing as any).safetyDiscount ?? data.safetyDiscount ?? 0)}/week
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <h5 className="font-semibold text-ink-2 text-xs">Coverage Recommendations</h5>
              {aiPricing.coverageSuggestions.map((suggestion, i) => (
                <div key={i} className="flex items-center gap-2.5 p-3 bg-paper-2 border border-rule rounded-lg">
                  <Icons.PlusCircle className="w-4 h-4 text-success shrink-0" />
                  <span className="text-sm font-medium text-ink">{suggestion}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-8 text-center">
            <Icons.Loader2 className="w-7 h-7 animate-spin text-accent-text mx-auto mb-3" />
            <p className="text-ink-2 text-sm font-semibold">Generating AI Insights…</p>
          </div>
        )}
      </Modal>

      {/* Premium History Modal */}
      <Modal
        isOpen={activeModal === 'premium_history'}
        onClose={() => setActiveModal(null)}
        title="Dynamic Premium History"
      >
        <Suspense
          fallback={<div className="h-48 flex items-center justify-center text-xs text-ink-2">Loading chart…</div>}
        >
          <PremiumHistoryChart data={data.premiumHistory || []} />
        </Suspense>
        <div className="divide-y divide-rule border border-rule rounded-lg bg-paper-2">
          {(data.premiumHistory || []).map((log: any, i: number) => (
            <div key={i} className="flex justify-between items-center p-3.5">
              <div className="pr-4">
                <p className="font-semibold text-sm text-ink">{log.date}</p>
                <p className="text-xs text-ink-2">{log.reasoning}</p>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <p className="font-headline font-bold text-sm text-accent-text">₹{log.amount}</p>
                <p className="text-xs text-success-ink font-medium">
                  {log.status}, {log.riskTier}
                </p>
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
};

const WeatherStat = ({
  icon,
  label,
  value,
}: {
  icon: React.ReactElement<{ className?: string }>;
  label: string;
  value: string;
}) => (
  <div className="p-3.5 flex items-center gap-2.5">
    <div className="text-accent-text shrink-0">{React.cloneElement(icon, { className: 'w-4 h-4' })}</div>
    <div className="min-w-0">
      <p className="text-xs font-medium text-ink-2">{label}</p>
      <p className="font-headline font-bold text-sm text-ink truncate tabular-nums">{value}</p>
    </div>
  </div>
);

const ActionRow = ({
  icon,
  title,
  desc,
  onClick,
}: {
  icon: React.ReactElement<{ className?: string }>;
  title: string;
  desc: string;
  onClick?: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex items-center justify-between gap-3 p-4 hover:bg-paper-2 transition-colors text-left w-full min-h-[56px]"
  >
    <div className="flex items-center gap-3 min-w-0">
      <div className="bg-accent-soft p-2 rounded-lg text-accent-text shrink-0">
        {React.cloneElement(icon, { className: 'w-4 h-4' })}
      </div>
      <div className="min-w-0">
        <span className="block font-headline font-semibold text-ink text-sm">{title}</span>
        <span className="block text-xs text-ink-2 truncate">{desc}</span>
      </div>
    </div>
    <Icons.ChevronRight className="w-4 h-4 text-muted shrink-0" />
  </button>
);

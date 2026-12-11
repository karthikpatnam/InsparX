import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { motion } from 'motion/react';
import { Icons } from './Icons';
import { AnimatedRupee } from './AnimatedNumber';
import { DashboardSkeleton } from './Skeletons';
import { useI18n } from '../context/I18nContext';
import { api } from '../services/api';
import { Modal } from './Modal';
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
        toast.success('Shift started! Zero-touch parametric cover is armed.');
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
        toast.success('Web Push alerts enabled for closed-app forecast warnings!');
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
        toast.info('Live weather checked — no new parametric triggers crossed your threshold.');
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
      <div className="p-8 text-center space-y-4 bg-surface-container-lowest rounded-3xl border border-error/20">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error font-bold">{error}</p>
        <button
          onClick={() => loadDashboard(false)}
          className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-bold min-h-[44px]"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return <DashboardSkeleton />;

  const numericRisk = Number(data.numericRiskScore ?? 28);
  const circumference = 2 * Math.PI * 74;
  const dashOffset = Math.max(24, Math.round(circumference - (numericRisk / 100) * circumference));
  const riskColorClass =
    data.riskScore === 'Low'
      ? 'text-emerald-500'
      : data.riskScore === 'Moderate'
      ? 'text-blue-500'
      : data.riskScore === 'Elevated'
      ? 'text-amber-500'
      : 'text-red-500';

  const latestClaim = data.latestClaim;
  const weather = data.liveWeather;
  const paramTriggers = data.parametricTriggers || [];
  const sourceBadge =
    weather?.source === 'open-meteo'
      ? {
          label: 'Live Open-Meteo',
          cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
        }
      : weather?.source === 'simulated_event'
      ? {
          label: 'Demo Event',
          cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
        }
      : {
          label: 'Simulated',
          cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
        };

  const anyFiring = paramTriggers.some((t: any) => t.firing);
  const isPaused = data.policyStatus === 'PAUSED';

  return (
    <div className="space-y-6">
      {/* Compact Cover & Weather Advisory Strip */}
      <motion.section
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className={`p-4 md:p-5 rounded-2xl flex items-center gap-4 border ${
          isPaused
            ? 'bg-surface-container-low border-outline-variant/60'
            : anyFiring
            ? 'bg-red-50/90 dark:bg-red-950/40 border-red-200 dark:border-red-900'
            : 'bg-surface-container-lowest border-outline-variant/60 shadow-[0_4px_16px_rgba(15,23,42,0.03)] dark:shadow-none'
        }`}
      >
        <div
          className={`p-3 rounded-full shrink-0 ${
            isPaused
              ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
              : anyFiring
              ? 'bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-200'
              : 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-200'
          }`}
        >
          {isPaused ? (
            <Icons.PauseCircle className="w-6 h-6" />
          ) : anyFiring ? (
            <Icons.AlertTriangle className="w-6 h-6" />
          ) : (
            <Icons.CloudRain className="w-6 h-6" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-headline font-bold text-on-surface text-base md:text-lg">
              {isPaused
                ? `Cover Paused • ${data.policyNumber}`
                : `${t('status.' + data.policyStatus, data.policyStatus)} Cover • ${data.location}`}
            </h4>
            <span
              className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full ${
                data.policyStatus === 'ACTIVE'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : data.policyStatus === 'PAUSED'
                  ? 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {t('status.' + data.policyStatus, data.policyStatus)}
            </span>
          </div>
          <p className="text-xs font-semibold text-secondary mt-0.5">{t('home.question')}</p>
          <p className="text-sm text-on-surface-variant leading-snug mt-1">
            {isPaused
              ? 'Weekly premiums and zero-touch claims are paused. Resume your cover in Profile before starting your shift.'
              : data.weatherAlert}
          </p>
        </div>
      </motion.section>

      {/* Shift Mode Control ("Cover only while I ride") */}
      {(() => {
        const activeShift = data.shiftSummary?.activeShift;
        const hrs = Math.floor(shiftElapsedSec / 3600);
        const mins = Math.floor((shiftElapsedSec % 3600) / 60);
        const secs = shiftElapsedSec % 60;
        const timerStr = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        return (
          <section className="insparx-card p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    activeShift ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                  }`}
                />
                <h3 className="font-headline font-extrabold text-lg text-on-surface">
                  {activeShift ? 'On Shift — Parametric Cover Armed' : 'Shift Mode — Cover Only While You Ride'}
                </h3>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary">
                  {data.billingMode === 'hourly'
                    ? `Pay-Per-Hour (₹${data.hourlyRate}/hr)`
                    : `Weekly Plan (₹${data.premium}/wk)`}
                </span>
              </div>
              <p className="text-xs text-secondary">
                {activeShift ? (
                  <>
                    Live Shift Timer: <strong className="font-mono text-emerald-600">{timerStr}</strong> • Auto-ends at 14h •{' '}
                  </>
                ) : (
                  'Parametric triggers pay only while you are on an active shift. '
                )}
                Covered for{' '}
                <strong className="text-on-surface">{data.shiftSummary?.coveredHoursThisWeek ?? 0} hrs</strong> this week.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleShift}
              disabled={togglingShift}
              className={`min-h-[50px] px-7 py-3 rounded-2xl font-headline font-extrabold text-sm shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 ${
                activeShift
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'luminous-gradient text-white'
              }`}
            >
              {togglingShift ? (
                <Icons.Loader2 className="w-4 h-4 animate-spin" />
              ) : activeShift ? (
                <Icons.PauseCircle className="w-5 h-5" />
              ) : (
                <Icons.PlayCircle className="w-5 h-5" />
              )}
              {activeShift ? 'End Shift' : 'Go On Shift'}
            </button>
          </section>
        );
      })()}

      {/* Bento Grid Hero */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Risk Score Dial Card */}
        <div className="insparx-card p-6 md:p-7 flex flex-col items-center justify-center text-center relative overflow-hidden lg:col-span-1">
          <div className="w-full flex items-center justify-between mb-6">
            <h3 className="font-headline font-bold text-secondary">Cover & Risk Score</h3>
            <span className="text-[10px] font-bold bg-surface-container-low px-2.5 py-1 rounded-full text-secondary uppercase">
              {numericRisk}/100
            </span>
          </div>
          <div className="relative w-44 h-44 flex items-center justify-center">
            <svg viewBox="0 0 180 180" className="w-full h-full transform -rotate-90">
              <circle
                className="text-surface-container"
                cx="90"
                cy="90"
                fill="transparent"
                r="74"
                stroke="currentColor"
                strokeWidth="12"
              />
              <circle
                className={riskColorClass}
                cx="90"
                cy="90"
                fill="transparent"
                r="74"
                stroke="currentColor"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                strokeWidth="12"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center px-4">
              <span
                className={`${
                  String(data.riskScore).length > 5 ? 'text-2xl' : 'text-3xl md:text-4xl'
                } font-headline font-extrabold ${riskColorClass}`}
              >
                {data.riskScore}
              </span>
              <span className="text-[10px] md:text-xs font-bold text-secondary uppercase tracking-widest mt-1">
                Safety {data.safetyIndex}/100
              </span>
            </div>
          </div>
          <p className="mt-4 text-xs text-on-surface-variant font-medium">
            Coverage remaining:{' '}
            <strong className="text-on-surface">
              ₹{Number(data.coverageRemaining ?? data.coverageLimit).toLocaleString('en-IN')}
            </strong>{' '}
            of ₹{Number(data.coverageLimit).toLocaleString('en-IN')}
          </p>
          <div className="mt-4 flex items-center gap-4">
            <button
              onClick={() => setActiveModal('risk_details')}
              className="text-xs font-bold text-primary hover:underline min-h-[36px]"
            >
              View Breakdown
            </button>
            <button
              onClick={() => setActiveModal('behavioral_sim')}
              className="text-xs font-bold text-secondary hover:text-primary flex items-center gap-1 min-h-[36px]"
            >
              <Icons.SlidersHorizontal className="w-3.5 h-3.5" /> Adjust Inputs
            </button>
          </div>
        </div>

        {/* Premium Card */}
        <div className="luminous-gradient text-on-primary rounded-3xl p-6 md:p-8 shadow-[0_8px_24px_rgba(0,63,177,0.15)] flex flex-col justify-between overflow-hidden relative md:col-span-1 lg:col-span-2">
          <div className="absolute top-0 right-0 p-6 opacity-15 pointer-events-none">
            <Icons.ShieldCheck className="w-24 h-24 md:w-32 md:h-32" />
          </div>
          <div className="relative z-10">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <p className="text-white/80 text-xs md:text-sm font-bold tracking-widest uppercase">
                {data.policyTier} • {data.policyNumber}
              </p>
              <div className="flex items-center gap-2">
                {loadingAI && <Icons.Loader2 className="w-4 h-4 animate-spin text-white" />}
                <button
                  onClick={() => setActiveModal('policy_config')}
                  className="bg-white/15 hover:bg-white/25 text-white text-xs font-bold px-3.5 py-2 rounded-full transition-colors min-h-[40px]"
                >
                  Configure Plan
                </button>
              </div>
            </div>
            <h2 className="font-headline font-extrabold text-2xl md:text-4xl mt-3 tracking-tight">
              {t('home.weeklyPremium')}
            </h2>
          </div>
          <div className="mt-5 flex flex-wrap items-baseline gap-3 relative z-10">
            <span className="text-5xl md:text-6xl font-headline font-bold tracking-tighter">
              <AnimatedRupee value={aiPricing ? aiPricing.recommendedPremium : data.premium} />
            </span>
            <span className="text-white/80 font-bold text-lg">/ week</span>
            <span className="ml-auto text-xs font-bold bg-white/15 px-3 py-1 rounded-full">
              Cover up to ₹{(data.coverageLimit || 35000).toLocaleString('en-IN')}
            </span>
          </div>
          <div className="mt-5 pt-5 border-t border-white/15 flex flex-col sm:flex-row justify-between sm:items-center gap-4 relative z-10">
            <div className="flex flex-col">
              <span className="text-sm font-medium opacity-90">
                {aiPricing ? aiPricing.adjustmentReason : data.premiumReasoning}
              </span>
              <div className="flex flex-wrap items-center gap-4 mt-2.5">
                <button
                  onClick={() => setActiveModal('ai_pricing')}
                  className="text-xs font-bold text-white/90 hover:text-white flex items-center gap-1 uppercase tracking-wider min-h-[36px]"
                >
                  <Icons.Zap className="w-3.5 h-3.5" /> View AI Analysis
                </button>
                <button
                  onClick={() => loadDashboard(true)}
                  disabled={loadingAI}
                  className="text-xs font-bold text-white/90 hover:text-white flex items-center gap-1 uppercase tracking-wider disabled:opacity-50 min-h-[36px]"
                >
                  <Icons.Brain className="w-3.5 h-3.5" /> {loadingAI ? 'Recalculating...' : 'Re-run Assessment'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Weather & Parametric Triggers Card */}
      {weather && (
        <section className="insparx-card p-6 md:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-headline font-bold text-xl text-on-surface">
                  {t('home.liveWeather')}
                </h3>
                <span className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full ${sourceBadge.cls}`}>
                  {sourceBadge.label}
                </span>
              </div>
              <p className="text-xs text-secondary mt-0.5">
                {weather.city} • {weather.condition} • Observed{' '}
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
              className="luminous-gradient text-white px-5 py-2.5 rounded-xl font-bold text-xs shadow-md flex items-center gap-2 min-h-[44px] disabled:opacity-50 self-start sm:self-auto"
            >
              {checkingTriggers ? (
                <Icons.Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Icons.Zap className="w-4 h-4" />
              )}
              {checkingTriggers ? t('home.checkingTriggers') : t('home.checkTriggers')}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <WeatherStat icon={<Icons.Thermometer />} label="Temp" value={`${weather.temperatureC}°C`} />
            <WeatherStat icon={<Icons.CloudRain />} label="Rain" value={`${weather.precipitationMmH} mm/h`} />
            <WeatherStat icon={<Icons.Wind />} label="Wind" value={`${weather.windSpeedKmh} km/h`} />
            <WeatherStat icon={<Icons.AlertTriangle />} label="US AQI" value={String(weather.usAqi)} />
            <WeatherStat icon={<Icons.Droplets />} label="Humidity" value={`${weather.humidityPct}%`} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {paramTriggers.map((t: any) => (
              <div key={t.id} className="p-4 rounded-2xl bg-surface-container-low space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-headline font-bold text-sm text-on-surface">{t.name}</span>
                    {t.firing && (
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300">
                        Firing
                      </span>
                    )}
                    {!t.eligible && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                        Locked
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-bold text-primary">
                    {t.observed} / {t.threshold} {t.unit}
                  </span>
                </div>
                <div className="h-2 w-full bg-surface-container-highest rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      t.firing ? 'bg-red-500' : t.proximityPct >= 75 ? 'bg-amber-500' : 'bg-primary'
                    }`}
                    style={{ width: `${t.proximityPct > 0 ? Math.min(100, Math.max(4, t.proximityPct)) : 0}%` }}
                  />
                </div>
                <div className="flex justify-between items-center text-[11px] text-secondary">
                  <span>{t.proximityPct}% to threshold</span>
                  <span>{t.eligible ? `${t.lostHours}h auto-payout` : t.ineligibleReason}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 24h Forecast Alert Card + Safe Rider Rewards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {data.forecast && (
          <section className="insparx-card p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    24h Forecast Alert
                  </span>
                  <span className="text-[10px] font-bold text-secondary uppercase">
                    {data.forecast.source === 'open-meteo' ? 'Open-Meteo Hourly' : 'Forecast Model'}
                  </span>
                </div>
                <h3 className="font-headline font-extrabold text-lg text-on-surface mt-2">
                  {data.forecast.headline}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleEnablePushAlerts}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-primary/10 text-primary text-xs font-bold shrink-0 flex items-center gap-1.5"
              >
                <Icons.Bell className="w-3.5 h-3.5" />
                {pushSubscribed ? 'Push Active' : vapidConfigured ? 'Enable Push' : 'In-App Alerts'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(data.forecast.items || []).map((item: any) => (
                <div key={item.id} className="p-3 rounded-2xl bg-surface-container-low">
                  <p className="text-[11px] font-bold text-secondary">{item.shortName}</p>
                  <p
                    className={`font-headline font-extrabold text-xl ${
                      item.probability >= 60 ? 'text-amber-600' : 'text-on-surface'
                    }`}
                  >
                    {item.probability}%
                  </p>
                  <p className="text-[10px] text-secondary">
                    Peak {item.peakValue} {item.unit}
                  </p>
                </div>
              ))}
            </div>

            {data.forecast.suggestMonsoonRider && data.forecast.monsoonSuggestionText && (
              <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-xs text-blue-900 dark:text-blue-200 font-medium">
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
                  className="px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-bold shrink-0"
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
                  <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Safe Rider Rewards
                  </span>
                  {rewardsData.discountInr > 0 && (
                    <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary">
                      -₹{rewardsData.discountInr}/wk Discount Active
                    </span>
                  )}
                </div>
                <h3 className="font-headline font-extrabold text-lg text-on-surface mt-2">
                  {rewardsData.streakWeeks}-Week Safety Streak
                </h3>
                <p className="text-xs text-secondary">
                  Qualifies when Safety Score ≥ 85 & Harsh Braking ≤ 2/wk.
                </p>
              </div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(rewardsData.leaderboardOptIn)}
                  onChange={handleToggleLeaderboard}
                  className="w-4 h-4 accent-primary"
                />
                Leaderboard
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              {['4-Week Safe Streak', '12-Week Safe Streak', '26-Week Safe Streak'].map((b) => {
                const earned = (rewardsData.badges || []).includes(b);
                return (
                  <span
                    key={b}
                    className={`text-[11px] font-bold px-3 py-1 rounded-full flex items-center gap-1 ${
                      earned
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-surface-container-low text-secondary opacity-70'
                    }`}
                  >
                    <Icons.Award className="w-3.5 h-3.5" /> {b}
                  </span>
                );
              })}
            </div>

            <div className="pt-2 border-t border-outline-variant/30 space-y-1.5">
              <p className="text-[11px] font-bold text-secondary uppercase">
                {rewardsData.city} City Leaderboard (Initials Only)
              </p>
              {(rewardsData.leaderboard || []).length === 0 ? (
                <p className="text-xs text-secondary">
                  Opt in above to appear on your city leaderboard with initials only.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {rewardsData.leaderboard.slice(0, 6).map((entry: any) => (
                    <div key={`${entry.rank}-${entry.initials}`} className="p-2 rounded-xl bg-surface-container-low text-xs">
                      <span className="font-extrabold text-primary">#{entry.rank} {entry.initials}</span>
                      <span className="block text-[10px] text-secondary">
                        {entry.streakWeeks}w • {entry.safetyScore}/100
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Latest Claim Banner (clean status-accented card) */}
      {latestClaim && (() => {
        const bannerStyles =
          latestClaim.status === 'PAID' || latestClaim.status === 'APPROVED'
            ? {
                accent: 'border-l-4 border-l-emerald-500',
                badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
                iconWrap: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
                icon: <Icons.CheckCircle className="w-6 h-6" />,
              }
            : latestClaim.status === 'REJECTED'
            ? {
                accent: 'border-l-4 border-l-red-500',
                badge: 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300',
                iconWrap: 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300',
                icon: <Icons.AlertTriangle className="w-6 h-6" />,
              }
            : latestClaim.status === 'PROCESSING'
            ? {
                accent: 'border-l-4 border-l-blue-500',
                badge: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
                iconWrap: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
                icon: <Icons.Radar className="w-6 h-6" />,
              }
            : {
                accent: 'border-l-4 border-l-amber-500',
                badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
                iconWrap: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
                icon: <Icons.Clock className="w-6 h-6" />,
              };

        return (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className={`insparx-card ${bannerStyles.accent} p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4`}
          >
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${bannerStyles.iconWrap}`}>
                {bannerStyles.icon}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-headline font-bold text-base md:text-lg text-on-surface">
                    Latest Claim: {latestClaim.title}
                  </h4>
                  <span className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full ${bannerStyles.badge}`}>
                    {latestClaim.status}
                  </span>
                </div>
                <p className="text-secondary text-xs md:text-sm mt-1">
                  {latestClaim.detail} • Payout <strong className="text-on-surface">{latestClaim.amount}</strong> ({latestClaim.claimNumber})
                </p>
              </div>
            </div>
            <button
              onClick={() => setActiveModal('claim_details')}
              className="px-5 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container-high text-on-surface font-bold text-xs border border-outline-variant/60 transition-colors w-full md:w-auto min-h-[44px] shrink-0"
            >
              View Details
            </button>
          </motion.div>
        );
      })()}

      {/* Behavioral Risk Triggers & Policy Management */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-1 space-y-4">
          <h3 className="font-headline font-bold text-lg px-1">Policy Management</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-4">
            <ActionCard
              icon={<Icons.History />}
              title="Premium History"
              desc="Trend chart & calculation logs"
              onClick={() => setActiveModal('premium_history')}
            />
            <ActionCard
              icon={<Icons.SlidersHorizontal />}
              title="Behavioral Simulator"
              desc="Test activity & safety impact"
              onClick={() => setActiveModal('behavioral_sim')}
            />
            <ActionCard
              icon={<Icons.Download />}
              title="Policy Certificate (PDF)"
              desc="Download A4 coverage certificate"
              onClick={handleDownloadCertificate}
            />
          </div>
        </section>

        <section className="lg:col-span-2 space-y-4">
          <div className="flex justify-between items-center px-1">
            <h3 className="font-headline font-bold text-lg">Behavioral Risk Factors</h3>
            <Link to="/monitoring" className="text-xs font-bold text-primary hover:underline">
              Open Live Corridor Map →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {data.triggers?.map((trigger: any) => {
              const Icon = (Icons as any)[trigger.icon];
              return (
                <div
                  key={trigger.id}
                  className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm border border-outline-variant/40 flex items-center gap-4"
                >
                  <div
                    className={`p-3 rounded-xl ${
                      trigger.color === 'emerald'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : trigger.color === 'blue'
                        ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : trigger.color === 'amber'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    }`}
                  >
                    {Icon && <Icon className="w-5 h-5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-center mb-0.5">
                      <span className="text-[10px] font-bold text-secondary uppercase tracking-widest">
                        {trigger.type}
                      </span>
                      <span
                        className={`text-[10px] font-bold ${
                          trigger.impact < 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : trigger.impact > 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-primary'
                        }`}
                      >
                        {trigger.impact === 0
                          ? 'NEUTRAL'
                          : trigger.impact < 0
                          ? `-₹${Math.abs(trigger.impact)}`
                          : `+₹${trigger.impact}`}
                      </span>
                    </div>
                    <h4 className="font-bold text-on-surface text-sm">{trigger.title}</h4>
                    <p className="text-[11px] text-on-surface-variant line-clamp-2">{trigger.desc}</p>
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
          <p className="text-sm text-secondary">
            Real-time scoring combines driving telemetry, shift timing, and zone hazards.
          </p>
          <div className="space-y-3">
            <div className="flex justify-between items-center p-3 bg-surface-container-low rounded-xl">
              <span className="text-sm font-medium">Safety Driving Score</span>
              <span className="text-emerald-600 font-bold">{data.behavioral?.safetyDrivingScore}/100</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-surface-container-low rounded-xl">
              <span className="text-sm font-medium">Zone Risk Level</span>
              <span className="text-primary font-bold">{data.behavioral?.zoneRiskLevel}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-surface-container-low rounded-xl">
              <span className="text-sm font-medium">Night Shift Exposure</span>
              <span className="text-on-surface font-bold">{data.behavioral?.nightShiftRatio}%</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-surface-container-low rounded-xl">
              <span className="text-sm font-medium">Daily Trips / Harsh Braking</span>
              <span className="text-on-surface font-bold">
                {data.behavioral?.avgDailyTrips} trips • {data.behavioral?.harshBrakingEvents} events
              </span>
            </div>
          </div>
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
            <p className="text-xs text-secondary">
              Modify activity & telemetry inputs to recalculate your risk score and dynamic weekly premium.
            </p>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span>Safety Driving Score</span>
                  <span className="text-primary">{behavioralDraft.safetyDrivingScore}/100</span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={100}
                  value={behavioralDraft.safetyDrivingScore}
                  onChange={(e) =>
                    setBehavioralDraft({ ...behavioralDraft, safetyDrivingScore: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span>Night Shift Ratio</span>
                  <span className="text-primary">{behavioralDraft.nightShiftRatio}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={behavioralDraft.nightShiftRatio}
                  onChange={(e) =>
                    setBehavioralDraft({ ...behavioralDraft, nightShiftRatio: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-secondary uppercase">Avg Daily Trips</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={behavioralDraft.avgDailyTrips}
                    onChange={(e) =>
                      setBehavioralDraft({ ...behavioralDraft, avgDailyTrips: Number(e.target.value) })
                    }
                    className="w-full mt-1 bg-surface-container-low rounded-xl p-2.5 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-secondary uppercase">Harsh Braking / Wk</label>
                  <input
                    type="number"
                    min={0}
                    max={25}
                    value={behavioralDraft.harshBrakingEvents}
                    onChange={(e) =>
                      setBehavioralDraft({ ...behavioralDraft, harshBrakingEvents: Number(e.target.value) })
                    }
                    className="w-full mt-1 bg-surface-container-low rounded-xl p-2.5 text-sm font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-secondary uppercase">Zone Risk</label>
                  <select
                    value={behavioralDraft.zoneRiskLevel}
                    onChange={(e) => setBehavioralDraft({ ...behavioralDraft, zoneRiskLevel: e.target.value })}
                    className="w-full mt-1 bg-surface-container-low rounded-xl p-2.5 text-sm font-bold"
                  >
                    <option value="Low">Low</option>
                    <option value="Moderate">Moderate</option>
                    <option value="High">High</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-secondary uppercase">Outdoor Hrs / Day</label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={behavioralDraft.weatherExposureHours}
                    onChange={(e) =>
                      setBehavioralDraft({ ...behavioralDraft, weatherExposureHours: Number(e.target.value) })
                    }
                    className="w-full mt-1 bg-surface-container-low rounded-xl p-2.5 text-sm font-bold"
                  />
                </div>
              </div>
            </div>
            <button
              onClick={handleRecalculateBehavioral}
              disabled={loadingAI}
              className="w-full luminous-gradient text-white py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50 min-h-[48px]"
            >
              {loadingAI ? <Icons.Loader2 className="w-4 h-4 animate-spin" /> : <Icons.Zap className="w-4 h-4" />}
              {loadingAI ? 'Recalculating...' : 'Apply & Recalculate AI Premium'}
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
            <p className="text-xs font-bold text-secondary uppercase tracking-widest">Select Coverage Tier</p>
            {(policiesMeta?.availableTiers || []).map((t: any) => (
              <button
                key={t.tier}
                onClick={() => setSelectedTier(t.tier)}
                className={`w-full text-left p-4 rounded-2xl border transition-all ${
                  selectedTier === t.tier
                    ? 'border-primary bg-primary/5'
                    : 'border-outline-variant bg-surface-container-low'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="font-headline font-bold text-on-surface">{t.tier}</span>
                  <span className="font-bold text-primary text-sm">
                    Base ₹{t.basePremium}/wk • Cover ₹{t.coverageLimit.toLocaleString('en-IN')}
                  </span>
                </div>
                <p className="text-xs text-secondary mt-1">{t.description}</p>
              </button>
            ))}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-bold text-secondary uppercase tracking-widest">Billing Option</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedBillingMode('weekly')}
                className={`p-3 rounded-xl border text-left text-xs font-bold ${
                  selectedBillingMode === 'weekly'
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-outline-variant text-on-surface'
                }`}
              >
                Weekly Plan
                <span className="block font-normal text-secondary mt-0.5">Fixed Monday 06:00 IST billing</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedBillingMode('hourly')}
                className={`p-3 rounded-xl border text-left text-xs font-bold ${
                  selectedBillingMode === 'hourly'
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-outline-variant text-on-surface'
                }`}
              >
                Pay-Per-Active-Hour
                <span className="block font-normal text-secondary mt-0.5">
                  ₹{selectedTier === 'Essential' ? '1.2' : selectedTier === 'Sanctuary Pro' ? '2.4' : '1.6'}/hr while on shift
                </span>
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-bold text-secondary uppercase tracking-widest">Optional Riders</p>
            {(policiesMeta?.availableAddons || []).map((a: any) => {
              const checked = selectedAddons.includes(a.name);
              return (
                <button
                  key={a.name}
                  onClick={() => toggleAddon(a.name)}
                  className={`w-full flex justify-between items-center p-3 rounded-xl border text-sm font-bold min-h-[44px] ${
                    checked ? 'border-primary bg-primary/5 text-primary' : 'border-outline-variant text-on-surface'
                  }`}
                >
                  <span>{a.name}</span>
                  <span>+₹{a.weeklyPrice}/wk</span>
                </button>
              );
            })}
          </div>
          <button
            onClick={handleSavePolicyConfig}
            disabled={savingPolicy}
            className="w-full luminous-gradient text-white py-3.5 rounded-2xl font-bold text-sm min-h-[48px]"
          >
            {savingPolicy ? 'Updating Policy...' : 'Save Policy & Recalculate'}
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
              className={`p-5 rounded-2xl border flex items-center gap-4 ${
                latestClaim.status === 'REJECTED'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : latestClaim.status === 'PENDING'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : latestClaim.status === 'PROCESSING'
                  ? 'bg-blue-50 border-blue-200 text-blue-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <Icons.ShieldCheck className="w-7 h-7 shrink-0" />
              <div>
                <h4 className="font-bold">
                  {latestClaim.title} • {latestClaim.status}
                </h4>
                <p className="text-xs opacity-80">{latestClaim.detail}</p>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between p-3 bg-surface-container-low rounded-xl text-sm">
                <span className="text-secondary">Claim ID</span>
                <span className="font-bold">{latestClaim.claimNumber}</span>
              </div>
              <div className="flex justify-between p-3 bg-surface-container-low rounded-xl text-sm">
                <span className="text-secondary">Disruption Duration</span>
                <span className="font-bold">{latestClaim.disruptionHours} Hours</span>
              </div>
              <div className="flex justify-between p-3 bg-surface-container-low rounded-xl text-sm">
                <span className="text-secondary">Telemetry Confidence</span>
                <span className="font-bold">{latestClaim.telemetryConfidence}%</span>
              </div>
              <div className="flex justify-between p-3 bg-surface-container-low rounded-xl text-sm">
                <span className="text-secondary">Payout Amount</span>
                <span className="font-bold text-emerald-600">{latestClaim.amount}</span>
              </div>
            </div>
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
          <div className="space-y-6">
            <div className="bg-primary/5 p-6 rounded-2xl border border-primary/10">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2">
                  <Icons.Zap className="text-primary w-5 h-5" />
                  <h4 className="font-headline font-bold text-primary text-lg">Risk & Pricing Engine</h4>
                </div>
                <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-surface-container-lowest text-primary border border-primary/15">
                  {aiPricing.source === 'gemini' ? 'Gemini AI' : 'Actuarial Engine'}
                </span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed mb-4">{aiPricing.riskAnalysis}</p>
              <div className="p-4 bg-surface-container-lowest rounded-xl border border-primary/5 space-y-2">
                <p className="text-[10px] font-bold text-secondary uppercase tracking-widest mb-1">Adjustment</p>
                <p className="font-headline font-bold text-lg text-primary">{aiPricing.adjustmentReason}</p>
                <div className="pt-2 border-t border-outline-variant/30 flex justify-between text-xs font-semibold">
                  <span className="text-secondary">Safe Rider Streak Discount</span>
                  <span className="text-emerald-600">
                    -₹{Number((aiPricing as any).safetyDiscount ?? data.safetyDiscount ?? 0)}/week
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h5 className="font-bold text-on-surface text-xs uppercase tracking-widest">Coverage Recommendations</h5>
              {aiPricing.coverageSuggestions.map((suggestion, i) => (
                <div key={i} className="flex items-center gap-3 p-3 bg-surface-container-low rounded-xl">
                  <Icons.PlusCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-sm font-medium text-on-surface">{suggestion}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-8 text-center">
            <Icons.Loader2 className="w-8 h-8 animate-spin text-primary mx-auto mb-4" />
            <p className="text-secondary font-bold">Generating AI Insights...</p>
          </div>
        )}
      </Modal>

      {/* Premium History Modal with Recharts line chart */}
      <Modal
        isOpen={activeModal === 'premium_history'}
        onClose={() => setActiveModal(null)}
        title="Dynamic Premium History"
      >
        <Suspense
          fallback={<div className="h-48 flex items-center justify-center text-xs text-secondary">Loading chart...</div>}
        >
          <PremiumHistoryChart data={data.premiumHistory || []} />
        </Suspense>
        <div className="space-y-3">
          {(data.premiumHistory || []).map((log: any, i: number) => (
            <div key={i} className="flex justify-between items-center p-4 bg-surface-container-low rounded-2xl">
              <div className="pr-4">
                <p className="font-bold text-on-surface">{log.date}</p>
                <p className="text-[11px] text-secondary font-medium">{log.reasoning}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-headline font-bold text-primary">₹{log.amount}</p>
                <p className="text-[10px] text-emerald-600 font-bold uppercase tracking-widest">
                  {log.status} • {log.riskTier}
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
  <div className="p-3 rounded-2xl bg-surface-container-low flex items-center gap-2.5">
    <div className="text-primary shrink-0">{React.cloneElement(icon, { className: 'w-4 h-4' })}</div>
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase text-secondary">{label}</p>
      <p className="font-headline font-bold text-sm text-on-surface truncate">{value}</p>
    </div>
  </div>
);

const ActionCard = ({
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
    onClick={onClick}
    className="flex flex-col items-start p-5 bg-surface-container-low hover:bg-surface-container-high transition-all rounded-2xl text-left group w-full border border-transparent hover:border-primary/10 min-h-[44px]"
  >
    <div className="bg-primary/10 p-3 rounded-xl text-primary mb-3 group-hover:scale-105 transition-transform">
      {React.cloneElement(icon, { className: 'w-6 h-6 fill-primary/20' })}
    </div>
    <span className="font-headline font-bold text-on-surface text-base">{title}</span>
    <span className="text-xs text-on-surface-variant mt-1 font-medium">{desc}</span>
  </button>
);

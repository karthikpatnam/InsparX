import React, { Suspense, lazy, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { CardsSkeleton } from './Skeletons';
import { useI18n } from '../context/I18nContext';
import { api } from '../services/api';

const ZoneMap = lazy(() => import('./ZoneMap'));

export const Monitoring: React.FC = () => {
  const { t } = useI18n();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadMonitoring = async (silent = false) => {
    if (!silent) setError(null);
    setRefreshing(true);
    try {
      const res = await api.getMonitoring();
      setData(res);
    } catch (err) {
      const msg = (err as Error).message || 'Failed to load monitoring telemetry';
      if (!data) setError(msg);
      toast.error(msg);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadMonitoring();
    const interval = setInterval(() => loadMonitoring(true), 60000);
    return () => clearInterval(interval);
  }, []);

  if (error && !data) {
    return (
      <div className="p-8 text-center space-y-4 bg-surface-container-lowest rounded-3xl border border-error/20">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error font-bold">{error}</p>
        <button
          onClick={() => loadMonitoring()}
          className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-bold min-h-[44px]"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return <CardsSkeleton />;

  const weather = data.liveWeather;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl md:text-4xl font-extrabold tracking-tight text-on-surface mb-2">
            {t('monitoring.title')}
          </h1>
          <p className="text-secondary text-base md:text-lg max-w-2xl">
            Real-time behavioral & hyper-local risk map for your {data.platform} route in {data.location}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadMonitoring(true)}
          disabled={refreshing}
          className="self-start sm:self-auto min-h-[44px] px-4 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container-high font-bold text-xs text-on-surface flex items-center gap-2"
        >
          <Icons.RefreshCw className={`w-4 h-4 text-primary ${refreshing ? 'animate-spin' : ''}`} />
          Refresh (60s auto)
        </button>
      </div>

      {/* Bento Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Real Leaflet Map View Widget */}
        <div className="lg:col-span-8 bg-surface-container-lowest rounded-3xl shadow-[0_8px_24px_rgba(25,27,35,0.06)] overflow-hidden relative min-h-[400px] lg:min-h-[480px] border border-outline-variant/40">
          <Suspense
            fallback={
              <div className="h-[420px] flex items-center justify-center text-sm font-bold text-secondary">
                Loading interactive corridor map...
              </div>
            }
          >
            <ZoneMap
              lat={weather?.lat ?? 19.076}
              lon={weather?.lon ?? 72.8777}
              city={data.city || 'Mumbai'}
              zoneLabel={data.location}
              riskTier={data.riskTier}
              numericRiskScore={data.numericRiskScore}
            />
          </Suspense>

          {weather && (
            <div className="absolute top-3 right-3 sm:top-4 sm:right-4 z-[400] bg-white/95 dark:bg-slate-900/92 backdrop-blur-md px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-2xl shadow-lg border border-outline-variant/40 max-w-[215px] sm:max-w-[270px]">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[10px] uppercase tracking-widest font-bold text-secondary">
                  Live Atmospheric
                </span>
                <span className="text-[10px] font-bold text-primary uppercase">
                  {weather.source === 'open-meteo' ? 'Open-Meteo' : 'Simulated'}
                </span>
              </div>
              <p className="font-headline font-bold text-on-surface text-sm sm:text-base">
                {weather.temperatureC}°C • {weather.condition}
              </p>
              <p className="text-[11px] sm:text-xs text-secondary mt-0.5 flex flex-wrap gap-x-1.5">
                <span className="whitespace-nowrap">Rain {weather.precipitationMmH} mm/h</span>
                <span>•</span>
                <span className="whitespace-nowrap">Wind {weather.windSpeedKmh} km/h</span>
                <span>•</span>
                <span className="whitespace-nowrap">AQI {weather.usAqi}</span>
              </p>
            </div>
          )}

          <div className="absolute bottom-7 left-3 sm:bottom-6 sm:left-4 z-[400] bg-white/95 dark:bg-slate-900/92 backdrop-blur-md px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-2xl shadow-xl border border-outline-variant/40 max-w-[230px] sm:max-w-[260px]">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-2.5 h-2.5 bg-primary rounded-full animate-pulse" />
              <span className="text-[10px] font-bold text-on-surface tracking-widest uppercase">
                Delivery Zone
              </span>
            </div>
            <p className="text-xs text-secondary">
              {data.location} —{' '}
              <span className="text-on-surface font-bold">
                {data.riskTier} Risk ({data.numericRiskScore}/100)
              </span>
            </p>
          </div>
        </div>

        {/* Risk Metrics Side Column */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          <div className="luminous-gradient p-8 rounded-3xl text-on-primary relative overflow-hidden flex-1 flex flex-col justify-center shadow-xl">
            <div className="relative z-10">
              <h3 className="font-headline font-bold text-xl mb-1">Safety Index</h3>
              <div className="flex items-baseline gap-2 mt-4">
                <span className="text-7xl font-headline font-extrabold tracking-tighter">{data.safetyIndex}</span>
                <span className="text-xl opacity-80 font-bold">/100</span>
              </div>
              <p className="mt-6 text-sm md:text-base font-medium leading-relaxed opacity-90">
                Driving Score: <span className="font-bold">{data.behavioral?.safetyDrivingScore}/100</span> across{' '}
                {data.behavioral?.avgDailyTrips} daily trips.
              </p>
            </div>
            <div className="absolute -right-8 -bottom-8 w-48 h-48 bg-white/10 rounded-full blur-3xl" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <StatCard icon={<Icons.Search />} label="Visibility" value={data.visibility} color="secondary" />
            <StatCard icon={<Icons.TrendingUp />} label="Traffic" value={data.traffic} color="tertiary" />
          </div>
        </div>

        {/* AI Risk Insights */}
        <div className="lg:col-span-12">
          <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-sm border border-outline-variant/40">
            <div className="flex items-center gap-3 mb-6">
              <div className="bg-primary/10 p-3 rounded-xl text-primary">
                <Icons.Brain className="w-6 h-6" />
              </div>
              <h3 className="font-headline font-bold text-2xl text-on-surface tracking-tight">
                Behavioral & Environmental Telemetry
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2 p-6 bg-primary/5 rounded-2xl border border-primary/10">
                <p className="text-[10px] font-bold text-primary uppercase tracking-widest">Activity Exposure</p>
                <h4 className="font-bold text-on-surface text-lg">
                  {data.behavioral?.nightShiftRatio}% Night Shift • {data.behavioral?.weatherExposureHours}h Outdoor
                </h4>
                <p className="text-sm text-secondary leading-relaxed font-medium">
                  Operating in a {data.behavioral?.zoneRiskLevel} risk corridor with{' '}
                  {data.behavioral?.harshBrakingEvents} harsh braking events logged this week.
                </p>
              </div>
              <div className="space-y-2 p-6 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200/60">
                <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-widest">
                  Zero-Touch Readiness
                </p>
                <h4 className="font-bold text-emerald-900 dark:text-emerald-100 text-lg">
                  Auto-Trigger Telemetry Armed
                </h4>
                <p className="text-sm text-emerald-800/80 dark:text-emerald-200/80 leading-relaxed font-medium">
                  Open-Meteo weather & AQI feeds monitor {data.city || data.location} every sweep so qualifying disruptions settle without paperwork.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Active Risk Triggers */}
        <div className="lg:col-span-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-headline text-2xl md:text-3xl font-bold text-on-surface">Active Risk Factors</h2>
            <div className="flex items-center gap-2 px-4 py-2 bg-error-container text-error text-xs font-bold rounded-full shadow-sm">
              <div className="w-2 h-2 bg-error rounded-full animate-pulse" />
              {data.triggers.length} TRACKED
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {data.triggers.map((trigger: any) => {
              const Icon = (Icons as any)[trigger.icon];
              return (
                <RiskTriggerCard
                  key={trigger.id}
                  icon={Icon ? <Icon /> : <Icons.AlertTriangle />}
                  title={trigger.title}
                  desc={trigger.desc}
                  progress={trigger.progress}
                  type={trigger.type}
                  color={trigger.color}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

const StatCard = ({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactElement<{ className?: string }>;
  label: string;
  value: string;
  color: string;
}) => (
  <div className="bg-surface-container-low p-6 rounded-3xl border border-transparent hover:border-primary/10 transition-all group">
    <div
      className={`mb-3 transition-transform group-hover:scale-110 ${
        color === 'tertiary' ? 'text-tertiary' : 'text-secondary'
      }`}
    >
      {React.cloneElement(icon, { className: 'w-6 h-6' })}
    </div>
    <p className="text-[10px] font-bold text-secondary uppercase tracking-widest">{label}</p>
    <p className="font-headline font-bold text-lg text-on-surface mt-1">{value}</p>
  </div>
);

interface RiskTriggerCardProps {
  icon: React.ReactElement<{ className?: string }>;
  title: string;
  desc: string;
  progress: number;
  type: string;
  color: string;
}

const RiskTriggerCard: React.FC<RiskTriggerCardProps> = ({ icon, title, desc, progress, type, color }) => (
  <div className="bg-surface-container-lowest p-6 rounded-2xl flex flex-col justify-between group hover:shadow-lg transition-all duration-300 border border-outline-variant/40">
    <div className="flex justify-between items-start mb-6">
      <div
        className={`w-12 h-12 rounded-xl flex items-center justify-center ${
          color === 'amber'
            ? 'bg-amber-100 text-amber-700'
            : color === 'error'
            ? 'bg-error-container text-error'
            : color === 'emerald'
            ? 'bg-emerald-100 text-emerald-700'
            : 'bg-primary/10 text-primary'
        }`}
      >
        {React.cloneElement(icon, { className: 'w-6 h-6' })}
      </div>
      <span className="text-[10px] font-bold bg-surface-container-highest px-3 py-1 rounded-full text-secondary">
        {type}
      </span>
    </div>
    <div>
      <h3 className="font-headline font-bold text-xl mb-2 text-on-surface">{title}</h3>
      <p className="text-sm text-secondary leading-relaxed mb-4">{desc}</p>
      <div className="h-2 w-full bg-surface-container-highest rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${
            color === 'amber'
              ? 'bg-amber-500'
              : color === 'error'
              ? 'bg-error'
              : color === 'emerald'
              ? 'bg-emerald-500'
              : 'bg-primary'
          }`}
          style={{ width: `${Math.min(100, Math.max(5, progress))}%` }}
        />
      </div>
    </div>
  </div>
);

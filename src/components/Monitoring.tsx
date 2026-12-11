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
      <div className="p-8 text-center space-y-4 insparx-card border-error-rule">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error-ink font-semibold">{error}</p>
        <button
          type="button"
          onClick={() => loadMonitoring()}
          className="px-5 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-sm font-semibold min-h-[44px] transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return <CardsSkeleton />;

  const weather = data.liveWeather;

  return (
    <div className="space-y-6 insparx-stagger">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-2xl md:text-3xl font-bold tracking-tight text-ink">
            {t('monitoring.title')}
          </h1>
          <p className="text-ink-2 text-sm md:text-base mt-1">
            Real-time behavioral and hyper-local risk map for your {data.platform} route in {data.location}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadMonitoring(true)}
          disabled={refreshing}
          className="self-start sm:self-auto min-h-[42px] px-4 py-2 rounded-lg border border-rule bg-surface hover:bg-paper-2 font-semibold text-xs text-ink flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          <Icons.RefreshCw className={`w-4 h-4 text-accent-text ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh (60s auto)</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 grid-flow-dense gap-5">
        {/* Interactive Corridor Map */}
        <div className="lg:col-span-8 insparx-card overflow-hidden relative min-h-[400px] lg:min-h-[460px]">
          <Suspense
            fallback={
              <div className="h-[420px] flex items-center justify-center text-sm font-medium text-ink-2">
                Loading interactive corridor map…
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
            <div className="absolute top-3 right-3 sm:top-4 sm:right-4 z-[350] bg-surface px-3.5 py-2.5 rounded-lg shadow-sm border border-rule max-w-[230px] sm:max-w-[280px]">
              <div className="flex items-center justify-between gap-3 mb-1">
                <span className="text-xs font-medium text-ink-2">Live Atmospheric</span>
                <span className="text-xs font-semibold text-accent-text">
                  {weather.source === 'open-meteo' ? 'Open-Meteo' : 'Simulated'}
                </span>
              </div>
              <p className="font-headline font-bold text-ink text-sm sm:text-base tabular-nums">
                {weather.temperatureC}°C, {weather.condition}
              </p>
              <p className="text-xs text-ink-2 mt-0.5 flex flex-wrap gap-x-2.5 tabular-nums">
                <span className="whitespace-nowrap">Rain {weather.precipitationMmH} mm/h</span>
                <span className="whitespace-nowrap">Wind {weather.windSpeedKmh} km/h</span>
                <span className="whitespace-nowrap">AQI {weather.usAqi}</span>
              </p>
            </div>
          )}

          <div className="absolute bottom-6 left-3 sm:left-4 z-[350] bg-surface px-3.5 py-2.5 rounded-lg shadow-sm border border-rule max-w-[240px] sm:max-w-[280px]">
            <div className="flex items-center gap-2 mb-0.5">
              <span className="w-2 h-2 bg-accent rounded-full" />
              <span className="text-xs font-medium text-ink-2">Delivery Zone</span>
            </div>
            <p className="text-xs text-ink-2 tabular-nums">
              {data.location}:{' '}
              <span className="text-ink font-semibold">
                {data.riskTier} Risk ({data.numericRiskScore}/100)
              </span>
            </p>
          </div>
        </div>

        {/* Safety Index & Corridor Stats */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          <div className="insparx-card p-6 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-headline font-bold text-base text-ink">Safety Index</h2>
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-md bg-accent-soft text-accent-text">
                  {data.riskTier} Risk
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 mt-4 tabular-nums">
                <span className="text-5xl md:text-6xl font-headline font-bold tracking-tight text-ink">
                  {data.safetyIndex}
                </span>
                <span className="text-lg text-ink-2 font-semibold">/100</span>
              </div>
            </div>

            <p className="mt-5 pt-4 border-t border-rule text-sm text-ink-2 tabular-nums">
              Driving Score: <strong className="text-ink">{data.behavioral?.safetyDrivingScore}/100</strong> across{' '}
              {data.behavioral?.avgDailyTrips} daily trips.
            </p>
          </div>

          <div className="grid grid-cols-2 border border-rule rounded-xl overflow-hidden bg-surface divide-x divide-rule">
            <StatCell icon={<Icons.Search />} label="Visibility" value={data.visibility} />
            <StatCell icon={<Icons.TrendingUp />} label="Traffic" value={data.traffic} />
          </div>
        </div>

        {/* Behavioral & Environmental Telemetry */}
        <div className="lg:col-span-12 insparx-card p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="bg-accent-soft p-2 rounded-lg text-accent-text">
              <Icons.Brain className="w-5 h-5" />
            </div>
            <h2 className="font-headline font-bold text-lg text-ink">
              Behavioral &amp; Environmental Telemetry
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-paper-2 rounded-lg border border-rule space-y-1.5">
              <p className="text-xs font-semibold text-accent-text">Activity Exposure</p>
              <h3 className="font-headline font-bold text-ink text-base tabular-nums">
                {data.behavioral?.nightShiftRatio}% Night Shift, {data.behavioral?.weatherExposureHours}h Outdoor
              </h3>
              <p className="text-sm text-ink-2 leading-relaxed tabular-nums">
                Operating in a {data.behavioral?.zoneRiskLevel} risk corridor with{' '}
                {data.behavioral?.harshBrakingEvents} harsh braking events logged this week.
              </p>
            </div>
            <div className="p-4 bg-success-soft rounded-lg border border-success-rule space-y-1.5">
              <p className="text-xs font-semibold text-success-ink">Zero-Touch Readiness</p>
              <h3 className="font-headline font-bold text-success-ink text-base">
                Auto-Trigger Telemetry Armed
              </h3>
              <p className="text-sm text-success-ink/90 leading-relaxed">
                Open-Meteo weather and AQI feeds monitor {data.city || data.location} every sweep so qualifying disruptions settle without paperwork.
              </p>
            </div>
          </div>
        </div>

        {/* Active Risk Factors */}
        <div className="lg:col-span-12 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-lg md:text-xl font-bold text-ink">Active Risk Factors</h2>
            <span className="px-3 py-1 bg-paper-2 border border-rule text-ink-2 text-xs font-semibold rounded-md tabular-nums">
              {data.triggers.length} tracked
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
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

const StatCell = ({
  icon,
  label,
  value,
}: {
  icon: React.ReactElement<{ className?: string }>;
  label: string;
  value: string;
}) => (
  <div className="p-4">
    <div className="flex items-center gap-2 text-ink-2 mb-1.5">
      {React.cloneElement(icon, { className: 'w-4 h-4 text-accent-text' })}
      <span className="text-xs font-medium">{label}</span>
    </div>
    <p className="font-headline font-bold text-base text-ink">{value}</p>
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
  <div className="insparx-card p-5 flex flex-col justify-between gap-4">
    <div className="flex justify-between items-start gap-3">
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
          color === 'amber'
            ? 'bg-warning-soft text-warning-ink'
            : color === 'error'
            ? 'bg-error-soft text-error-ink'
            : color === 'emerald'
            ? 'bg-success-soft text-success-ink'
            : 'bg-accent-soft text-accent-text'
        }`}
      >
        {React.cloneElement(icon, { className: 'w-5 h-5' })}
      </div>
      <span className="text-xs font-medium bg-paper-2 border border-rule px-2.5 py-0.5 rounded-md text-ink-2">
        {type}
      </span>
    </div>
    <div>
      <h3 className="font-headline font-bold text-base mb-1.5 text-ink">{title}</h3>
      <p className="text-sm text-ink-2 leading-relaxed mb-4">{desc}</p>
      <div className="h-1.5 w-full bg-paper-3 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${
            color === 'amber'
              ? 'bg-warning'
              : color === 'error'
              ? 'bg-error'
              : color === 'emerald'
              ? 'bg-success'
              : 'bg-accent'
          }`}
          style={{ width: `${Math.min(100, Math.max(5, progress))}%` }}
        />
      </div>
    </div>
  </div>
);

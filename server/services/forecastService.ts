import crypto from 'crypto';
import { PolicyRecord, UserRecord, VersionedTriggerRule } from '../models/schemas.js';
import { dataStore } from './dataStore.js';
import { getISTDateString, toISTDate } from './istDate.js';
import { notifyUser } from './notificationService.js';
import { sendPushToUser } from './pushService.js';
import { getActiveTriggerRuleVersion } from './triggerRulesService.js';
import { normalizeCityKey, resolveCityCoordinates } from './weatherService.js';

export interface HourlyForecastPayload {
  time: string[];
  precipitation: number[];
  temperature_2m: number[];
  wind_speed_10m: number[];
  us_aqi?: number[];
}

export interface TriggerForecastItem {
  id: VersionedTriggerRule['id'];
  name: string;
  shortName: string;
  probability: number;
  peakValue: number;
  threshold: number;
  unit: string;
  peakTimeIso: string;
  windowLabel: string;
  suggestMonsoonRider: boolean;
  withMonsoonRiderProbability?: number;
}

export interface ForecastSummary {
  city: string;
  source: 'open-meteo' | 'simulated';
  generatedAt: string;
  items: TriggerForecastItem[];
  topAlert: TriggerForecastItem | null;
  headline: string;
  suggestMonsoonRider: boolean;
  monsoonSuggestionText: string | null;
  hourlyPreview: Array<{
    time: string;
    precipitation: number;
    temperature: number;
    windSpeed: number;
  }>;
}

const FORECAST_CACHE_TTL_MS = 10 * 60 * 1000;
const forecastCache = new Map<string, { payload: HourlyForecastPayload; source: 'open-meteo' | 'simulated'; expiresAt: number }>();

export function clearForecastCache(): void {
  forecastCache.clear();
}

function formatWindowLabel(isoTime: string): string {
  const ist = toISTDate(isoTime);
  const startHour = ist.getUTCHours();
  const endHour = (startHour + 3) % 24;
  const fmt = (h: number) => {
    const period = h >= 12 ? 'PM' : 'AM';
    const hr12 = h % 12 === 0 ? 12 : h % 12;
    return `${hr12} ${period}`;
  };
  const prefix = startHour >= 18 || startHour < 5 ? 'tonight' : startHour < 12 ? 'this morning' : 'today';
  return `${prefix} ${fmt(startHour).replace(/ (AM|PM)/, '')}–${fmt(endHour)}`;
}

function scoreValueAgainstThreshold(peak: number, threshold: number): number {
  if (threshold <= 0) return 0;
  if (peak >= threshold) {
    return Math.min(97, Math.round(70 + ((peak - threshold) / threshold) * 28));
  }
  const ratio = peak / threshold;
  if (ratio >= 0.65) {
    return Math.round(35 + ((ratio - 0.65) / 0.35) * 34);
  }
  return Math.max(5, Math.round((ratio / 0.65) * 34));
}

export function computeForecastProbabilities(
  hourly: HourlyForecastPayload,
  policy: PolicyRecord | null,
  rules: VersionedTriggerRule[]
): {
  items: TriggerForecastItem[];
  topAlert: TriggerForecastItem | null;
  headline: string;
  suggestMonsoonRider: boolean;
  monsoonSuggestionText: string | null;
} {
  const count = Math.min(24, hourly.time?.length || 0);
  const hasMonsoonRider = Boolean(policy?.addons?.includes('Monsoon Surge Cover'));

  const shortNames: Record<VersionedTriggerRule['id'], string> = {
    HEAVY_RAIN: 'Heavy Rain',
    STORM: 'Severe Storm',
    HEATWAVE: 'Heatwave',
    SEVERE_AQI: 'Severe AQI',
  };

  const items: TriggerForecastItem[] = rules.map((rule) => {
    let series: number[] = [];
    if (rule.id === 'HEAVY_RAIN') series = hourly.precipitation || [];
    else if (rule.id === 'STORM') series = hourly.wind_speed_10m || [];
    else if (rule.id === 'HEATWAVE') series = hourly.temperature_2m || [];
    else if (rule.id === 'SEVERE_AQI') series = hourly.us_aqi || [];

    let peakValue = 0;
    let peakIndex = 0;
    for (let i = 0; i < count; i++) {
      const val = Number(series[i] ?? 0);
      if (i === 0 || val > peakValue) {
        peakValue = val;
        peakIndex = i;
      }
    }

    const effectiveThreshold =
      rule.id === 'HEAVY_RAIN' && hasMonsoonRider && rule.monsoonRiderThreshold !== undefined
        ? rule.monsoonRiderThreshold
        : rule.baseThreshold;

    const probability = scoreValueAgainstThreshold(peakValue, effectiveThreshold);
    let withMonsoonRiderProbability: number | undefined;
    let suggestMonsoonRider = false;

    if (rule.id === 'HEAVY_RAIN' && !hasMonsoonRider && rule.monsoonRiderThreshold !== undefined) {
      withMonsoonRiderProbability = scoreValueAgainstThreshold(peakValue, rule.monsoonRiderThreshold);
      if (withMonsoonRiderProbability > probability && peakValue >= 2.5) {
        suggestMonsoonRider = true;
      }
    }

    const peakTimeIso = hourly.time?.[peakIndex] || new Date().toISOString();
    return {
      id: rule.id,
      name: rule.name,
      shortName: shortNames[rule.id],
      probability,
      peakValue: Number(peakValue.toFixed(1)),
      threshold: effectiveThreshold,
      unit: rule.unit,
      peakTimeIso,
      windowLabel: formatWindowLabel(peakTimeIso),
      suggestMonsoonRider,
      withMonsoonRiderProbability,
    };
  });

  const sorted = [...items].sort((a, b) => b.probability - a.probability);
  const topAlert = sorted[0] || null;
  const rainItem = items.find((i) => i.id === 'HEAVY_RAIN');
  const suggestMonsoonRider = Boolean(rainItem?.suggestMonsoonRider);

  const headline = topAlert
    ? `${topAlert.probability}% chance of a ${topAlert.shortName} trigger ${topAlert.windowLabel}`
    : 'Low weather disruption risk over the next 24 hours';

  const monsoonSuggestionText =
    suggestMonsoonRider && rainItem
      ? `Add Monsoon Surge Cover (+₹6/wk) to lower your rain threshold from ${rainItem.threshold} to 5.0 mm/h (${rainItem.withMonsoonRiderProbability}% trigger coverage tonight).`
      : null;

  return {
    items,
    topAlert,
    headline,
    suggestMonsoonRider,
    monsoonSuggestionText,
  };
}

function buildSimulatedHourlyForecast(city: string): HourlyForecastPayload {
  const key = normalizeCityKey(city);
  const now = Date.now();
  const time: string[] = [];
  const precipitation: number[] = [];
  const temperature_2m: number[] = [];
  const wind_speed_10m: number[] = [];
  const us_aqi: number[] = [];

  for (let i = 0; i < 24; i++) {
    const t = new Date(now + i * 3600 * 1000);
    time.push(t.toISOString());
    const istHour = toISTDate(t).getUTCHours();
    const isEvening = istHour >= 19 && istHour <= 22;

    if (key.includes('mumbai') || key.includes('kochi') || key.includes('chennai')) {
      precipitation.push(isEvening ? 6.8 : 1.4);
      temperature_2m.push(29 + (istHour >= 12 && istHour <= 15 ? 3 : 0));
      wind_speed_10m.push(isEvening ? 32 : 18);
      us_aqi.push(80);
    } else if (key.includes('delhi') || key.includes('noida') || key.includes('gurgaon')) {
      precipitation.push(0);
      temperature_2m.push(istHour >= 13 && istHour <= 16 ? 41.2 : 34);
      wind_speed_10m.push(16);
      us_aqi.push(isEvening ? 245 : 190);
    } else {
      precipitation.push(isEvening ? 3.2 : 0.2);
      temperature_2m.push(istHour >= 12 && istHour <= 16 ? 35 : 27);
      wind_speed_10m.push(18);
      us_aqi.push(95);
    }
  }

  return { time, precipitation, temperature_2m, wind_speed_10m, us_aqi };
}

export async function getHourlyForecastForCity(
  city: string
): Promise<{ payload: HourlyForecastPayload; source: 'open-meteo' | 'simulated'; resolvedCity: string }> {
  const coords = await resolveCityCoordinates(city);
  const key = normalizeCityKey(coords.city);

  const cached = forecastCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { payload: cached.payload, source: cached.source, resolvedCity: coords.city };
  }

  const offline =
    process.env.LIVE_WEATHER === 'false' ||
    (process.env.NODE_ENV === 'test' && process.env.LIVE_WEATHER !== 'true');

  if (!offline) {
    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}` +
        `&hourly=precipitation,temperature_2m,wind_speed_10m&forecast_days=2&timezone=Asia%2FKolkata`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const json = (await res.json()) as { hourly?: HourlyForecastPayload };
        if (json.hourly && Array.isArray(json.hourly.time) && json.hourly.time.length > 0) {
          forecastCache.set(key, {
            payload: json.hourly,
            source: 'open-meteo',
            expiresAt: Date.now() + FORECAST_CACHE_TTL_MS,
          });
          return { payload: json.hourly, source: 'open-meteo', resolvedCity: coords.city };
        }
      }
    } catch {
      // Fall through to simulated forecast
    }
  }

  const sim = buildSimulatedHourlyForecast(coords.city);
  forecastCache.set(key, {
    payload: sim,
    source: 'simulated',
    expiresAt: Date.now() + FORECAST_CACHE_TTL_MS,
  });
  return { payload: sim, source: 'simulated', resolvedCity: coords.city };
}

export async function get24hForecastForUser(
  user: UserRecord,
  policy: PolicyRecord | null,
  triggerNotifications = true
): Promise<ForecastSummary> {
  const city = user.city || 'Mumbai';
  const [{ payload, source, resolvedCity }, ruleVersion] = await Promise.all([
    getHourlyForecastForCity(city),
    getActiveTriggerRuleVersion(),
  ]);

  const computed = computeForecastProbabilities(payload, policy, ruleVersion.rules);

  if (triggerNotifications && user.onboarded) {
    const istDate = getISTDateString();
    for (const item of computed.items) {
      if (item.probability < 60) continue;
      const alreadySent = await dataStore.hasForecastAlertToday(user.id, item.id, istDate);
      if (alreadySent) continue;

      await dataStore.createForecastAlertLog({
        id: crypto.randomUUID(),
        userId: user.id,
        triggerId: item.id,
        istDate,
        probability: item.probability,
        createdAt: new Date().toISOString(),
      });

      const title = `Forecast Alert: ${item.probability}% ${item.shortName} Risk`;
      const body = `${item.probability}% chance of a ${item.shortName} trigger ${item.windowLabel} in ${resolvedCity} (peak ${item.peakValue} ${item.unit}).`;
      await notifyUser(user.id, 'WEATHER', title, body);
      await sendPushToUser(user.id, { title, body, url: '/monitoring', tag: `forecast-${item.id}` });
    }
  }

  const hourlyPreview = (payload.time || []).slice(0, 12).map((t, idx) => ({
    time: t,
    precipitation: Number(payload.precipitation?.[idx] ?? 0),
    temperature: Number(payload.temperature_2m?.[idx] ?? 0),
    windSpeed: Number(payload.wind_speed_10m?.[idx] ?? 0),
  }));

  return {
    city: resolvedCity,
    source,
    generatedAt: new Date().toISOString(),
    items: computed.items,
    topAlert: computed.topAlert,
    headline: computed.headline,
    suggestMonsoonRider: computed.suggestMonsoonRider,
    monsoonSuggestionText: computed.monsoonSuggestionText,
    hourlyPreview,
  };
}

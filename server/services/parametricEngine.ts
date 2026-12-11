import crypto from 'crypto';
import {
  ClaimRecord,
  PolicyRecord,
  TriggerEvidence,
  TriggerFireLogRecord,
  TriggerRuleVersionRecord,
  UserRecord,
  VersionedTriggerRule,
} from '../models/schemas.js';
import {
  calculateCoverageRemaining,
  computeServerClaimAmount,
  formatINR,
  generatePayoutReference,
  maskUpiId,
} from './claimService.js';
import { dataStore } from './dataStore.js';
import { formatISTTime, getISTDateString } from './istDate.js';
import { notifyUser } from './notificationService.js';
import { isUserOnShiftAt } from './shiftService.js';
import {
  DEFAULT_VERSIONED_RULES,
  getActiveTriggerRuleVersion,
  isWithinActiveHours,
} from './triggerRulesService.js';
import { creditClaimPayoutToWallet } from './walletService.js';
import { getWeatherForCity, normalizeCityKey, WeatherSnapshot } from './weatherService.js';

export type ParametricTriggerId = 'HEAVY_RAIN' | 'STORM' | 'HEATWAVE' | 'SEVERE_AQI';

export type ParametricTriggerRule = VersionedTriggerRule;

export const PARAMETRIC_TRIGGERS: ParametricTriggerRule[] = DEFAULT_VERSIONED_RULES;

const TIER_RANK: Record<PolicyRecord['tier'], number> = {
  Essential: 1,
  'Shield Plus': 2,
  'Sanctuary Pro': 3,
};

export interface EvaluatedTriggerStatus {
  id: ParametricTriggerId;
  name: string;
  category: 'WEATHER' | 'HEALTH';
  metric: string;
  observed: number;
  threshold: number;
  unit: string;
  proximityPct: number;
  firing: boolean;
  eligible: boolean;
  ineligibleReason: string | null;
  lostHours: number;
  minimumTier: PolicyRecord['tier'];
  activeHoursStart: number;
  activeHoursEnd: number;
}

export interface SweepSummary {
  ranAt: string;
  scope: 'all' | 'city';
  targetCity?: string;
  citiesChecked: string[];
  triggersFired: number;
  claimsCreated: ClaimRecord[];
  autoPaidCount: number;
  skipped: Array<{ userId: string; triggerId: string; reason: string }>;
}

let lastSweepResult: SweepSummary | null = null;
let sweepIntervalHandle: NodeJS.Timeout | null = null;

export function getLastSweepResult(): SweepSummary | null {
  return lastSweepResult;
}

export function evaluateTriggersForUser(
  user: UserRecord,
  policy: PolicyRecord | null,
  weather: WeatherSnapshot,
  rules: VersionedTriggerRule[] = DEFAULT_VERSIONED_RULES
): EvaluatedTriggerStatus[] {
  const hasMonsoonRider = Boolean(policy?.addons?.includes('Monsoon Surge Cover'));

  return rules.map((rule) => {
    let observed = 0;
    if (rule.id === 'HEAVY_RAIN') observed = weather.precipitationMmH;
    else if (rule.id === 'STORM') observed = weather.windSpeedKmh;
    else if (rule.id === 'HEATWAVE') observed = weather.temperatureC;
    else if (rule.id === 'SEVERE_AQI') observed = weather.usAqi;

    const threshold =
      rule.id === 'HEAVY_RAIN' && hasMonsoonRider && rule.monsoonRiderThreshold !== undefined
        ? rule.monsoonRiderThreshold
        : rule.baseThreshold;

    const lostHours =
      rule.id === 'HEAVY_RAIN' && hasMonsoonRider && rule.monsoonRiderExtraHours
        ? rule.baseLostHours + rule.monsoonRiderExtraHours
        : rule.baseLostHours;

    const proximityPct = threshold > 0 ? Math.min(100, Math.round((observed / threshold) * 100)) : 0;
    const withinHours = isWithinActiveHours(rule, weather.observedAt);
    const firing = withinHours && observed >= threshold;

    let ineligibleReason: string | null = null;
    if (!user.onboarded) {
      ineligibleReason = 'Complete worker onboarding to arm parametric triggers.';
    } else if (!policy) {
      ineligibleReason = 'No active policy found.';
    } else if (policy.status !== 'ACTIVE') {
      ineligibleReason = `Policy is ${policy.status}; cover must be ACTIVE.`;
    } else if (TIER_RANK[policy.tier] < TIER_RANK[rule.minimumTier]) {
      ineligibleReason = `Requires ${rule.minimumTier} tier or higher.`;
    } else if (!user.locationPermission) {
      ineligibleReason = 'Location telemetry consent is required.';
    } else if (!withinHours) {
      ineligibleReason = `Trigger active only between ${rule.activeHoursStart}:00–${rule.activeHoursEnd}:00 IST.`;
    }

    return {
      id: rule.id,
      name: rule.name,
      category: rule.category,
      metric: rule.metric,
      observed: Number(observed.toFixed(1)),
      threshold,
      unit: rule.unit,
      proximityPct,
      firing,
      eligible: ineligibleReason === null,
      ineligibleReason,
      lostHours,
      minimumTier: rule.minimumTier,
      activeHoursStart: rule.activeHoursStart ?? 0,
      activeHoursEnd: rule.activeHoursEnd ?? 23,
    };
  });
}

async function processUserParametricTriggers(
  user: UserRecord,
  policy: PolicyRecord | null,
  weather: WeatherSnapshot,
  ruleVersion: TriggerRuleVersionRecord,
  summary: SweepSummary,
  firedStatsByTrigger: Map<string, { item: EvaluatedTriggerStatus; workersPaid: number }>
): Promise<ClaimRecord[]> {
  const evaluated = evaluateTriggersForUser(user, policy, weather, ruleVersion.rules);
  const createdForUser: ClaimRecord[] = [];
  const istDate = getISTDateString();
  const cityKey = normalizeCityKey(weather.city);
  const onShift = await isUserOnShiftAt(user.id, weather.observedAt);

  for (const item of evaluated) {
    if (!item.firing) continue;
    summary.triggersFired += 1;

    if (!firedStatsByTrigger.has(item.id)) {
      firedStatsByTrigger.set(item.id, { item, workersPaid: 0 });
    }

    if (!onShift) {
      summary.skipped.push({
        userId: user.id,
        triggerId: item.id,
        reason: 'Worker is not on an active shift window',
      });
      continue;
    }

    if (!item.eligible || !policy) {
      summary.skipped.push({
        userId: user.id,
        triggerId: item.id,
        reason: item.ineligibleReason || 'Ineligible',
      });
      continue;
    }

    const triggerKey = `${item.id}:${cityKey}:${istDate}`;
    const existingClaim = await dataStore.findClaimByTriggerKey(user.id, triggerKey);
    if (existingClaim) {
      summary.skipped.push({
        userId: user.id,
        triggerId: item.id,
        reason: `Already triggered today (${triggerKey})`,
      });
      continue;
    }

    const userClaims = await dataStore.getClaimsByUserId(user.id);
    const remaining = calculateCoverageRemaining(userClaims, policy.coverageLimit);
    if (remaining <= 0) {
      summary.skipped.push({
        userId: user.id,
        triggerId: item.id,
        reason: 'Coverage limit exhausted',
      });
      continue;
    }

    const { effectiveHours, computedAmount } = computeServerClaimAmount(user, policy, item.lostHours);
    const amountValue = Math.min(computedAmount, remaining);

    const rule = ruleVersion.rules.find((r) => r.id === item.id)!;
    const now = new Date().toISOString();
    const observedTime = formatISTTime(weather.observedAt);
    const evidence: TriggerEvidence = {
      trigger: item.id,
      metric: item.metric,
      observedValue: item.observed,
      threshold: item.threshold,
      unit: item.unit,
      city: weather.city,
      source: weather.source === 'open-meteo' ? 'Open-Meteo' : 'InsparX Telemetry',
      observedAt: weather.observedAt,
    };

    const isInstantProPayout =
      policy.tier === 'Sanctuary Pro' && Boolean(user.upiId) && !user.payoutsFrozen;
    const payoutRef = isInstantProPayout ? generatePayoutReference('UPI-ZTOUCH') : undefined;
    const maskedUpi = maskUpiId(user.upiId);
    const payoutMethod = isInstantProPayout
      ? `Sanctuary Pro Auto-UPI (${maskedUpi})`
      : undefined;

    const claim: ClaimRecord = {
      id: crypto.randomUUID(),
      userId: user.id,
      claimNumber: `CLM-${crypto.randomInt(100000, 1000000)}`,
      icon: rule.icon,
      title: `${item.name} · ${weather.city}`,
      category: item.category,
      triggerSource: 'ZERO_TOUCH',
      status: isInstantProPayout ? 'PAID' : 'APPROVED',
      detail: isInstantProPayout
        ? `Zero-touch ${item.name} auto-paid via ${payoutMethod} (${payoutRef}) · ${observedTime} IST`
        : user.payoutsFrozen
        ? `Zero-touch ${item.name} verified (payouts currently frozen for review)`
        : `Zero-touch ${item.name} verified (${item.observed} ${item.unit} ≥ ${item.threshold} ${item.unit}) — ready for payout`,
      amountValue,
      amount: formatINR(amountValue),
      disruptionHours: effectiveHours,
      telemetryConfidence: 98.5,
      reviewRequired: Boolean(user.payoutsFrozen),
      triggerKey,
      triggerEvidence: evidence,
      ruleVersionId: ruleVersion.id,
      ruleSnapshot: {
        version: ruleVersion.version,
        threshold: item.threshold,
        lostHours: item.lostHours,
      },
      color: 'green',
      payoutReference: payoutRef,
      payoutMethod,
      createdAt: now,
      updatedAt: now,
      paidAt: isInstantProPayout ? now : undefined,
    };

    const saved = await dataStore.createClaim(claim);
    createdForUser.push(saved);
    summary.claimsCreated.push(saved);

    const stat = firedStatsByTrigger.get(item.id);
    if (stat) stat.workersPaid += 1;

    if (isInstantProPayout) {
      summary.autoPaidCount += 1;
      await creditClaimPayoutToWallet(user, policy, saved);
    }

    await notifyUser(
      user.id,
      isInstantProPayout ? 'PAYOUT' : 'WEATHER',
      isInstantProPayout
        ? `Instant Zero-Touch Payout ${saved.amount}`
        : `Zero-Touch Claim Approved (${saved.amount})`,
      isInstantProPayout
        ? `${item.name} in ${weather.city} (${item.observed} ${item.unit}) triggered & auto-settled to ${maskedUpi}.`
        : `${item.name} in ${weather.city} (${item.observed} ${item.unit} ≥ ${item.threshold} ${item.unit}) auto-approved.`
    );
  }

  return createdForUser;
}

async function persistFireLogsForCity(
  weather: WeatherSnapshot,
  ruleVersion: TriggerRuleVersionRecord,
  firedStatsByTrigger: Map<string, { item: EvaluatedTriggerStatus; workersPaid: number }>
) {
  for (const [, { item, workersPaid }] of firedStatsByTrigger.entries()) {
    const log: TriggerFireLogRecord = {
      id: crypto.randomUUID(),
      triggerId: item.id,
      triggerName: item.name,
      city: weather.city,
      metric: item.metric,
      observedValue: item.observed,
      threshold: item.threshold,
      unit: item.unit,
      dataSource: weather.source === 'open-meteo' ? 'Open-Meteo' : 'InsparX Telemetry',
      firedAt: weather.observedAt || new Date().toISOString(),
      workersPaid,
      ruleVersion: ruleVersion.version,
    };
    await dataStore.createTriggerFireLog(log);
  }
}

export async function runAutoCheckForUser(userId: string) {
  const user = await dataStore.findUserById(userId);
  if (!user) {
    throw new Error('User not found');
  }
  const [policy, ruleVersion] = await Promise.all([
    dataStore.getPolicyByUserId(userId),
    getActiveTriggerRuleVersion(),
  ]);
  const city = user.city || 'Mumbai';
  const weather = await getWeatherForCity(city);
  const evaluated = evaluateTriggersForUser(user, policy, weather, ruleVersion.rules);

  const summary: SweepSummary = {
    ranAt: new Date().toISOString(),
    scope: 'city',
    targetCity: city,
    citiesChecked: [weather.city],
    triggersFired: 0,
    claimsCreated: [],
    autoPaidCount: 0,
    skipped: [],
  };

  const firedStatsByTrigger = new Map<string, { item: EvaluatedTriggerStatus; workersPaid: number }>();
  const createdClaims = await processUserParametricTriggers(
    user,
    policy,
    weather,
    ruleVersion,
    summary,
    firedStatsByTrigger
  );
  if (createdClaims.length > 0) {
    await persistFireLogsForCity(weather, ruleVersion, firedStatsByTrigger);
  }

  return {
    weather,
    triggers: evaluated,
    createdClaims,
    skipped: summary.skipped,
    ruleVersion: ruleVersion.version,
  };
}

export async function sweepCity(city: string): Promise<SweepSummary> {
  const [users, policies, ruleVersion] = await Promise.all([
    dataStore.getAllUsers(),
    dataStore.getAllPolicies(),
    getActiveTriggerRuleVersion(),
  ]);
  const policyByUser = new Map(policies.map((p) => [p.userId, p]));
  const targetKey = normalizeCityKey(city);

  const weather = await getWeatherForCity(city);
  const summary: SweepSummary = {
    ranAt: new Date().toISOString(),
    scope: 'city',
    targetCity: weather.city,
    citiesChecked: [weather.city],
    triggersFired: 0,
    claimsCreated: [],
    autoPaidCount: 0,
    skipped: [],
  };

  const firedStatsByTrigger = new Map<string, { item: EvaluatedTriggerStatus; workersPaid: number }>();
  for (const user of users) {
    if (normalizeCityKey(user.city || 'Mumbai') !== targetKey) continue;
    await processUserParametricTriggers(
      user,
      policyByUser.get(user.id) || null,
      weather,
      ruleVersion,
      summary,
      firedStatsByTrigger
    );
  }

  if (firedStatsByTrigger.size > 0) {
    await persistFireLogsForCity(weather, ruleVersion, firedStatsByTrigger);
  }

  lastSweepResult = summary;
  return summary;
}

export async function sweepAllCities(): Promise<SweepSummary> {
  const [users, policies, ruleVersion] = await Promise.all([
    dataStore.getAllUsers(),
    dataStore.getAllPolicies(),
    getActiveTriggerRuleVersion(),
  ]);
  const policyByUser = new Map(policies.map((p) => [p.userId, p]));

  const usersByCity = new Map<string, UserRecord[]>();
  for (const user of users) {
    const cityKey = normalizeCityKey(user.city || 'Mumbai');
    const bucket = usersByCity.get(cityKey) || [];
    bucket.push(user);
    usersByCity.set(cityKey, bucket);
  }

  const summary: SweepSummary = {
    ranAt: new Date().toISOString(),
    scope: 'all',
    citiesChecked: [],
    triggersFired: 0,
    claimsCreated: [],
    autoPaidCount: 0,
    skipped: [],
  };

  for (const [, cityUsers] of usersByCity.entries()) {
    const cityName = cityUsers[0]?.city || 'Mumbai';
    const weather = await getWeatherForCity(cityName);
    summary.citiesChecked.push(weather.city);

    const firedStatsByTrigger = new Map<string, { item: EvaluatedTriggerStatus; workersPaid: number }>();
    for (const user of cityUsers) {
      await processUserParametricTriggers(
        user,
        policyByUser.get(user.id) || null,
        weather,
        ruleVersion,
        summary,
        firedStatsByTrigger
      );
    }
    if (firedStatsByTrigger.size > 0) {
      await persistFireLogsForCity(weather, ruleVersion, firedStatsByTrigger);
    }
  }

  lastSweepResult = summary;
  return summary;
}

export async function dryRunTriggerRules(candidateRules: VersionedTriggerRule[]) {
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const [users, policies, fireLogs, shifts] = await Promise.all([
    dataStore.getAllUsers(),
    dataStore.getAllPolicies(),
    dataStore.getTriggerFireLogs(200),
    dataStore.getAllShifts(),
  ]);

  const recentLogs = fireLogs.filter((l) => new Date(l.firedAt).getTime() >= sevenDaysAgoMs);
  const policyByUser = new Map(policies.map((p) => [p.userId, p]));

  // If no historical fire logs exist yet, evaluate against current live snapshots of active cities
  const citySnapshots: WeatherSnapshot[] = [];
  if (recentLogs.length === 0) {
    const cities = Array.from(new Set(users.map((u) => u.city || 'Mumbai')));
    for (const c of cities.slice(0, 10)) {
      citySnapshots.push(await getWeatherForCity(c));
    }
  }

  let simulatedWorkersPaid = 0;
  let simulatedPayoutTotal = 0;
  const breakdownByTrigger: Record<string, { triggerId: string; workersPaid: number; payoutTotal: number }> = {};
  for (const r of candidateRules) {
    breakdownByTrigger[r.id] = { triggerId: r.id, workersPaid: 0, payoutTotal: 0 };
  }

  const seenKey = new Set<string>();

  const evaluateAgainstSnapshot = (weather: WeatherSnapshot, dayKey: string) => {
    const targetCityKey = normalizeCityKey(weather.city);
    for (const user of users) {
      if (normalizeCityKey(user.city || 'Mumbai') !== targetCityKey) continue;
      const policy = policyByUser.get(user.id) || null;
      if (!policy || policy.status !== 'ACTIVE' || !user.onboarded || !user.locationPermission) continue;

      const userHasShift = shifts.some((s) => {
        if (s.userId !== user.id) return false;
        const startMs = new Date(s.startTime).getTime();
        const obsMs = new Date(weather.observedAt).getTime();
        const endMs = s.endTime ? new Date(s.endTime).getTime() : Date.now();
        return obsMs >= startMs && obsMs <= endMs;
      });
      if (!userHasShift) continue;

      const evals = evaluateTriggersForUser(user, policy, weather, candidateRules);
      for (const item of evals) {
        if (!item.firing || !item.eligible) continue;
        const key = `${user.id}:${item.id}:${dayKey}`;
        if (seenKey.has(key)) continue;
        seenKey.add(key);

        const { computedAmount } = computeServerClaimAmount(user, policy, item.lostHours);
        simulatedWorkersPaid += 1;
        simulatedPayoutTotal += computedAmount;
        if (breakdownByTrigger[item.id]) {
          breakdownByTrigger[item.id].workersPaid += 1;
          breakdownByTrigger[item.id].payoutTotal += computedAmount;
        }
      }
    }
  };

  for (const log of recentLogs) {
    const snap: WeatherSnapshot = {
      city: log.city,
      zoneLabel: log.city,
      lat: 19.076,
      lon: 72.8777,
      temperatureC: log.triggerId === 'HEATWAVE' ? log.observedValue : 30,
      apparentTemperatureC: 31,
      precipitationMmH: log.triggerId === 'HEAVY_RAIN' ? log.observedValue : 0,
      weatherCode: log.triggerId === 'HEAVY_RAIN' ? 65 : 2,
      condition: log.triggerName,
      windSpeedKmh: log.triggerId === 'STORM' ? log.observedValue : 15,
      humidityPct: 70,
      visibilityKm: 6,
      usAqi: log.triggerId === 'SEVERE_AQI' ? log.observedValue : 80,
      pm25: 25,
      isDay: true,
      source: 'simulated',
      observedAt: log.firedAt,
    };
    evaluateAgainstSnapshot(snap, getISTDateString(log.firedAt));
  }

  for (const snap of citySnapshots) {
    evaluateAgainstSnapshot(snap, getISTDateString(snap.observedAt));
  }

  return {
    windowDays: 7,
    logsEvaluated: recentLogs.length,
    simulatedWorkersPaid,
    simulatedPayoutTotal,
    breakdownByTrigger: Object.values(breakdownByTrigger),
  };
}

export function startParametricSweepScheduler(): void {
  if (process.env.NODE_ENV === 'test') return;
  const rawMinutes = process.env.PARAMETRIC_SWEEP_MINUTES;
  const minutes = rawMinutes !== undefined ? Number(rawMinutes) : 15;
  if (!Number.isFinite(minutes) || minutes <= 0) return;

  if (sweepIntervalHandle) clearInterval(sweepIntervalHandle);
  sweepIntervalHandle = setInterval(() => {
    sweepAllCities().catch((err) => {
      console.warn('[ParametricSweep] Scheduled sweep error:', (err as Error).message);
    });
  }, minutes * 60 * 1000);
  if (typeof sweepIntervalHandle.unref === 'function') {
    sweepIntervalHandle.unref();
  }
}

export function stopParametricSweepScheduler(): void {
  if (sweepIntervalHandle) {
    clearInterval(sweepIntervalHandle);
    sweepIntervalHandle = null;
  }
}

import crypto from 'crypto';
import { TriggerRuleVersionRecord, VersionedTriggerRule } from '../models/schemas.js';
import { dataStore } from './dataStore.js';
import { toISTDate } from './istDate.js';

export const DEFAULT_VERSIONED_RULES: VersionedTriggerRule[] = [
  {
    id: 'HEAVY_RAIN',
    name: 'Heavy Rainfall',
    category: 'WEATHER',
    metric: 'Rainfall intensity',
    baseThreshold: 7.5,
    monsoonRiderThreshold: 5.0,
    unit: 'mm/h',
    baseLostHours: 3,
    monsoonRiderExtraHours: 1,
    minimumTier: 'Essential',
    activeHoursStart: 0,
    activeHoursEnd: 23,
    icon: 'CloudRain',
  },
  {
    id: 'STORM',
    name: 'Severe Wind / Storm',
    category: 'WEATHER',
    metric: 'Wind speed',
    baseThreshold: 50,
    unit: 'km/h',
    baseLostHours: 3,
    minimumTier: 'Essential',
    activeHoursStart: 0,
    activeHoursEnd: 23,
    icon: 'Zap',
  },
  {
    id: 'HEATWAVE',
    name: 'Extreme Heatwave',
    category: 'HEALTH',
    metric: 'Ambient temperature',
    baseThreshold: 40,
    unit: '°C',
    baseLostHours: 2,
    minimumTier: 'Shield Plus',
    activeHoursStart: 0,
    activeHoursEnd: 23,
    icon: 'AlertTriangle',
  },
  {
    id: 'SEVERE_AQI',
    name: 'Severe Air Pollution',
    category: 'HEALTH',
    metric: 'US AQI',
    baseThreshold: 300,
    unit: 'AQI',
    baseLostHours: 2,
    minimumTier: 'Shield Plus',
    activeHoursStart: 0,
    activeHoursEnd: 23,
    icon: 'AlertTriangle',
  },
];

export async function getActiveTriggerRuleVersion(): Promise<TriggerRuleVersionRecord> {
  const versions = await dataStore.getTriggerRuleVersions();
  if (versions.length > 0) {
    return versions[0];
  }

  const now = new Date().toISOString();
  const initial: TriggerRuleVersionRecord = {
    id: crypto.randomUUID(),
    version: 1,
    rules: DEFAULT_VERSIONED_RULES.map((r) => ({ ...r })),
    activeFrom: now,
    createdBy: 'system',
    createdByEmail: 'system@insparx.in',
    reason: 'Initial default parametric trigger rules',
    createdAt: now,
  };
  return dataStore.createTriggerRuleVersion(initial);
}

export async function publishTriggerRuleVersion(
  rules: VersionedTriggerRule[],
  actorUserId: string,
  actorEmail: string | undefined,
  reason: string
): Promise<TriggerRuleVersionRecord> {
  const current = await getActiveTriggerRuleVersion();
  const now = new Date().toISOString();
  const next: TriggerRuleVersionRecord = {
    id: crypto.randomUUID(),
    version: current.version + 1,
    rules: rules.map((r) => ({ ...r })),
    activeFrom: now,
    createdBy: actorUserId,
    createdByEmail: actorEmail,
    reason: reason.trim() || 'Rule update by admin',
    createdAt: now,
  };
  return dataStore.createTriggerRuleVersion(next);
}

export function isWithinActiveHours(rule: VersionedTriggerRule, date: Date | string = new Date()): boolean {
  const ist = toISTDate(date);
  const hour = ist.getUTCHours();
  const start = rule.activeHoursStart ?? 0;
  const end = rule.activeHoursEnd ?? 23;
  if (start <= end) {
    return hour >= start && hour <= end;
  }
  // Overnight wrap (e.g. 20 to 6)
  return hour >= start || hour <= end;
}

import crypto from 'crypto';
import { PolicyRecord, ShiftSessionRecord } from '../models/schemas.js';
import { dataStore } from './dataStore.js';
import { notifyUser } from './notificationService.js';
import { getISTMondayWeekKey, recordWalletEntry, roundMoney } from './walletService.js';

export const MAX_SHIFT_HOURS = 14;
export const MAX_SHIFT_MS = MAX_SHIFT_HOURS * 60 * 60 * 1000;

export const HOURLY_TIER_RATES: Record<PolicyRecord['tier'], number> = {
  Essential: 1.2,
  'Shield Plus': 1.6,
  'Sanctuary Pro': 2.4,
};

export function getHourlyRateForTier(tier: PolicyRecord['tier']): number {
  return HOURLY_TIER_RATES[tier] ?? 1.6;
}

async function finalizeShiftSession(
  shift: ShiftSessionRecord,
  endMs: number,
  status: 'ENDED' | 'AUTO_ENDED'
): Promise<ShiftSessionRecord> {
  const startMs = new Date(shift.startTime).getTime();
  const clampedEndMs = Math.min(endMs, startMs + MAX_SHIFT_MS);
  const minutes = Math.max(1, Math.min(MAX_SHIFT_HOURS * 60, Math.round((clampedEndMs - startMs) / 60000)));
  const endTime = new Date(clampedEndMs).toISOString();

  const policy = await dataStore.getPolicyByUserId(shift.userId);
  let billedAmount: number | undefined;
  if (policy && policy.billingMode === 'hourly') {
    const rate = getHourlyRateForTier(policy.tier);
    billedAmount = roundMoney((minutes / 60) * rate);
    if (billedAmount > 0) {
      await recordWalletEntry(
        shift.userId,
        'PREMIUM_DEBIT',
        billedAmount,
        `Active shift cover (${minutes} min @ ₹${rate}/hr, ${shift.city})`,
        shift.id
      );
    }
  }

  const updated = await dataStore.updateShift(shift.id, {
    endTime,
    status,
    minutes,
    billedAmount,
  });

  if (status === 'AUTO_ENDED') {
    await notifyUser(
      shift.userId,
      'POLICY',
      'Shift Auto-Ended at 14h Limit',
      `Your ${shift.city} shift reached the 14-hour safety cap and was automatically ended (${minutes} min covered).`
    );
  }

  return updated || { ...shift, endTime, status, minutes, billedAmount };
}

export async function autoEndExpiredShifts(userId?: string, nowMs = Date.now()): Promise<number> {
  const shifts = userId ? await dataStore.getShiftsByUserId(userId) : await dataStore.getAllShifts();
  let endedCount = 0;

  for (const s of shifts) {
    if (s.status !== 'ACTIVE') continue;
    const startMs = new Date(s.startTime).getTime();
    if (!Number.isFinite(startMs)) continue;
    if (nowMs - startMs >= MAX_SHIFT_MS) {
      await finalizeShiftSession(s, startMs + MAX_SHIFT_MS, 'AUTO_ENDED');
      endedCount += 1;
    }
  }

  return endedCount;
}

export async function startShift(userId: string, city?: string): Promise<ShiftSessionRecord> {
  await autoEndExpiredShifts(userId);
  const shifts = await dataStore.getShiftsByUserId(userId);
  const existingActive = shifts.find((s) => s.status === 'ACTIVE');
  if (existingActive) {
    return existingActive;
  }

  const user = await dataStore.findUserById(userId);
  const resolvedCity = (city || user?.city || 'Mumbai').trim() || 'Mumbai';
  const now = new Date().toISOString();

  const session: ShiftSessionRecord = {
    id: crypto.randomUUID(),
    userId,
    city: resolvedCity,
    startTime: now,
    status: 'ACTIVE',
    minutes: 0,
    createdAt: now,
    updatedAt: now,
  };

  return dataStore.createShift(session);
}

export async function endShift(userId: string, nowMs = Date.now()): Promise<ShiftSessionRecord | null> {
  await autoEndExpiredShifts(userId, nowMs);
  const shifts = await dataStore.getShiftsByUserId(userId);
  const active = shifts.find((s) => s.status === 'ACTIVE');
  if (!active) return null;
  return finalizeShiftSession(active, nowMs, 'ENDED');
}

export async function isUserOnShiftAt(userId: string, timestampIso: string): Promise<boolean> {
  const targetMs = new Date(timestampIso).getTime();
  const checkMs = Number.isFinite(targetMs) ? targetMs : Date.now();
  await autoEndExpiredShifts(userId, Date.now());
  const shifts = await dataStore.getShiftsByUserId(userId);

  return shifts.some((s) => {
    const startMs = new Date(s.startTime).getTime();
    if (!Number.isFinite(startMs) || checkMs < startMs) return false;
    if (s.status === 'ACTIVE') {
      return checkMs - startMs <= MAX_SHIFT_MS;
    }
    if (!s.endTime) return false;
    const endMs = new Date(s.endTime).getTime();
    return Number.isFinite(endMs) && checkMs <= endMs;
  });
}

export async function getShiftSummary(userId: string, nowMs = Date.now()) {
  await autoEndExpiredShifts(userId, nowMs);
  const shifts = await dataStore.getShiftsByUserId(userId);
  const activeShift = shifts.find((s) => s.status === 'ACTIVE') || null;
  const weekMondayKey = getISTMondayWeekKey(new Date(nowMs));

  let coveredMinutesThisWeek = 0;
  for (const s of shifts) {
    const sWeekKey = getISTMondayWeekKey(s.startTime);
    if (sWeekKey !== weekMondayKey) continue;
    if (s.status === 'ACTIVE') {
      const startMs = new Date(s.startTime).getTime();
      const liveMinutes = Math.max(0, Math.min(MAX_SHIFT_HOURS * 60, Math.round((nowMs - startMs) / 60000)));
      coveredMinutesThisWeek += liveMinutes;
    } else {
      coveredMinutesThisWeek += s.minutes || 0;
    }
  }

  return {
    activeShift,
    coveredMinutesThisWeek,
    coveredHoursThisWeek: Number((coveredMinutesThisWeek / 60).toFixed(1)),
    maxShiftHours: MAX_SHIFT_HOURS,
    hourlyRates: HOURLY_TIER_RATES,
    recentShifts: shifts.slice(0, 15),
  };
}

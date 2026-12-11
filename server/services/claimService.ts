import crypto from 'crypto';
import { ClaimRecord, ClaimStatus, PolicyRecord, UserRecord } from '../models/schemas.js';
import { isSameISTMonth } from './istDate.js';
import { WeatherSnapshot } from './weatherService.js';

export class ClaimError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function maskUpiId(upiId?: string): string | undefined {
  if (!upiId) return undefined;
  const atIndex = upiId.indexOf('@');
  if (atIndex <= 0) return undefined;
  const handle = upiId.slice(0, atIndex);
  const provider = upiId.slice(atIndex);
  const visible = handle.slice(0, Math.min(2, handle.length));
  return `${visible}•••${provider}`;
}

export function calculateCoverageRemaining(claims: ClaimRecord[], coverageLimit: number): number {
  const used = claims
    .filter((c) => c.status === 'APPROVED' || c.status === 'PAID')
    .reduce((sum, c) => sum + c.amountValue, 0);
  return Math.max(0, Math.round(coverageLimit - used));
}

export function computeServerClaimAmount(
  user: UserRecord,
  policy: PolicyRecord,
  requestedHours: number
): { effectiveHours: number; computedAmount: number } {
  const workingHours = Math.max(1, Number(user.workingHours) || 8);
  const dailyEarnings = Math.max(100, Number(user.dailyEarnings) || 800);
  const effectiveHours = Math.min(Math.max(0.5, requestedHours), workingHours);
  const ratio = policy.addons.includes('Zero-Deductible Express') ? 1.0 : 0.85;
  const hourlyRate = dailyEarnings / workingHours;
  const computedAmount = Math.max(80, Math.round(hourlyRate * effectiveHours * ratio));
  return { effectiveHours, computedAmount };
}

export function countRecentManualClaims(claims: ClaimRecord[], referenceMs = Date.now()): number {
  const sevenDaysAgo = referenceMs - 7 * 24 * 60 * 60 * 1000;
  return claims.filter((c) => {
    if (c.triggerSource !== 'MANUAL') return false;
    const createdMs = new Date(c.createdAt).getTime();
    return Number.isFinite(createdMs) && createdMs >= sevenDaysAgo;
  }).length;
}

export function computeManualTelemetryConfidence(
  category: ClaimRecord['category'],
  user: UserRecord,
  weather: WeatherSnapshot
): { confidence: number; reason: string } {
  const locationBonus = user.locationPermission ? 8 : 0;
  const safetyBonus = user.behavioral.safetyDrivingScore >= 80 ? 6 : 2;

  if (category === 'ACCIDENT') {
    const base = 60 + locationBonus + safetyBonus;
    return {
      confidence: Math.min(78, base),
      reason: 'Accident claims always require human telemetry and document review.',
    };
  }

  if (category === 'WEATHER') {
    if (weather.precipitationMmH >= 7.5 || weather.windSpeedKmh >= 50 || weather.weatherCode >= 95) {
      const score = Math.min(97, 80 + locationBonus + safetyBonus);
      return {
        confidence: score,
        reason: `Strong weather corroboration (${weather.condition}, ${weather.precipitationMmH} mm/h, wind ${weather.windSpeedKmh} km/h).`,
      };
    }
    if (weather.precipitationMmH >= 2.0 || weather.windSpeedKmh >= 30 || weather.weatherCode >= 61) {
      const score = Math.min(91, 70 + locationBonus + safetyBonus);
      return {
        confidence: score,
        reason: `Active rain/wind telemetry in ${weather.city} (${weather.condition}, ${weather.precipitationMmH} mm/h).`,
      };
    }
    if (weather.precipitationMmH >= 0.5 || weather.windSpeedKmh >= 20 || weather.weatherCode >= 51) {
      const score = Math.min(76, 52 + locationBonus + safetyBonus);
      return {
        confidence: score,
        reason: `Mild weather signal in ${weather.city}; flagged for manual review.`,
      };
    }
    const score = Math.min(46, 26 + locationBonus + safetyBonus);
    return {
      confidence: score,
      reason: `No adverse weather observed in ${weather.city} (${weather.condition}, ${weather.precipitationMmH} mm/h).`,
    };
  }

  if (category === 'HEALTH') {
    if (weather.temperatureC >= 40 || weather.usAqi >= 300) {
      const score = Math.min(96, 78 + locationBonus + safetyBonus);
      return {
        confidence: score,
        reason: `Severe heat/AQI corroborated (${weather.temperatureC}°C, US AQI ${weather.usAqi}).`,
      };
    }
    if (weather.temperatureC >= 38 || weather.usAqi >= 200) {
      const score = Math.min(90, 72 + locationBonus + safetyBonus);
      return {
        confidence: score,
        reason: `Elevated heat/AQI threshold met (${weather.temperatureC}°C, US AQI ${weather.usAqi}).`,
      };
    }
    if (weather.temperatureC >= 35 || weather.usAqi >= 150) {
      const score = Math.min(74, 52 + locationBonus + safetyBonus);
      return {
        confidence: score,
        reason: `Moderate heat/AQI (${weather.temperatureC}°C, US AQI ${weather.usAqi}); requires review.`,
      };
    }
    const score = Math.min(45, 25 + locationBonus + safetyBonus);
    return {
      confidence: score,
      reason: `Ambient conditions below heat/AQI risk thresholds (${weather.temperatureC}°C, US AQI ${weather.usAqi}).`,
    };
  }

  // TRAFFIC
  const zoneScore =
    user.behavioral.zoneRiskLevel === 'High'
      ? 68
      : user.behavioral.zoneRiskLevel === 'Moderate'
      ? 52
      : 32;
  const visibilityBonus = weather.visibilityKm <= 3 ? 20 : weather.visibilityKm <= 6 ? 12 : 4;
  const total = Math.min(94, zoneScore + visibilityBonus + Math.round(locationBonus / 2));
  return {
    confidence: total,
    reason: `${user.behavioral.zoneRiskLevel} zone risk with ${weather.visibilityKm} km visibility in ${weather.city}.`,
  };
}

export function requiresHumanReview(
  category: ClaimRecord['category'],
  confidence: number,
  amountValue: number,
  fraudScore = 0
): boolean {
  if (fraudScore >= 70) return true;
  if (category === 'ACCIDENT') return true;
  if (confidence < 50) return false; // Auto-reject path
  if (confidence >= 80 && amountValue <= 1500) return false; // Auto-approve path
  return true;
}

export function assertValidTransition(
  currentStatus: ClaimStatus,
  targetStatus: ClaimStatus,
  actor: 'worker' | 'admin'
): void {
  if (currentStatus === targetStatus) {
    throw new ClaimError(409, `Claim is already in ${currentStatus} status.`);
  }

  const allowedWorker: Record<ClaimStatus, ClaimStatus[]> = {
    PENDING: ['PROCESSING'],
    PROCESSING: ['APPROVED', 'REJECTED'],
    APPROVED: ['PAID'],
    PAID: [],
    REJECTED: [],
  };

  const allowedAdmin: Record<ClaimStatus, ClaimStatus[]> = {
    PENDING: ['PROCESSING', 'APPROVED', 'REJECTED'],
    PROCESSING: ['APPROVED', 'REJECTED'],
    APPROVED: ['PAID', 'REJECTED'],
    PAID: [],
    REJECTED: [],
  };

  const table = actor === 'admin' ? allowedAdmin : allowedWorker;
  if (!table[currentStatus].includes(targetStatus)) {
    throw new ClaimError(
      409,
      `Invalid claim transition from ${currentStatus} to ${targetStatus} for ${actor}.`
    );
  }
}

export function generatePayoutReference(prefix = 'UPI-INSPX'): string {
  return `${prefix}-${crypto.randomInt(100000, 1000000)}`;
}

export function buildClaimMetrics(claims: ClaimRecord[], coverageLimit = 35000) {
  const totalCount = claims.length;
  const zeroTouchCount = claims.filter((c) => c.triggerSource === 'ZERO_TOUCH').length;
  const autoProcessedRate = totalCount > 0 ? `${Math.round((zeroTouchCount / totalCount) * 100)}%` : '0%';

  const paidThisMonthValue = claims
    .filter((c) => c.status === 'PAID' && isSameISTMonth(c.paidAt || c.updatedAt))
    .reduce((sum, c) => sum + c.amountValue, 0);

  const paidTotalValue = claims
    .filter((c) => c.status === 'PAID')
    .reduce((sum, c) => sum + c.amountValue, 0);

  const coverageRemaining = calculateCoverageRemaining(claims, coverageLimit);

  return {
    autoProcessedRate,
    paidThisMonth: formatINR(paidThisMonthValue),
    paidThisMonthValue,
    paidTotal: formatINR(paidTotalValue),
    paidTotalValue,
    coverageLimit,
    coverageRemaining,
    pendingCount: claims.filter((c) => c.status === 'PENDING' || c.status === 'PROCESSING').length,
    approvedReadyCount: claims.filter((c) => c.status === 'APPROVED').length,
  };
}

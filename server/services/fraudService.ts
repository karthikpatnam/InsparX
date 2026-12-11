import { ClaimRecord, FraudSignal, UserRecord } from '../models/schemas.js';
import { hammingDistanceHex } from './evidenceService.js';
import { WeatherSnapshot } from './weatherService.js';

export interface FraudEvaluationResult {
  score: number;
  signals: FraudSignal[];
  forceHumanReview: boolean;
}

export function isWeatherClearForClaimCategory(
  category: ClaimRecord['category'],
  weather: WeatherSnapshot
): boolean {
  if (category === 'WEATHER') {
    return weather.precipitationMmH < 0.5 && weather.windSpeedKmh < 20 && weather.weatherCode < 51;
  }
  if (category === 'HEALTH') {
    return weather.temperatureC < 35 && weather.usAqi < 150;
  }
  return false;
}

export function computeFraudScoreForClaim(params: {
  user: UserRecord;
  claimCategory: ClaimRecord['category'];
  evidencePhashes?: string[];
  allUserClaims: ClaimRecord[];
  allClaims: ClaimRecord[];
  allUsers: UserRecord[];
  weather?: WeatherSnapshot;
  nowMs?: number;
}): FraudEvaluationResult {
  const {
    user,
    claimCategory,
    evidencePhashes = [],
    allUserClaims,
    allClaims,
    allUsers,
    weather,
    nowMs = Date.now(),
  } = params;

  const signals: FraudSignal[] = [];

  // 1. Claim velocity (2 days / 48h window including the candidate claim)
  const twoDaysAgoMs = nowMs - 2 * 24 * 60 * 60 * 1000;
  const recent48hCount =
    allUserClaims.filter((c) => {
      const ts = new Date(c.createdAt).getTime();
      return Number.isFinite(ts) && ts >= twoDaysAgoMs;
    }).length + 1;

  if (recent48hCount >= 4) {
    signals.push({
      code: 'HIGH_CLAIM_VELOCITY_48H',
      label: 'High claim velocity',
      weight: 45,
      detail: `${recent48hCount} claims submitted within 48 hours.`,
    });
  } else if (recent48hCount === 3) {
    signals.push({
      code: 'ELEVATED_CLAIM_VELOCITY_48H',
      label: 'Elevated claim velocity',
      weight: 28,
      detail: `${recent48hCount} claims submitted within 48 hours.`,
    });
  }

  // 2. Manual claim on a day with no matching weather
  if (weather && isWeatherClearForClaimCategory(claimCategory, weather)) {
    signals.push({
      code: 'DRY_DAY_MISMATCH',
      label: 'No matching weather on claim day',
      weight: 30,
      detail: `${claimCategory} claim filed during clear conditions (${weather.condition}, ${weather.precipitationMmH} mm/h, ${weather.temperatureC}°C).`,
    });
  }

  // 3. Duplicate photos via perceptual hash (dHash Hamming distance <= 4)
  if (evidencePhashes.length > 0) {
    let duplicateMatch = false;
    for (const existing of allClaims) {
      if (!existing.evidencePhotos || existing.evidencePhotos.length === 0) continue;
      for (const oldPhoto of existing.evidencePhotos) {
        for (const newHash of evidencePhashes) {
          if (hammingDistanceHex(newHash, oldPhoto.phash) <= 4) {
            duplicateMatch = true;
            break;
          }
        }
        if (duplicateMatch) break;
      }
      if (duplicateMatch) break;
    }

    if (duplicateMatch) {
      signals.push({
        code: 'DUPLICATE_PHOTO_PHASH',
        label: 'Duplicate evidence photo',
        weight: 35,
        detail: 'Photo perceptual hash matches an earlier submitted claim.',
      });
    }
  }

  // 4. Many accounts sharing a device fingerprint or IP
  const sharedDeviceCount = user.deviceFingerprint
    ? allUsers.filter((u) => u.deviceFingerprint === user.deviceFingerprint).length
    : 0;
  const sharedIpCount = user.lastIp
    ? allUsers.filter((u) => u.lastIp === user.lastIp).length
    : 0;
  if (sharedDeviceCount >= 3 || sharedIpCount >= 3) {
    signals.push({
      code: 'SHARED_DEVICE_OR_IP',
      label: 'Shared device / IP cluster',
      weight: 25,
      detail: `Shared across ${Math.max(sharedDeviceCount, sharedIpCount)} accounts.`,
    });
  }

  // 5. Payouts clustered right after onboarding (within 24h of user creation)
  const createdMs = new Date(user.createdAt).getTime();
  if (Number.isFinite(createdMs)) {
    const earlyPayouts = allUserClaims.filter((c) => {
      if (c.status !== 'PAID') return false;
      const paidMs = new Date(c.paidAt || c.updatedAt).getTime();
      return Number.isFinite(paidMs) && paidMs - createdMs <= 24 * 60 * 60 * 1000;
    }).length;
    if (earlyPayouts >= 2) {
      signals.push({
        code: 'EARLY_PAYOUT_CLUSTER',
        label: 'Early post-onboarding payouts',
        weight: 20,
        detail: `${earlyPayouts} payouts within 24h of onboarding.`,
      });
    }
  }

  // 6. Repeated rejections
  const rejectionCount = allUserClaims.filter((c) => c.status === 'REJECTED').length;
  if (rejectionCount >= 2) {
    signals.push({
      code: 'REPEATED_REJECTIONS',
      label: 'Repeated rejections',
      weight: 20,
      detail: `${rejectionCount} previously rejected claims.`,
    });
  }

  const rawScore = signals.reduce((sum, s) => sum + s.weight, 0);
  const score = Math.max(0, Math.min(100, rawScore));
  return {
    score,
    signals,
    forceHumanReview: score >= 70,
  };
}

export function computeUserAggregateFraudScore(
  user: UserRecord,
  allClaims: ClaimRecord[],
  allUsers: UserRecord[],
  nowMs = Date.now()
): FraudEvaluationResult {
  const userClaims = allClaims.filter((c) => c.userId === user.id);
  const signals: FraudSignal[] = [];

  const twoDaysAgoMs = nowMs - 2 * 24 * 60 * 60 * 1000;
  const recent48hCount = userClaims.filter((c) => {
    const ts = new Date(c.createdAt).getTime();
    return Number.isFinite(ts) && ts >= twoDaysAgoMs;
  }).length;

  if (recent48hCount >= 4) {
    signals.push({
      code: 'HIGH_CLAIM_VELOCITY_48H',
      label: 'High claim velocity',
      weight: 45,
      detail: `${recent48hCount} claims in last 48h.`,
    });
  } else if (recent48hCount === 3) {
    signals.push({
      code: 'ELEVATED_CLAIM_VELOCITY_48H',
      label: 'Elevated claim velocity',
      weight: 28,
      detail: `${recent48hCount} claims in last 48h.`,
    });
  }

  // Aggregate dry-day / low-confidence manual claims
  const dryClaims = userClaims.filter(
    (c) =>
      c.triggerSource === 'MANUAL' &&
      (c.fraudSignals?.some((s) => s.code === 'DRY_DAY_MISMATCH') || c.telemetryConfidence < 50)
  ).length;
  if (dryClaims >= 1) {
    signals.push({
      code: 'DRY_DAY_MISMATCH',
      label: 'Dry-day manual claims',
      weight: 30,
      detail: `${dryClaims} manual claim(s) lacked corroborating weather.`,
    });
  }

  // Duplicate pHash across user's claims or other claims
  const hasDupPhoto = userClaims.some((c) =>
    c.fraudSignals?.some((s) => s.code === 'DUPLICATE_PHOTO_PHASH')
  );
  if (hasDupPhoto) {
    signals.push({
      code: 'DUPLICATE_PHOTO_PHASH',
      label: 'Duplicate evidence photo',
      weight: 35,
      detail: 'Submitted photo matched another claim pHash.',
    });
  }

  const sharedDeviceCount = user.deviceFingerprint
    ? allUsers.filter((u) => u.deviceFingerprint === user.deviceFingerprint).length
    : 0;
  const sharedIpCount = user.lastIp
    ? allUsers.filter((u) => u.lastIp === user.lastIp).length
    : 0;
  if (sharedDeviceCount >= 3 || sharedIpCount >= 3) {
    signals.push({
      code: 'SHARED_DEVICE_OR_IP',
      label: 'Shared device / IP cluster',
      weight: 25,
      detail: `Shared across ${Math.max(sharedDeviceCount, sharedIpCount)} accounts.`,
    });
  }

  const createdMs = new Date(user.createdAt).getTime();
  if (Number.isFinite(createdMs)) {
    const earlyPayouts = userClaims.filter((c) => {
      if (c.status !== 'PAID') return false;
      const paidMs = new Date(c.paidAt || c.updatedAt).getTime();
      return Number.isFinite(paidMs) && paidMs - createdMs <= 24 * 60 * 60 * 1000;
    }).length;
    if (earlyPayouts >= 2) {
      signals.push({
        code: 'EARLY_PAYOUT_CLUSTER',
        label: 'Early post-onboarding payouts',
        weight: 20,
        detail: `${earlyPayouts} payouts within 24h of onboarding.`,
      });
    }
  }

  const rejectionCount = userClaims.filter((c) => c.status === 'REJECTED').length;
  if (rejectionCount >= 2) {
    signals.push({
      code: 'REPEATED_REJECTIONS',
      label: 'Repeated rejections',
      weight: 20,
      detail: `${rejectionCount} rejected claims.`,
    });
  }

  const maxClaimFraud = userClaims.reduce((m, c) => Math.max(m, c.fraudScore || 0), 0);
  const sumWeight = signals.reduce((s, sig) => s + sig.weight, 0);
  const score = Math.max(0, Math.min(100, Math.max(sumWeight, maxClaimFraud)));

  return {
    score,
    signals,
    forceHumanReview: score >= 70,
  };
}

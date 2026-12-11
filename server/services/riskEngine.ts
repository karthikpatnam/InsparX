import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import {
  BehavioralInputs,
  PolicyRecord,
  TriggerFactor,
  UserRecord,
} from '../models/schemas.js';
import { getSafeRiderStatusForUser } from './rewardsService.js';
import { getHourlyRateForTier } from './shiftService.js';

export interface PolicyTierConfig {
  tier: 'Essential' | 'Shield Plus' | 'Sanctuary Pro';
  basePremium: number;
  coverageLimit: number;
  description: string;
  features: string[];
}

export const POLICY_TIERS: Record<PolicyTierConfig['tier'], PolicyTierConfig> = {
  Essential: {
    tier: 'Essential',
    basePremium: 35,
    coverageLimit: 15000,
    description: 'Core weather disruption & road delay protection.',
    features: ['Rain & Flood Payouts', 'Road Closure Coverage', '24/7 Telemetry'],
  },
  'Shield Plus': {
    tier: 'Shield Plus',
    basePremium: 45,
    coverageLimit: 35000,
    description: 'Balanced income protection + heatwave & traffic surge cover.',
    features: ['Zero-Touch Weather Claims', 'Heatwave Health Cover', 'Night Shift Surge Cover'],
  },
  'Sanctuary Pro': {
    tier: 'Sanctuary Pro',
    basePremium: 65,
    coverageLimit: 75000,
    description: 'Comprehensive gig income, vehicle downtime & hospital cash.',
    features: ['Instant UPI Auto-Payouts', 'Accident & Hospital Cash', 'Full Income Replacement'],
  },
};

export const ADDON_PRICING: Record<string, number> = {
  'Monsoon Surge Cover': 6,
  'Night Shift Shield': 5,
  'Zero-Deductible Express': 8,
  'Accident & Hospital Cash': 9,
};

export interface RiskAssessmentOutput {
  riskScore: number;
  riskTier: 'Low' | 'Moderate' | 'Elevated' | 'High';
  safetyIndex: number;
  basePremium: number;
  recommendedPremium: number;
  behavioralAdjustment: number;
  environmentalAdjustment: number;
  safetyDiscount: number;
  safetyStreakWeeks: number;
  adjustmentReason: string;
  riskAnalysis: string;
  coverageSuggestions: string[];
  triggers: TriggerFactor[];
  source: 'gemini' | 'heuristic';
}

function getCityZoneMeta(city: string) {
  const normalized = (city || 'Mumbai').trim();
  const lower = normalized.toLowerCase();
  if (lower.includes('mumbai')) {
    return {
      zoneLabel: 'Andheri East, Mumbai',
      weatherAlert: 'Heavy Rainfall advisory in your Mumbai delivery corridor. Zero-touch rain cover armed.',
      visibility: 'Moderate',
      traffic: 'Heavy',
      waterLoggingRisk: 65,
    };
  }
  if (lower.includes('bengaluru') || lower.includes('bangalore')) {
    return {
      zoneLabel: 'Koramangala, Bengaluru',
      weatherAlert: 'Evening thunderstorm watch active across Outer Ring Road & Koramangala.',
      visibility: 'Good',
      traffic: 'Congested',
      waterLoggingRisk: 50,
    };
  }
  if (lower.includes('delhi') || lower.includes('ncr') || lower.includes('gurgaon')) {
    return {
      zoneLabel: 'Connaught Place, New Delhi',
      weatherAlert: 'Heatwave & AQI spike detected (>41°C). Heat stress coverage active.',
      visibility: 'Hazy',
      traffic: 'Moderate',
      waterLoggingRisk: 20,
    };
  }
  return {
    zoneLabel: `${normalized} Central Zone`,
    weatherAlert: `Active micro-weather monitoring enabled for ${normalized}.`,
    visibility: 'Moderate',
    traffic: 'Moderate',
    waterLoggingRisk: 30,
  };
}

export function buildTriggersForUser(user: UserRecord): TriggerFactor[] {
  const b = user.behavioral;
  const cityMeta = getCityZoneMeta(user.city);

  const safeDriverImpact = b.safetyDrivingScore >= 85 ? -3 : b.safetyDrivingScore >= 70 ? -1 : 4;
  const nightImpact = b.nightShiftRatio >= 40 ? 5 : b.nightShiftRatio >= 20 ? 2 : 0;
  const zoneImpact = b.zoneRiskLevel === 'High' ? 6 : b.zoneRiskLevel === 'Moderate' ? 2 : -2;
  const weatherImpact = b.weatherExposureHours >= 7 ? 4 : 1;
  const brakingImpact = b.harshBrakingEvents >= 5 ? 4 : b.harshBrakingEvents <= 1 ? -2 : 0;

  return [
    {
      id: 1,
      icon: 'Shield',
      title: 'Safe Riding Telemetry',
      desc:
        safeDriverImpact < 0
          ? `Safety score ${b.safetyDrivingScore}/100. ₹${Math.abs(safeDriverImpact)} safe-rider discount applied.`
          : `Safety score ${b.safetyDrivingScore}/100. Smoother braking unlocks discounts.`,
      progress: b.safetyDrivingScore,
      type: 'BEHAVIORAL',
      color: safeDriverImpact < 0 ? 'emerald' : 'amber',
      impact: safeDriverImpact,
    },
    {
      id: 2,
      icon: 'CloudRain',
      title: 'Water Logging & Rain Risk',
      desc: `${cityMeta.zoneLabel} monsoon telemetry active (${cityMeta.waterLoggingRisk}% saturation).`,
      progress: cityMeta.waterLoggingRisk,
      type: 'HYPER-LOCAL',
      color: cityMeta.waterLoggingRisk > 55 ? 'blue' : 'emerald',
      impact: weatherImpact,
    },
    {
      id: 3,
      icon: 'Clock',
      title: 'Night Shift Exposure',
      desc: `${b.nightShiftRatio}% shifts after 9 PM across ${b.avgDailyTrips} avg daily trips.`,
      progress: Math.min(100, b.nightShiftRatio + 15),
      type: 'ACTIVITY',
      color: nightImpact > 2 ? 'amber' : 'blue',
      impact: nightImpact,
    },
    {
      id: 4,
      icon: 'MapPin',
      title: `${b.zoneRiskLevel} Traffic Zone`,
      desc: `Operating in ${b.zoneRiskLevel.toLowerCase()}-risk zone with ${b.weatherExposureHours}h outdoor exposure.`,
      progress: b.zoneRiskLevel === 'High' ? 90 : b.zoneRiskLevel === 'Moderate' ? 55 : 20,
      type: 'LOGISTICS',
      color: b.zoneRiskLevel === 'High' ? 'error' : b.zoneRiskLevel === 'Moderate' ? 'amber' : 'emerald',
      impact: zoneImpact,
    },
    {
      id: 5,
      icon: 'Zap',
      title: 'Braking & Route Stability',
      desc: `${b.harshBrakingEvents} harsh braking events logged this week.`,
      progress: Math.min(100, b.harshBrakingEvents * 14),
      type: 'TELEMETRY',
      color: brakingImpact > 0 ? 'error' : 'emerald',
      impact: brakingImpact,
    },
  ];
}

export async function evaluateBehavioralRisk(
  user: UserRecord,
  tier: PolicyTierConfig['tier'] = 'Shield Plus',
  addons: string[] = []
): Promise<RiskAssessmentOutput> {
  const b: BehavioralInputs = user.behavioral;
  const tierCfg = POLICY_TIERS[tier] || POLICY_TIERS['Shield Plus'];
  const triggers = buildTriggersForUser(user);

  // Deterministic behavioral & activity risk scoring (0 = safest, 100 = riskiest)
  let riskScore = 25;
  riskScore += Math.max(0, 90 - b.safetyDrivingScore) * 0.45;
  riskScore += b.harshBrakingEvents * 2.5;
  riskScore += b.nightShiftRatio * 0.22;
  riskScore += Math.max(0, user.workingHours - 6) * 2.2;
  riskScore += Math.max(0, b.avgDailyTrips - 12) * 0.6;
  riskScore += b.weatherExposureHours * 1.6;
  if (b.zoneRiskLevel === 'High') riskScore += 16;
  else if (b.zoneRiskLevel === 'Moderate') riskScore += 7;
  else riskScore -= 5;
  if (user.workType === 'Full-Time') riskScore += 4;

  riskScore = Math.round(Math.min(96, Math.max(12, riskScore)));
  const safetyIndex = Math.round(Math.min(99, Math.max(15, 105 - riskScore * 0.85)));

  const riskTier: RiskAssessmentOutput['riskTier'] =
    riskScore <= 32 ? 'Low' : riskScore <= 55 ? 'Moderate' : riskScore <= 75 ? 'Elevated' : 'High';

  const addonTotal = addons.reduce((sum, name) => sum + (ADDON_PRICING[name] || 0), 0);
  const behavioralAdjustment = triggers
    .filter((t) => t.type === 'BEHAVIORAL' || t.type === 'ACTIVITY' || t.type === 'TELEMETRY')
    .reduce((sum, t) => sum + t.impact, 0);
  const environmentalAdjustment = triggers
    .filter((t) => t.type === 'HYPER-LOCAL' || t.type === 'LOGISTICS')
    .reduce((sum, t) => sum + t.impact, 0);

  const safeStatus = getSafeRiderStatusForUser(user);
  const safetyDiscount = safeStatus.discountInr;

  const deterministicPremium = Math.max(
    25,
    Math.round(tierCfg.basePremium + addonTotal + behavioralAdjustment + environmentalAdjustment - safetyDiscount)
  );

  const netDelta = behavioralAdjustment + environmentalAdjustment;
  const streakNote =
    safetyDiscount > 0
      ? ` Includes -₹${safetyDiscount} Safe Rider Streak (${safeStatus.streakWeeks}w) discount.`
      : safeStatus.streakWeeks > 0
      ? ` Safe Rider Streak: ${safeStatus.streakWeeks}w.`
      : '';
  const fallbackReason =
    (netDelta < 0
      ? `₹${Math.abs(netDelta)} behavioral discount applied for high safety score (${b.safetyDrivingScore}/100).`
      : netDelta > 0
      ? `+₹${netDelta} dynamic adjustment for ${b.zoneRiskLevel.toLowerCase()} zone & ${b.nightShiftRatio}% night-shift exposure.`
      : `Balanced weekly rate calibrated for ${user.platform || 'gig'} delivery activity.`) + streakNote;

  const fallbackAnalysis = `Risk score ${riskScore}/100 (${riskTier}) across ${b.avgDailyTrips} daily trips in ${
    user.city || 'your city'
  }. Driving score (${b.safetyDrivingScore}/100) and ${b.weatherExposureHours}h weather exposure are the primary pricing drivers.`;

  const fallbackSuggestions: string[] = [];
  if (b.nightShiftRatio >= 25 && !addons.includes('Night Shift Shield')) {
    fallbackSuggestions.push('Add Night Shift Shield (+₹5/wk) for late-hour visibility cover');
  }
  if (b.weatherExposureHours >= 5 && !addons.includes('Monsoon Surge Cover')) {
    fallbackSuggestions.push('Enable Monsoon Surge Cover (+₹6/wk) for faster water-logging triggers');
  }
  if (b.safetyDrivingScore < 80) {
    fallbackSuggestions.push('Reduce harsh braking below 2/week to unlock a ₹3–₹5 Safe Rider discount');
  }
  if (fallbackSuggestions.length === 0) {
    fallbackSuggestions.push('Maintain current driving consistency to keep your Safe Zone discount');
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `
          You are an actuarial AI assistant for InsparX, a gig-worker parametric insurance platform in India.
          Evaluate the worker's behavioral and activity inputs and refine the weekly premium recommendation.

          Worker Profile:
          - City: ${user.city || 'Mumbai'}
          - Platform: ${user.platform || 'Delivery'} (${user.workType || 'Full-Time'})
          - Working Hours/Day: ${user.workingHours}
          - Avg Daily Earnings: ₹${user.dailyEarnings}

          Behavioral & Activity Telemetry:
          - Avg Daily Trips: ${b.avgDailyTrips}
          - Night Shift Ratio: ${b.nightShiftRatio}%
          - Safety Driving Score: ${b.safetyDrivingScore}/100
          - Harsh Braking Events/Week: ${b.harshBrakingEvents}
          - Zone Risk Level: ${b.zoneRiskLevel}
          - Weather Exposure Hours/Day: ${b.weatherExposureHours}

          Policy Tier: ${tier} (Base ₹${tierCfg.basePremium}/wk, Addons ₹${addonTotal}/wk)
          Heuristic Score: ${riskScore}/100 (${riskTier})
          Heuristic Recommended Weekly Premium: ₹${deterministicPremium}

          Return concise, actionable JSON staying within ₹${Math.max(25, deterministicPremium - 8)} to ₹${deterministicPremium + 12}.
        `,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedPremium: { type: Type.NUMBER },
              adjustmentReason: { type: Type.STRING },
              riskAnalysis: { type: Type.STRING },
              coverageSuggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['recommendedPremium', 'adjustmentReason', 'riskAnalysis', 'coverageSuggestions'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}');
      const aiPremium = Number(parsed.recommendedPremium);
      return {
        riskScore,
        riskTier,
        safetyIndex,
        basePremium: tierCfg.basePremium,
        recommendedPremium: Number.isFinite(aiPremium) && aiPremium >= 25 ? Math.round(aiPremium) : deterministicPremium,
        behavioralAdjustment,
        environmentalAdjustment,
        safetyDiscount,
        safetyStreakWeeks: safeStatus.streakWeeks,
        adjustmentReason: parsed.adjustmentReason
          ? `${parsed.adjustmentReason}${streakNote}`
          : fallbackReason,
        riskAnalysis: parsed.riskAnalysis || fallbackAnalysis,
        coverageSuggestions:
          Array.isArray(parsed.coverageSuggestions) && parsed.coverageSuggestions.length > 0
            ? parsed.coverageSuggestions
            : fallbackSuggestions,
        triggers,
        source: 'gemini',
      };
    } catch (error) {
      console.warn('[RiskEngine] Gemini unavailable, using deterministic heuristic:', (error as Error).message);
    }
  }

  return {
    riskScore,
    riskTier,
    safetyIndex,
    basePremium: tierCfg.basePremium,
    recommendedPremium: deterministicPremium,
    behavioralAdjustment,
    environmentalAdjustment,
    safetyDiscount,
    safetyStreakWeeks: safeStatus.streakWeeks,
    adjustmentReason: fallbackReason,
    riskAnalysis: fallbackAnalysis,
    coverageSuggestions: fallbackSuggestions,
    triggers,
    source: 'heuristic',
  };
}

export async function createOrRefreshPolicyForUser(
  user: UserRecord,
  tier: PolicyTierConfig['tier'] = 'Shield Plus',
  addons: string[] = [],
  existingPolicy?: PolicyRecord | null,
  billingModeOverride?: 'weekly' | 'hourly'
): Promise<{ policy: PolicyRecord; assessment: RiskAssessmentOutput }> {
  const assessment = await evaluateBehavioralRisk(user, tier, addons);
  const tierCfg = POLICY_TIERS[tier] || POLICY_TIERS['Shield Plus'];
  const now = new Date().toISOString();
  const dateLabel = new Date().toLocaleDateString('en-IN', { month: 'short', day: '2-digit' });

  const priorHistory = (existingPolicy?.premiumHistory || [
    { date: 'Mar 21', amount: 48, status: 'Paid' as const, reasoning: 'High traffic surge', riskTier: 'Moderate' },
    { date: 'Mar 28', amount: 43, status: 'Paid' as const, reasoning: 'Safe zone discount', riskTier: 'Low' },
  ]).map((entry) => (entry.status === 'Active' ? { ...entry, status: 'Adjusted' as const } : entry));

  const nextHistory = [
    {
      date: dateLabel,
      amount: assessment.recommendedPremium,
      status: 'Active' as const,
      reasoning: assessment.adjustmentReason,
      riskTier: assessment.riskTier,
    },
    ...priorHistory.slice(0, 6),
  ];

  const preservedStatus: PolicyRecord['status'] =
    existingPolicy?.status === 'PAUSED'
      ? 'PAUSED'
      : assessment.riskTier === 'High'
      ? 'REVIEW'
      : 'ACTIVE';

  const billingMode = billingModeOverride || existingPolicy?.billingMode || 'weekly';

  const policy: PolicyRecord = {
    id: existingPolicy?.id || crypto.randomUUID(),
    userId: user.id,
    policyNumber: existingPolicy?.policyNumber || `INSPX-${crypto.randomInt(100000, 1000000)}`,
    tier,
    status: preservedStatus,
    billingMode,
    hourlyRate: getHourlyRateForTier(tier),
    basePremium: tierCfg.basePremium,
    dynamicPremium: assessment.recommendedPremium,
    coverageLimit: tierCfg.coverageLimit,
    addons,
    riskScore: assessment.riskScore,
    riskTier: assessment.riskTier,
    safetyIndex: assessment.safetyIndex,
    safetyDiscount: assessment.safetyDiscount,
    deductUnpaidFromPayout: existingPolicy?.deductUnpaidFromPayout ?? false,
    unpaidPremiumBalance: existingPolicy?.unpaidPremiumBalance ?? 0,
    lastBilledWeekKey: existingPolicy?.lastBilledWeekKey,
    autoPayMandate: existingPolicy?.autoPayMandate,
    premiumReasoning: assessment.adjustmentReason,
    aiAnalysis: {
      recommendedPremium: assessment.recommendedPremium,
      adjustmentReason: assessment.adjustmentReason,
      riskAnalysis: assessment.riskAnalysis,
      coverageSuggestions: assessment.coverageSuggestions,
      source: assessment.source,
      updatedAt: now,
    },
    premiumHistory: nextHistory,
    updatedAt: now,
  };

  return { policy, assessment };
}

export { getCityZoneMeta };

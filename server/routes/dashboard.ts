import { Router } from 'express';
import { authenticateJWT, AuthenticatedRequest } from '../middleware/auth.js';
import { calculateCoverageRemaining } from '../services/claimService.js';
import { dataStore } from '../services/dataStore.js';
import { get24hForecastForUser } from '../services/forecastService.js';
import { evaluateTriggersForUser } from '../services/parametricEngine.js';
import { getSafeRiderStatusForUser } from '../services/rewardsService.js';
import {
  buildTriggersForUser,
  createOrRefreshPolicyForUser,
  getCityZoneMeta,
} from '../services/riskEngine.js';
import { getShiftSummary } from '../services/shiftService.js';
import { getActiveTriggerRuleVersion } from '../services/triggerRulesService.js';
import { getWalletBalance } from '../services/walletService.js';
import { getWeatherForCity, WeatherSnapshot } from '../services/weatherService.js';

const router = Router();
router.use(authenticateJWT);

function buildLiveWeatherAlert(weather: WeatherSnapshot, defaultAlert: string): string {
  if (weather.precipitationMmH >= 7.5) {
    return `Heavy rain alert (${weather.precipitationMmH} mm/h) in ${weather.city}. Zero-touch rain cover threshold crossed.`;
  }
  if (weather.windSpeedKmh >= 50) {
    return `Severe storm wind alert (${weather.windSpeedKmh} km/h) in ${weather.city}. Ride safely.`;
  }
  if (weather.temperatureC >= 40) {
    return `Heatwave advisory (${weather.temperatureC}°C) in ${weather.city}. Hydration & heat cover active.`;
  }
  if (weather.usAqi >= 300) {
    return `Hazardous air quality alert (US AQI ${weather.usAqi}) in ${weather.city}.`;
  }
  if (weather.precipitationMmH >= 1.5) {
    return `Active showers (${weather.precipitationMmH} mm/h, ${weather.temperatureC}°C) in ${weather.city}. Parametric triggers armed.`;
  }
  return `${weather.condition} (${weather.temperatureC}°C, AQI ${weather.usAqi}) in ${weather.city}. ${defaultAlert}`;
}

router.get('/dashboard', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    let policy = await dataStore.getPolicyByUserId(user.id);
    if (!policy) {
      const created = await createOrRefreshPolicyForUser(user, 'Shield Plus', []);
      policy = await dataStore.upsertPolicy(created.policy);
    }

    const city = user.city || 'Mumbai';
    const [claims, liveWeather, ruleVersion, shiftSummary, forecast, walletBalance] = await Promise.all([
      dataStore.getClaimsByUserId(user.id),
      getWeatherForCity(city),
      getActiveTriggerRuleVersion(),
      getShiftSummary(user.id),
      get24hForecastForUser(user, policy, true),
      getWalletBalance(user.id),
    ]);
    const triggers = buildTriggersForUser(user);
    const parametricTriggers = evaluateTriggersForUser(user, policy, liveWeather, ruleVersion.rules);
    const rewards = getSafeRiderStatusForUser(user);
    const cityMeta = getCityZoneMeta(city);
    const latestClaim = claims[0] || null;
    const coverageRemaining = calculateCoverageRemaining(claims, policy.coverageLimit);

    res.json({
      userName: user.name,
      city: liveWeather.city,
      platform: user.platform || 'Swiggy',
      riskScore: policy.riskTier,
      numericRiskScore: policy.riskScore,
      safetyIndex: policy.safetyIndex,
      premium: policy.dynamicPremium,
      basePremium: policy.basePremium,
      billingMode: policy.billingMode || 'weekly',
      hourlyRate: policy.hourlyRate ?? 1.6,
      safetyDiscount: policy.safetyDiscount ?? rewards.discountInr,
      premiumReasoning: policy.premiumReasoning,
      policyNumber: policy.policyNumber,
      policyTier: policy.tier,
      policyStatus: policy.status,
      coverageLimit: policy.coverageLimit,
      coverageRemaining,
      addons: policy.addons,
      aiPricing: policy.aiAnalysis || null,
      premiumHistory: policy.premiumHistory,
      location: liveWeather.zoneLabel || cityMeta.zoneLabel,
      weatherAlert: buildLiveWeatherAlert(liveWeather, cityMeta.weatherAlert),
      liveWeather,
      parametricTriggers,
      triggers,
      latestClaim,
      behavioral: user.behavioral,
      shiftSummary,
      forecast,
      rewards,
      walletBalance,
      payoutsFrozen: Boolean(user.payoutsFrozen),
    });
  } catch (error) {
    console.error('[Dashboard] GET error:', error);
    res.status(500).json({ success: false, message: 'Failed to load dashboard' });
  }
});

router.get('/monitoring', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    let policy = await dataStore.getPolicyByUserId(user.id);
    if (!policy) {
      const created = await createOrRefreshPolicyForUser(user, 'Shield Plus', []);
      policy = await dataStore.upsertPolicy(created.policy);
    }

    const city = user.city || 'Mumbai';
    const liveWeather = await getWeatherForCity(city);
    const triggers = buildTriggersForUser(user);
    const parametricTriggers = evaluateTriggersForUser(user, policy, liveWeather);
    const cityMeta = getCityZoneMeta(city);

    const visibilityLabel =
      liveWeather.visibilityKm >= 7
        ? `Good (${liveWeather.visibilityKm} km)`
        : liveWeather.visibilityKm >= 3.5
        ? `Moderate (${liveWeather.visibilityKm} km)`
        : `Low (${liveWeather.visibilityKm} km)`;

    res.json({
      safetyIndex: policy.safetyIndex,
      numericRiskScore: policy.riskScore,
      riskTier: policy.riskTier,
      visibility: visibilityLabel,
      traffic: cityMeta.traffic,
      location: liveWeather.zoneLabel || cityMeta.zoneLabel,
      city: liveWeather.city,
      platform: user.platform || 'Swiggy',
      behavioral: user.behavioral,
      liveWeather,
      parametricTriggers,
      triggers,
    });
  } catch (error) {
    console.error('[Monitoring] GET error:', error);
    res.status(500).json({ success: false, message: 'Failed to load monitoring telemetry' });
  }
});

export default router;

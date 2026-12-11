import { Router } from 'express';
import { authenticateJWT, AuthenticatedRequest } from '../middleware/auth.js';
import { dataStore } from '../services/dataStore.js';
import { get24hForecastForUser } from '../services/forecastService.js';
import { evaluateTriggersForUser } from '../services/parametricEngine.js';
import { getActiveTriggerRuleVersion } from '../services/triggerRulesService.js';
import { getWeatherForCity } from '../services/weatherService.js';

const router = Router();
router.use(authenticateJWT);

router.get('/live', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const [policy, ruleVersion] = await Promise.all([
      dataStore.getPolicyByUserId(user.id),
      getActiveTriggerRuleVersion(),
    ]);
    const city = String(req.query.city || user.city || 'Mumbai');
    const weather = await getWeatherForCity(city);
    const triggers = evaluateTriggersForUser(user, policy, weather, ruleVersion.rules);

    res.json({
      success: true,
      weather,
      triggers,
      policyStatus: policy?.status || null,
      policyTier: policy?.tier || null,
      ruleVersion: ruleVersion.version,
    });
  } catch (error) {
    console.error('[Weather] /live error:', error);
    res.status(500).json({ success: false, message: 'Failed to load live weather telemetry' });
  }
});

router.get('/triggers', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    const [policy, ruleVersion] = await Promise.all([
      dataStore.getPolicyByUserId(user.id),
      getActiveTriggerRuleVersion(),
    ]);
    res.json({
      success: true,
      rules: ruleVersion.rules,
      ruleVersion: ruleVersion.version,
      policyStatus: policy?.status || null,
      policyTier: policy?.tier || null,
      locationPermission: user.locationPermission,
      onboarded: user.onboarded,
    });
  } catch (error) {
    console.error('[Weather] /triggers error:', error);
    res.status(500).json({ success: false, message: 'Failed to load trigger rules' });
  }
});

router.get('/forecast', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    const policy = await dataStore.getPolicyByUserId(user.id);
    const forecast = await get24hForecastForUser(user, policy, true);
    res.json({
      success: true,
      forecast,
    });
  } catch (error) {
    console.error('[Weather] /forecast error:', error);
    res.status(500).json({ success: false, message: 'Failed to load 24h weather forecast' });
  }
});

export default router;

import { Router } from 'express';
import { dataStore } from '../services/dataStore.js';
import { getActiveTriggerRuleVersion } from '../services/triggerRulesService.js';

const router = Router();

router.get('/triggers', async (_req, res) => {
  try {
    const [logs, ruleVersion] = await Promise.all([
      dataStore.getTriggerFireLogs(150),
      getActiveTriggerRuleVersion(),
    ]);

    const sanitizedLogs = logs.map((l) => ({
      id: l.id,
      triggerId: l.triggerId,
      triggerName: l.triggerName,
      city: l.city,
      metric: l.metric,
      observedValue: l.observedValue,
      threshold: l.threshold,
      unit: l.unit,
      dataSource: l.dataSource,
      firedAt: l.firedAt,
      workersPaid: l.workersPaid,
      ruleVersion: l.ruleVersion,
    }));

    const totalWorkersPaid = sanitizedLogs.reduce((sum, l) => sum + l.workersPaid, 0);

    res.json({
      success: true,
      totalEvents: sanitizedLogs.length,
      totalWorkersPaid,
      activeRuleVersion: {
        version: ruleVersion.version,
        activeFrom: ruleVersion.activeFrom,
        rules: ruleVersion.rules,
      },
      logs: sanitizedLogs,
    });
  } catch (error) {
    console.error('[Public] /triggers error:', error);
    res.status(500).json({ success: false, message: 'Failed to load public trigger transparency log' });
  }
});

export default router;

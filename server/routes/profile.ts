import { Router } from 'express';
import { z } from 'zod';
import { authenticateJWT, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { BehavioralInputs } from '../models/schemas.js';
import { maskUpiId } from '../services/claimService.js';
import { dataStore, DEFAULT_BEHAVIORAL_INPUTS } from '../services/dataStore.js';
import { createOrRefreshPolicyForUser } from '../services/riskEngine.js';

const router = Router();
router.use(authenticateJWT);

const UPI_REGEX = /^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/;

const behavioralPartialSchema = z.object({
  avgDailyTrips: z.coerce.number().min(1).max(80).optional(),
  nightShiftRatio: z.coerce.number().min(0).max(100).optional(),
  safetyDrivingScore: z.coerce.number().min(20).max(100).optional(),
  harshBrakingEvents: z.coerce.number().min(0).max(30).optional(),
  zoneRiskLevel: z.enum(['Low', 'Moderate', 'High']).optional(),
  weatherExposureHours: z.coerce.number().min(0).max(16).optional(),
});

const nomineeSchema = z.object({
  name: z.string().trim().min(1, 'Nominee name is required.').max(120),
  relation: z.string().trim().min(1, 'Relation is required.').max(60),
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v.length === 10, 'Nominee phone must be 10 digits.')
    .pipe(z.string().length(10)),
});

const autosaveSchema = z.object({
  name: z.string().trim().max(120).optional(),
  dob: z.string().max(32).optional(),
  gender: z.string().max(32).optional(),
  city: z.string().trim().max(80).optional(),
  platform: z.string().trim().max(60).optional(),
  workType: z.string().trim().max(40).optional(),
  workingHours: z.coerce.number().min(1).max(18).optional(),
  dailyEarnings: z.coerce.number().min(100).max(50000).optional(),
  upiId: z
    .string()
    .trim()
    .refine((v) => v === '' || UPI_REGEX.test(v), 'Invalid UPI ID format (e.g. name@okaxis).')
    .optional(),
  locationPermission: z.boolean().optional(),
  notificationOptIn: z.boolean().optional(),
  leaderboardOptIn: z.boolean().optional(),
  nominee: nomineeSchema.optional(),
  behavioral: behavioralPartialSchema.optional(),
});

const registerProfileSchema = z.object({
  name: z.string().trim().min(1, 'Full name is required to complete onboarding.').max(120).optional(),
  dob: z.string().max(32).optional(),
  gender: z.string().max(32).optional(),
  city: z.string().trim().max(80).optional(),
  platform: z.string().trim().max(60).optional(),
  workType: z.string().trim().max(40).optional(),
  workingHours: z.coerce.number().min(1).max(18).optional(),
  dailyEarnings: z.coerce.number().min(100).max(50000).optional(),
  upiId: z
    .string()
    .trim()
    .refine((v) => v === '' || UPI_REGEX.test(v), 'Invalid UPI ID format (e.g. name@okaxis).')
    .optional(),
  locationPermission: z.boolean().optional(),
  notificationOptIn: z.boolean().optional(),
  behavioral: behavioralPartialSchema.optional(),
});

const patchBehavioralSchema = behavioralPartialSchema.extend({
  workingHours: z.coerce.number().min(1).max(18).optional(),
  dailyEarnings: z.coerce.number().min(100).max(50000).optional(),
});

function sanitizeBehavioral(
  input: z.infer<typeof behavioralPartialSchema> | undefined,
  fallback: BehavioralInputs
): BehavioralInputs {
  return {
    avgDailyTrips: Math.max(1, Math.min(80, Number(input?.avgDailyTrips ?? fallback.avgDailyTrips))),
    nightShiftRatio: Math.max(0, Math.min(100, Number(input?.nightShiftRatio ?? fallback.nightShiftRatio))),
    safetyDrivingScore: Math.max(
      20,
      Math.min(100, Number(input?.safetyDrivingScore ?? fallback.safetyDrivingScore))
    ),
    harshBrakingEvents: Math.max(
      0,
      Math.min(30, Number(input?.harshBrakingEvents ?? fallback.harshBrakingEvents))
    ),
    zoneRiskLevel: input?.zoneRiskLevel ?? fallback.zoneRiskLevel,
    weatherExposureHours: Math.max(
      0,
      Math.min(16, Number(input?.weatherExposureHours ?? fallback.weatherExposureHours))
    ),
  };
}

router.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const user = await dataStore.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'Profile not found' });
      return;
    }
    const { passwordHash: _removed, ...publicProfile } = user;
    res.json({
      ...publicProfile,
      maskedUpiId: maskUpiId(user.upiId),
    });
  } catch (error) {
    console.error('[Profile] GET error:', error);
    res.status(500).json({ success: false, message: 'Failed to load profile' });
  }
});

router.post('/autosave', validateBody(autosaveSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await dataStore.findUserById(req.user!.userId);
    if (!existing) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const body = req.body as z.infer<typeof autosaveSchema>;
    const updated = await dataStore.updateUser(existing.id, {
      name: body.name ?? existing.name,
      dob: body.dob ?? existing.dob,
      gender: body.gender ?? existing.gender,
      city: body.city ?? existing.city,
      platform: body.platform ?? existing.platform,
      workType: body.workType ?? existing.workType,
      workingHours: body.workingHours ?? existing.workingHours,
      dailyEarnings: body.dailyEarnings ?? existing.dailyEarnings,
      upiId: body.upiId !== undefined ? (body.upiId || undefined) : existing.upiId,
      locationPermission: body.locationPermission ?? existing.locationPermission,
      notificationOptIn: body.notificationOptIn ?? existing.notificationOptIn,
      leaderboardOptIn: body.leaderboardOptIn ?? existing.leaderboardOptIn,
      nominee: body.nominee
        ? { name: body.nominee.name, relation: body.nominee.relation, phone: String(body.nominee.phone) }
        : existing.nominee,
      behavioral: body.behavioral
        ? sanitizeBehavioral(body.behavioral, existing.behavioral || DEFAULT_BEHAVIORAL_INPUTS)
        : existing.behavioral,
    });

    if (!updated) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    const { passwordHash: _removed, ...publicProfile } = updated;
    res.json({ success: true, profile: { ...publicProfile, maskedUpiId: maskUpiId(updated.upiId) } });
  } catch (error) {
    console.error('[Profile] autosave error:', error);
    res.status(500).json({ success: false, message: 'Autosave failed' });
  }
});

router.post('/register', validateBody(registerProfileSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await dataStore.findUserById(req.user!.userId);
    if (!existing) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const body = req.body as z.infer<typeof registerProfileSchema>;
    const resolvedName = (body.name || existing.name || '').trim();
    if (!resolvedName) {
      res.status(400).json({ success: false, message: 'Full name is required to complete onboarding.' });
      return;
    }

    const updated = await dataStore.updateUser(existing.id, {
      name: resolvedName,
      dob: body.dob ?? existing.dob,
      gender: body.gender ?? existing.gender,
      city: body.city || existing.city || 'Mumbai',
      platform: body.platform || existing.platform || 'Swiggy',
      workType: body.workType || existing.workType || 'Full-Time',
      workingHours: body.workingHours ?? existing.workingHours ?? 8,
      dailyEarnings: body.dailyEarnings ?? existing.dailyEarnings ?? 800,
      upiId: body.upiId !== undefined ? (body.upiId || undefined) : existing.upiId,
      locationPermission: body.locationPermission ?? existing.locationPermission,
      notificationOptIn: body.notificationOptIn ?? existing.notificationOptIn,
      onboarded: true,
      behavioral: sanitizeBehavioral(body.behavioral, existing.behavioral || DEFAULT_BEHAVIORAL_INPUTS),
    });

    if (!updated) {
      res.status(500).json({ success: false, message: 'Failed to save user profile' });
      return;
    }

    const existingPolicy = await dataStore.getPolicyByUserId(updated.id);
    const { policy, assessment } = await createOrRefreshPolicyForUser(
      updated,
      existingPolicy?.tier || 'Shield Plus',
      existingPolicy?.addons || [],
      existingPolicy
    );
    await dataStore.upsertPolicy(policy);

    const { passwordHash: _removed, ...publicProfile } = updated;
    res.json({
      success: true,
      profile: { ...publicProfile, maskedUpiId: maskUpiId(updated.upiId) },
      policy,
      assessment,
    });
  } catch (error) {
    console.error('[Profile] register error:', error);
    res.status(500).json({ success: false, message: 'Registration failed' });
  }
});

router.patch('/behavioral', validateBody(patchBehavioralSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await dataStore.findUserById(req.user!.userId);
    if (!existing) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const body = req.body as z.infer<typeof patchBehavioralSchema>;
    const behavioral = sanitizeBehavioral(body, existing.behavioral || DEFAULT_BEHAVIORAL_INPUTS);
    const updated = await dataStore.updateUser(existing.id, {
      workingHours: body.workingHours ?? existing.workingHours,
      dailyEarnings: body.dailyEarnings ?? existing.dailyEarnings,
      behavioral,
    });

    if (!updated) {
      res.status(500).json({ success: false, message: 'Failed to update behavioral inputs' });
      return;
    }

    const existingPolicy = await dataStore.getPolicyByUserId(updated.id);
    const { policy, assessment } = await createOrRefreshPolicyForUser(
      updated,
      existingPolicy?.tier || 'Shield Plus',
      existingPolicy?.addons || [],
      existingPolicy
    );
    await dataStore.upsertPolicy(policy);

    const { passwordHash: _removed, ...publicProfile } = updated;
    res.json({
      success: true,
      profile: { ...publicProfile, maskedUpiId: maskUpiId(updated.upiId) },
      policy,
      assessment,
    });
  } catch (error) {
    console.error('[Profile] behavioral patch error:', error);
    res.status(500).json({ success: false, message: 'Failed to recalculate behavioral risk' });
  }
});

router.patch('/nominee', validateBody(nomineeSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await dataStore.findUserById(req.user!.userId);
    if (!existing) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    const parsedNominee = req.body as z.infer<typeof nomineeSchema>;
    const nominee = {
      name: parsedNominee.name,
      relation: parsedNominee.relation,
      phone: String(parsedNominee.phone),
    };
    const updated = await dataStore.updateUser(existing.id, { nominee });
    if (!updated) {
      res.status(500).json({ success: false, message: 'Failed to save nominee' });
      return;
    }
    const { passwordHash: _removed, ...publicProfile } = updated;
    res.json({
      success: true,
      nominee: updated.nominee,
      profile: { ...publicProfile, maskedUpiId: maskUpiId(updated.upiId) },
    });
  } catch (error) {
    console.error('[Profile] nominee error:', error);
    res.status(500).json({ success: false, message: 'Failed to update nominee details' });
  }
});

export default router;

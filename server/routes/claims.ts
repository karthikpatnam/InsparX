import { NextFunction, Request, Response, Router } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { authenticateJWT, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { ClaimRecord } from '../models/schemas.js';
import {
  assertValidTransition,
  buildClaimMetrics,
  calculateCoverageRemaining,
  ClaimError,
  computeManualTelemetryConfidence,
  computeServerClaimAmount,
  countRecentManualClaims,
  formatINR,
  generatePayoutReference,
  maskUpiId,
  requiresHumanReview,
} from '../services/claimService.js';
import { dataStore } from '../services/dataStore.js';
import {
  ALLOWED_EVIDENCE_MIMES,
  MAX_EVIDENCE_BYTES,
  MAX_EVIDENCE_PHOTOS,
  storeEvidenceFiles,
  verifyEvidenceWithAI,
} from '../services/evidenceService.js';
import { computeFraudScoreForClaim } from '../services/fraudService.js';
import { notifyUser } from '../services/notificationService.js';
import { runAutoCheckForUser } from '../services/parametricEngine.js';
import { createOrRefreshPolicyForUser } from '../services/riskEngine.js';
import { creditClaimPayoutToWallet } from '../services/walletService.js';
import { getWeatherForCity } from '../services/weatherService.js';

const router = Router();
router.use(authenticateJWT);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_EVIDENCE_BYTES,
    files: MAX_EVIDENCE_PHOTOS,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_EVIDENCE_MIMES.has(file.mimetype)) {
      cb(new Error('Only JPEG, PNG, and WebP photos are allowed (max 5 MB each).'));
      return;
    }
    cb(null, true);
  },
});

function handleOptionalEvidenceUpload(req: Request, res: Response, next: NextFunction): void {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }
  upload.array('photos', MAX_EVIDENCE_PHOTOS)(req, res, (err: unknown) => {
    if (err) {
      const message = err instanceof Error ? err.message : 'Invalid file upload.';
      res.status(400).json({ success: false, message });
      return;
    }
    next();
  });
}

const createClaimSchema = z
  .object({
    title: z.string().trim().min(1, 'Claim title/event description is required.').max(160),
    category: z.enum(['WEATHER', 'TRAFFIC', 'HEALTH', 'ACCIDENT']).default('WEATHER'),
    disruptionHours: z.coerce.number().min(0.5, 'Minimum disruption is 0.5 hours.').max(24).default(2),
    hospitalDays: z.coerce.number().int().min(0).max(10).optional(),
    triggerSource: z
      .literal('MANUAL', { message: 'Workers can only file MANUAL claims.' })
      .optional(),
  })
  .strict();

const payoutClaimSchema = z.object({
  payoutMethod: z.string().trim().min(1).max(100).optional(),
});

router.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const [claims, policy] = await Promise.all([
      dataStore.getClaimsByUserId(userId),
      dataStore.getPolicyByUserId(userId),
    ]);
    const metrics = buildClaimMetrics(claims, policy?.coverageLimit ?? 35000);

    res.json({
      success: true,
      ...metrics,
      history: claims,
    });
  } catch (error) {
    console.error('[Claims] GET error:', error);
    res.status(500).json({ success: false, message: 'Failed to load claims' });
  }
});

router.post('/', handleOptionalEvidenceUpload, async (req: AuthenticatedRequest, res) => {
  try {
    const parsedBody = createClaimSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Validation failed',
        issues: parsedBody.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const userId = req.user!.userId;
    const user = await dataStore.findUserById(userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    let policy = await dataStore.getPolicyByUserId(userId);
    if (!policy) {
      const created = await createOrRefreshPolicyForUser(user, 'Shield Plus', []);
      policy = await dataStore.upsertPolicy(created.policy);
    }

    if (policy.status === 'PAUSED' || policy.status === 'REVIEW') {
      res.status(409).json({
        success: false,
        message: `Claims cannot be filed while policy status is ${policy.status}.`,
      });
      return;
    }

    const body = parsedBody.data;
    const uploadedFiles = (req.files as Express.Multer.File[] | undefined) || [];
    const hasAccidentCashRider = policy.addons.includes('Accident & Hospital Cash');

    if (
      body.category === 'ACCIDENT' &&
      hasAccidentCashRider &&
      (body.hospitalDays ?? 0) > 0 &&
      uploadedFiles.length === 0
    ) {
      res.status(400).json({
        success: false,
        message: 'Accident & Hospital Cash claims require at least one supporting photo or document upload.',
      });
      return;
    }

    const [existingClaims, allClaims, allUsers] = await Promise.all([
      dataStore.getClaimsByUserId(userId),
      dataStore.getAllClaims(),
      dataStore.getAllUsers(),
    ]);

    if (countRecentManualClaims(existingClaims) >= 3) {
      res.status(400).json({
        success: false,
        message: 'Weekly limit reached: at most 3 manual claims are allowed per rolling 7 days.',
      });
      return;
    }

    const coverageRemaining = calculateCoverageRemaining(existingClaims, policy.coverageLimit);
    if (coverageRemaining <= 0) {
      res.status(409).json({
        success: false,
        message: 'Coverage limit exhausted for the current policy period.',
      });
      return;
    }

    const claimId = crypto.randomUUID();
    const now = new Date().toISOString();

    const { effectiveHours, computedAmount } = computeServerClaimAmount(user, policy, body.disruptionHours);
    const hospitalDays =
      body.category === 'ACCIDENT' && hasAccidentCashRider
        ? Math.min(10, Math.max(0, body.hospitalDays ?? 0))
        : 0;
    const hospitalCashBonus = hospitalDays * 500;
    const finalAmount = Math.min(computedAmount + hospitalCashBonus, coverageRemaining);

    const weather = await getWeatherForCity(user.city || 'Mumbai');
    const telemetry = computeManualTelemetryConfidence(body.category, user, weather);

    let evidencePhotos = undefined;
    let aiVerification = undefined;
    let adjustedConfidence = telemetry.confidence;
    let hasExifFlags = false;

    if (uploadedFiles.length > 0) {
      const stored = await storeEvidenceFiles(claimId, uploadedFiles, user.city || 'Mumbai', now);
      evidencePhotos = stored.photos;
      hasExifFlags = stored.photos.some((p) => p.flags.length > 0);
      aiVerification = await verifyEvidenceWithAI(
        stored.photos,
        stored.strippedBuffers,
        body.title,
        body.category
      );

      // Fold AI vision + EXIF flags into telemetryConfidence
      if (aiVerification.matchesClaim && !hasExifFlags) {
        adjustedConfidence = Math.min(98, adjustedConfidence + Math.round(aiVerification.severity * 1.2));
      } else if (!aiVerification.matchesClaim || hasExifFlags) {
        adjustedConfidence = Math.max(20, adjustedConfidence - (hasExifFlags ? 18 : 12));
      }
    }

    const fraudEval = computeFraudScoreForClaim({
      user,
      claimCategory: body.category,
      evidencePhashes: (evidencePhotos || []).map((p) => p.phash),
      allUserClaims: existingClaims,
      allClaims,
      allUsers,
      weather,
    });

    const reviewRequired =
      hasExifFlags ||
      fraudEval.forceHumanReview ||
      requiresHumanReview(body.category, adjustedConfidence, finalAmount, fraudEval.score);

    const iconMap: Record<ClaimRecord['category'], string> = {
      WEATHER: 'CloudRain',
      TRAFFIC: 'MapPin',
      HEALTH: 'AlertTriangle',
      ACCIDENT: 'Shield',
    };

    const newClaim: ClaimRecord = {
      id: claimId,
      userId,
      claimNumber: `CLM-${crypto.randomInt(100000, 1000000)}`,
      icon: iconMap[body.category],
      title: body.title,
      category: body.category,
      triggerSource: 'MANUAL',
      status: 'PENDING',
      detail: reviewRequired
        ? `Submitted (${adjustedConfidence}% telemetry, fraud ${fraudEval.score}/100) — queued for human review`
        : `Submitted for telemetry verification (${telemetry.reason})`,
      amountValue: finalAmount,
      amount: formatINR(finalAmount),
      disruptionHours: effectiveHours,
      telemetryConfidence: adjustedConfidence,
      reviewRequired,
      evidencePhotos,
      aiVerification,
      fraudScore: fraudEval.score,
      fraudSignals: fraudEval.signals,
      hospitalDays: hospitalDays > 0 ? hospitalDays : undefined,
      color: 'amber',
      createdAt: now,
      updatedAt: now,
    };

    await dataStore.createClaim(newClaim);
    await notifyUser(
      userId,
      'CLAIM',
      reviewRequired ? `Claim ${newClaim.claimNumber} Queued for Review` : `Claim ${newClaim.claimNumber} Submitted`,
      reviewRequired
        ? `${newClaim.title} (${newClaim.amount}) has been routed to the human review queue.`
        : `${newClaim.title} (${newClaim.amount}) submitted for telemetry verification.`
    );

    const claims = await dataStore.getClaimsByUserId(userId);
    res.status(201).json({
      success: true,
      claim: newClaim,
      ...buildClaimMetrics(claims, policy.coverageLimit),
      history: claims,
    });
  } catch (error) {
    console.error('[Claims] POST error:', error);
    res.status(500).json({ success: false, message: 'Failed to create claim' });
  }
});

router.post('/:id/process', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const [claim, policy, allClaims] = await Promise.all([
      dataStore.findClaimById(userId, req.params.id),
      dataStore.getPolicyByUserId(userId),
      dataStore.getClaimsByUserId(userId),
    ]);

    if (!claim) {
      res.status(404).json({ success: false, message: 'Claim not found' });
      return;
    }

    let nextStatus: ClaimRecord['status'];
    let detail: string;
    let color: ClaimRecord['color'];
    const hasExifFlags = Boolean(claim.evidencePhotos?.some((p) => p.flags.length > 0));
    const reviewRequired =
      Boolean(claim.reviewRequired) ||
      hasExifFlags ||
      requiresHumanReview(claim.category, claim.telemetryConfidence, claim.amountValue, claim.fraudScore || 0);

    if (claim.status === 'PENDING') {
      assertValidTransition(claim.status, 'PROCESSING', 'worker');
      nextStatus = 'PROCESSING';
      detail = reviewRequired
        ? `Telemetry ${claim.telemetryConfidence}% — routed to admin human review queue`
        : 'Running telemetry & weather cross-check';
      color = 'blue';
    } else if (claim.status === 'PROCESSING') {
      if (reviewRequired) {
        throw new ClaimError(
          409,
          'This claim requires human admin review and cannot be auto-approved.'
        );
      }

      if (claim.telemetryConfidence >= 80 && claim.amountValue <= 1500) {
        const remaining = calculateCoverageRemaining(allClaims, policy?.coverageLimit ?? 35000);
        if (claim.amountValue > remaining) {
          throw new ClaimError(409, 'Claim amount exceeds remaining policy coverage limit.');
        }
        assertValidTransition(claim.status, 'APPROVED', 'worker');
        nextStatus = 'APPROVED';
        detail = `Telemetry verified (${claim.telemetryConfidence}% confidence) — ready for payout`;
        color = 'green';
      } else {
        assertValidTransition(claim.status, 'REJECTED', 'worker');
        nextStatus = 'REJECTED';
        detail = `Insufficient telemetry corroboration (${claim.telemetryConfidence}% confidence)`;
        color = 'red';
      }
    } else {
      throw new ClaimError(409, `Cannot process claim in ${claim.status} status.`);
    }

    const updated = await dataStore.updateClaim(userId, claim.id, {
      status: nextStatus,
      detail,
      color,
      reviewRequired,
    });
    if (updated) {
      if (nextStatus === 'PROCESSING' && reviewRequired) {
        await notifyUser(
          userId,
          'CLAIM',
          `Claim ${updated.claimNumber} Escalated`,
          `${updated.title} (${updated.amount}) requires admin telemetry review.`
        );
      } else if (nextStatus === 'APPROVED') {
        await notifyUser(
          userId,
          'CLAIM',
          `Claim ${updated.claimNumber} Approved`,
          `${updated.title} (${updated.amount}) passed telemetry verification and is ready for UPI payout.`
        );
      } else if (nextStatus === 'REJECTED') {
        await notifyUser(
          userId,
          'CLAIM',
          `Claim ${updated.claimNumber} Rejected`,
          `${updated.title} could not be corroborated by live zone telemetry.`
        );
      }
    }
    const claims = await dataStore.getClaimsByUserId(userId);

    res.json({
      success: true,
      claim: updated,
      ...buildClaimMetrics(claims, policy?.coverageLimit ?? 35000),
      history: claims,
    });
  } catch (error) {
    if (error instanceof ClaimError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[Claims] process error:', error);
    res.status(500).json({ success: false, message: 'Failed to process claim' });
  }
});

router.post('/:id/payout', validateBody(payoutClaimSchema), async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const [claim, user, policy] = await Promise.all([
      dataStore.findClaimById(userId, req.params.id),
      dataStore.findUserById(userId),
      dataStore.getPolicyByUserId(userId),
    ]);

    if (!claim) {
      res.status(404).json({ success: false, message: 'Claim not found' });
      return;
    }
    if (user?.payoutsFrozen) {
      res.status(403).json({
        success: false,
        message: 'Payouts are currently frozen for this account pending risk review.',
      });
      return;
    }

    assertValidTransition(claim.status, 'PAID', 'worker');

    const body = req.body as z.infer<typeof payoutClaimSchema>;
    const maskedUpi = maskUpiId(user?.upiId);
    const payoutMethod =
      body.payoutMethod || (maskedUpi ? `UPI (${maskedUpi})` : 'UPI Instant Transfer');
    const payoutReference = generatePayoutReference('UPI-INSPX');
    const paidAt = new Date().toISOString();

    const updated = await dataStore.updateClaim(userId, claim.id, {
      status: 'PAID',
      detail: `Paid via ${payoutMethod} (${payoutReference})`,
      color: 'green',
      payoutMethod,
      payoutReference,
      paidAt,
    });

    if (updated && user) {
      const { deductedAmount } = await creditClaimPayoutToWallet(user, policy, updated);
      await notifyUser(
        userId,
        'PAYOUT',
        `UPI Payout Settled (${updated.amount})`,
        `${updated.title} settled via ${payoutMethod} (${payoutReference})${
          deductedAmount > 0 ? ` · ₹${deductedAmount} unpaid premium deducted.` : '.'
        }`
      );
    }

    const claims = await dataStore.getClaimsByUserId(userId);
    res.json({
      success: true,
      claim: updated,
      ...buildClaimMetrics(claims, policy?.coverageLimit ?? 35000),
      history: claims,
    });
  } catch (error) {
    if (error instanceof ClaimError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[Claims] payout error:', error);
    res.status(500).json({ success: false, message: 'Failed to disburse payout' });
  }
});

router.post('/auto-check', async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const result = await runAutoCheckForUser(userId);
    const [claims, policy] = await Promise.all([
      dataStore.getClaimsByUserId(userId),
      dataStore.getPolicyByUserId(userId),
    ]);

    res.json({
      success: true,
      weather: result.weather,
      triggers: result.triggers,
      createdClaims: result.createdClaims,
      skipped: result.skipped,
      ...buildClaimMetrics(claims, policy?.coverageLimit ?? 35000),
      history: claims,
    });
  } catch (error) {
    console.error('[Claims] auto-check error:', error);
    res.status(500).json({ success: false, message: 'Failed to check live parametric triggers' });
  }
});

export default router;

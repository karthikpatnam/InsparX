import mongoose, { Schema } from 'mongoose';

export interface BehavioralInputs {
  avgDailyTrips: number;
  nightShiftRatio: number; // 0 - 100 %
  safetyDrivingScore: number; // 0 - 100
  harshBrakingEvents: number; // weekly count
  zoneRiskLevel: 'Low' | 'Moderate' | 'High';
  weatherExposureHours: number; // daily hrs exposed outdoors
}

export interface TriggerFactor {
  id: number;
  icon: string;
  title: string;
  desc: string;
  progress: number;
  type: string;
  color: 'emerald' | 'blue' | 'amber' | 'error';
  impact: number;
}

export interface NomineeInfo {
  name: string;
  relation: string;
  phone: string;
}

export interface UserRecord {
  id: string;
  phone: string;
  email?: string;
  passwordHash?: string;
  role?: 'worker' | 'admin' | 'partner';
  authProvider?: 'otp' | 'email' | 'supabase';
  name: string;
  dob: string;
  gender: string;
  city: string;
  platform: string;
  workType: string;
  workingHours: number;
  dailyEarnings: number;
  upiId?: string;
  locationPermission: boolean;
  notificationOptIn: boolean;
  onboarded: boolean;
  behavioral: BehavioralInputs;
  nominee?: NomineeInfo;
  referralCode?: string;
  referredByUserId?: string;
  referralRewarded?: boolean;
  deviceFingerprint?: string;
  lastIp?: string;
  payoutsFrozen?: boolean;
  payoutsFrozenReason?: string;
  leaderboardOptIn?: boolean;
  partnerId?: string;
  safetyStreakWeeks?: number;
  safetyBadges?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PremiumHistoryEntry {
  date: string;
  amount: number;
  status: 'Paid' | 'Active' | 'Adjusted';
  reasoning: string;
  riskTier: string;
}

export interface AutoPayMandate {
  id: string;
  upiId: string;
  status: 'ACTIVE' | 'PAUSED' | 'REVOKED';
  maxAmount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyRecord {
  id: string;
  userId: string;
  policyNumber: string;
  tier: 'Essential' | 'Shield Plus' | 'Sanctuary Pro';
  status: 'ACTIVE' | 'PAUSED' | 'REVIEW';
  billingMode?: 'weekly' | 'hourly';
  hourlyRate?: number;
  basePremium: number;
  dynamicPremium: number;
  coverageLimit: number;
  addons: string[];
  riskScore: number;
  riskTier: 'Low' | 'Moderate' | 'Elevated' | 'High';
  safetyIndex: number;
  safetyDiscount?: number;
  deductUnpaidFromPayout?: boolean;
  unpaidPremiumBalance?: number;
  lastBilledWeekKey?: string;
  autoPayMandate?: AutoPayMandate;
  premiumReasoning: string;
  aiAnalysis?: {
    recommendedPremium: number;
    adjustmentReason: string;
    riskAnalysis: string;
    coverageSuggestions: string[];
    source: 'gemini' | 'heuristic';
    updatedAt: string;
  };
  premiumHistory: PremiumHistoryEntry[];
  updatedAt: string;
}

export type ClaimStatus = 'PENDING' | 'PROCESSING' | 'APPROVED' | 'PAID' | 'REJECTED';

export interface TriggerEvidence {
  trigger: string;
  metric: string;
  observedValue: number;
  threshold: number;
  unit: string;
  city: string;
  source: string;
  observedAt: string;
}

export interface EvidencePhotoRecord {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  phash: string;
  exifTimestamp?: string;
  exifLat?: number;
  exifLon?: number;
  flags: string[];
}

export interface AiVerificationResult {
  matchesClaim: boolean;
  hazardType: string;
  severity: number;
  reasons: string[];
  source: 'gemini' | 'heuristic';
  checkedAt: string;
}

export interface FraudSignal {
  code: string;
  label: string;
  weight: number;
  detail: string;
}

export interface ClaimRecord {
  id: string;
  userId: string;
  claimNumber: string;
  icon: string;
  title: string;
  category: 'WEATHER' | 'TRAFFIC' | 'HEALTH' | 'ACCIDENT';
  triggerSource: 'ZERO_TOUCH' | 'MANUAL';
  status: ClaimStatus;
  detail: string;
  amountValue: number;
  amount: string;
  disruptionHours: number;
  telemetryConfidence: number;
  reviewRequired?: boolean;
  triggerKey?: string;
  triggerEvidence?: TriggerEvidence;
  evidencePhotos?: EvidencePhotoRecord[];
  aiVerification?: AiVerificationResult;
  fraudScore?: number;
  fraudSignals?: FraudSignal[];
  hospitalDays?: number;
  ruleVersionId?: string;
  ruleSnapshot?: {
    version: number;
    threshold: number;
    lostHours: number;
  };
  color: 'green' | 'blue' | 'amber' | 'red';
  payoutReference?: string;
  payoutMethod?: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
}

export type NotificationType = 'CLAIM' | 'PAYOUT' | 'WEATHER' | 'POLICY' | 'SYSTEM';

export interface NotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string;
  actorEmail?: string;
  action: string;
  targetType: string;
  targetId?: string;
  summary: string;
  meta?: Record<string, unknown>;
  createdAt: string;
}

export interface ShiftSessionRecord {
  id: string;
  userId: string;
  city: string;
  startTime: string;
  endTime?: string;
  status: 'ACTIVE' | 'ENDED' | 'AUTO_ENDED';
  minutes: number;
  billedAmount?: number;
  createdAt: string;
  updatedAt: string;
}

export type WalletEntryType = 'PREMIUM_DEBIT' | 'PAYOUT_CREDIT' | 'REFUND' | 'REFERRAL_BONUS';

export interface WalletEntryRecord {
  id: string;
  userId: string;
  type: WalletEntryType;
  amount: number; // Negative for PREMIUM_DEBIT, positive for credits
  balanceAfter: number;
  description: string;
  referenceId?: string;
  createdAt: string;
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  createdAt: string;
}

export interface ForecastAlertLogRecord {
  id: string;
  userId: string;
  triggerId: string;
  istDate: string;
  probability: number;
  createdAt: string;
}

export interface VersionedTriggerRule {
  id: 'HEAVY_RAIN' | 'STORM' | 'HEATWAVE' | 'SEVERE_AQI';
  name: string;
  category: 'WEATHER' | 'HEALTH';
  metric: string;
  baseThreshold: number;
  monsoonRiderThreshold?: number;
  unit: string;
  baseLostHours: number;
  monsoonRiderExtraHours?: number;
  minimumTier: 'Essential' | 'Shield Plus' | 'Sanctuary Pro';
  activeHoursStart: number; // 0-23 IST
  activeHoursEnd: number; // 0-23 IST
  icon: string;
}

export interface TriggerRuleVersionRecord {
  id: string;
  version: number;
  rules: VersionedTriggerRule[];
  activeFrom: string;
  createdBy: string;
  createdByEmail?: string;
  reason: string;
  createdAt: string;
}

export interface TriggerFireLogRecord {
  id: string;
  triggerId: string;
  triggerName: string;
  city: string;
  metric: string;
  observedValue: number;
  threshold: number;
  unit: string;
  dataSource: string;
  firedAt: string;
  workersPaid: number;
  ruleVersion: number;
}

export interface PartnerBatchRecord {
  id: string;
  partnerUserId: string;
  totalRiders: number;
  totalPremiumPaid: number;
  riderUserIds: string[];
  createdAt: string;
}

export interface AssistantToolLogRecord {
  id: string;
  userId: string;
  toolName: string;
  args: Record<string, unknown>;
  resultSummary: string;
  createdAt: string;
}

const BehavioralSchema = new Schema<BehavioralInputs>(
  {
    avgDailyTrips: { type: Number, default: 18 },
    nightShiftRatio: { type: Number, default: 20 },
    safetyDrivingScore: { type: Number, default: 86 },
    harshBrakingEvents: { type: Number, default: 2 },
    zoneRiskLevel: { type: String, enum: ['Low', 'Moderate', 'High'], default: 'Moderate' },
    weatherExposureHours: { type: Number, default: 6 },
  },
  { _id: false }
);

const UserSchema = new Schema<UserRecord>(
  {
    id: { type: String, required: true, unique: true, index: true },
    phone: { type: String, default: '', index: true },
    email: { type: String, default: undefined, index: true },
    passwordHash: { type: String, default: undefined },
    role: { type: String, enum: ['worker', 'admin', 'partner'], default: 'worker' },
    authProvider: { type: String, enum: ['otp', 'email', 'supabase'], default: 'otp' },
    name: { type: String, default: '' },
    dob: { type: String, default: '' },
    gender: { type: String, default: '' },
    city: { type: String, default: '' },
    platform: { type: String, default: '' },
    workType: { type: String, default: '' },
    workingHours: { type: Number, default: 8 },
    dailyEarnings: { type: Number, default: 800 },
    upiId: { type: String, default: undefined },
    locationPermission: { type: Boolean, default: false },
    notificationOptIn: { type: Boolean, default: false },
    onboarded: { type: Boolean, default: false },
    behavioral: { type: BehavioralSchema, default: () => ({}) },
    nominee: { type: Schema.Types.Mixed, default: undefined },
    referralCode: { type: String, default: undefined, index: true },
    referredByUserId: { type: String, default: undefined },
    referralRewarded: { type: Boolean, default: false },
    deviceFingerprint: { type: String, default: undefined },
    lastIp: { type: String, default: undefined },
    payoutsFrozen: { type: Boolean, default: false },
    payoutsFrozenReason: { type: String, default: undefined },
    leaderboardOptIn: { type: Boolean, default: false },
    partnerId: { type: String, default: undefined, index: true },
    safetyStreakWeeks: { type: Number, default: 0 },
    safetyBadges: { type: [String], default: [] },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

const PremiumHistorySchema = new Schema<PremiumHistoryEntry>(
  {
    date: { type: String, required: true },
    amount: { type: Number, required: true },
    status: { type: String, enum: ['Paid', 'Active', 'Adjusted'], required: true },
    reasoning: { type: String, required: true },
    riskTier: { type: String, required: true },
  },
  { _id: false }
);

const PolicySchema = new Schema<PolicyRecord>(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    policyNumber: { type: String, required: true },
    tier: { type: String, enum: ['Essential', 'Shield Plus', 'Sanctuary Pro'], default: 'Shield Plus' },
    status: { type: String, enum: ['ACTIVE', 'PAUSED', 'REVIEW'], default: 'ACTIVE' },
    billingMode: { type: String, enum: ['weekly', 'hourly'], default: 'weekly' },
    hourlyRate: { type: Number, default: 1.6 },
    basePremium: { type: Number, required: true },
    dynamicPremium: { type: Number, required: true },
    coverageLimit: { type: Number, required: true },
    addons: { type: [String], default: [] },
    riskScore: { type: Number, required: true },
    riskTier: { type: String, enum: ['Low', 'Moderate', 'Elevated', 'High'], default: 'Low' },
    safetyIndex: { type: Number, required: true },
    safetyDiscount: { type: Number, default: 0 },
    deductUnpaidFromPayout: { type: Boolean, default: false },
    unpaidPremiumBalance: { type: Number, default: 0 },
    lastBilledWeekKey: { type: String, default: undefined },
    autoPayMandate: { type: Schema.Types.Mixed, default: undefined },
    premiumReasoning: { type: String, required: true },
    aiAnalysis: { type: Schema.Types.Mixed },
    premiumHistory: { type: [PremiumHistorySchema], default: [] },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

const TriggerEvidenceSchema = new Schema<TriggerEvidence>(
  {
    trigger: { type: String, required: true },
    metric: { type: String, required: true },
    observedValue: { type: Number, required: true },
    threshold: { type: Number, required: true },
    unit: { type: String, required: true },
    city: { type: String, required: true },
    source: { type: String, required: true },
    observedAt: { type: String, required: true },
  },
  { _id: false }
);

const ClaimSchema = new Schema<ClaimRecord>(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    claimNumber: { type: String, required: true },
    icon: { type: String, required: true },
    title: { type: String, required: true },
    category: { type: String, enum: ['WEATHER', 'TRAFFIC', 'HEALTH', 'ACCIDENT'], required: true },
    triggerSource: { type: String, enum: ['ZERO_TOUCH', 'MANUAL'], required: true },
    status: { type: String, enum: ['PENDING', 'PROCESSING', 'APPROVED', 'PAID', 'REJECTED'], required: true },
    detail: { type: String, required: true },
    amountValue: { type: Number, required: true },
    amount: { type: String, required: true },
    disruptionHours: { type: Number, default: 2 },
    telemetryConfidence: { type: Number, default: 95 },
    reviewRequired: { type: Boolean, default: false },
    triggerKey: { type: String, default: undefined },
    triggerEvidence: { type: TriggerEvidenceSchema, default: undefined },
    evidencePhotos: { type: Schema.Types.Mixed, default: undefined },
    aiVerification: { type: Schema.Types.Mixed, default: undefined },
    fraudScore: { type: Number, default: 0 },
    fraudSignals: { type: Schema.Types.Mixed, default: undefined },
    hospitalDays: { type: Number, default: undefined },
    ruleVersionId: { type: String, default: undefined },
    ruleSnapshot: { type: Schema.Types.Mixed, default: undefined },
    color: { type: String, enum: ['green', 'blue', 'amber', 'red'], required: true },
    payoutReference: { type: String },
    payoutMethod: { type: String },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
    paidAt: { type: String },
  },
  { versionKey: false }
);

ClaimSchema.index(
  { userId: 1, triggerKey: 1 },
  { unique: true, partialFilterExpression: { triggerKey: { $type: 'string' } } }
);

const NotificationSchema = new Schema<NotificationRecord>(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    type: { type: String, enum: ['CLAIM', 'PAYOUT', 'WEATHER', 'POLICY', 'SYSTEM'], required: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    read: { type: Boolean, default: false },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const AuditLogSchema = new Schema<AuditLogRecord>(
  {
    id: { type: String, required: true, unique: true },
    actorUserId: { type: String, required: true },
    actorEmail: { type: String },
    action: { type: String, required: true },
    targetType: { type: String, required: true },
    targetId: { type: String },
    summary: { type: String, required: true },
    meta: { type: Schema.Types.Mixed },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const ShiftSessionSchema = new Schema<ShiftSessionRecord>(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    city: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String },
    status: { type: String, enum: ['ACTIVE', 'ENDED', 'AUTO_ENDED'], required: true },
    minutes: { type: Number, default: 0 },
    billedAmount: { type: Number },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

const WalletEntrySchema = new Schema<WalletEntryRecord>(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    type: { type: String, enum: ['PREMIUM_DEBIT', 'PAYOUT_CREDIT', 'REFUND', 'REFERRAL_BONUS'], required: true },
    amount: { type: Number, required: true },
    balanceAfter: { type: Number, required: true },
    description: { type: String, required: true },
    referenceId: { type: String },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const PushSubscriptionSchema = new Schema<PushSubscriptionRecord>(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    endpoint: { type: String, required: true },
    keys: { type: Schema.Types.Mixed, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const ForecastAlertLogSchema = new Schema<ForecastAlertLogRecord>(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    triggerId: { type: String, required: true },
    istDate: { type: String, required: true },
    probability: { type: Number, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const TriggerRuleVersionSchema = new Schema<TriggerRuleVersionRecord>(
  {
    id: { type: String, required: true, unique: true },
    version: { type: Number, required: true },
    rules: { type: Schema.Types.Mixed, required: true },
    activeFrom: { type: String, required: true },
    createdBy: { type: String, required: true },
    createdByEmail: { type: String },
    reason: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const TriggerFireLogSchema = new Schema<TriggerFireLogRecord>(
  {
    id: { type: String, required: true, unique: true },
    triggerId: { type: String, required: true },
    triggerName: { type: String, required: true },
    city: { type: String, required: true },
    metric: { type: String, required: true },
    observedValue: { type: Number, required: true },
    threshold: { type: Number, required: true },
    unit: { type: String, required: true },
    dataSource: { type: String, required: true },
    firedAt: { type: String, required: true },
    workersPaid: { type: Number, required: true },
    ruleVersion: { type: Number, required: true },
  },
  { versionKey: false }
);

const PartnerBatchSchema = new Schema<PartnerBatchRecord>(
  {
    id: { type: String, required: true, unique: true },
    partnerUserId: { type: String, required: true, index: true },
    totalRiders: { type: Number, required: true },
    totalPremiumPaid: { type: Number, required: true },
    riderUserIds: { type: [String], default: [] },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const AssistantToolLogSchema = new Schema<AssistantToolLogRecord>(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    toolName: { type: String, required: true },
    args: { type: Schema.Types.Mixed },
    resultSummary: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

export const UserModel =
  (mongoose.models.User as mongoose.Model<UserRecord>) || mongoose.model<UserRecord>('User', UserSchema);
export const PolicyModel =
  (mongoose.models.Policy as mongoose.Model<PolicyRecord>) || mongoose.model<PolicyRecord>('Policy', PolicySchema);
export const ClaimModel =
  (mongoose.models.Claim as mongoose.Model<ClaimRecord>) || mongoose.model<ClaimRecord>('Claim', ClaimSchema);
export const NotificationModel =
  (mongoose.models.Notification as mongoose.Model<NotificationRecord>) ||
  mongoose.model<NotificationRecord>('Notification', NotificationSchema);
export const AuditLogModel =
  (mongoose.models.AuditLog as mongoose.Model<AuditLogRecord>) ||
  mongoose.model<AuditLogRecord>('AuditLog', AuditLogSchema);
export const ShiftSessionModel =
  (mongoose.models.ShiftSession as mongoose.Model<ShiftSessionRecord>) ||
  mongoose.model<ShiftSessionRecord>('ShiftSession', ShiftSessionSchema);
export const WalletEntryModel =
  (mongoose.models.WalletEntry as mongoose.Model<WalletEntryRecord>) ||
  mongoose.model<WalletEntryRecord>('WalletEntry', WalletEntrySchema);
export const PushSubscriptionModel =
  (mongoose.models.PushSubscription as mongoose.Model<PushSubscriptionRecord>) ||
  mongoose.model<PushSubscriptionRecord>('PushSubscription', PushSubscriptionSchema);
export const ForecastAlertLogModel =
  (mongoose.models.ForecastAlertLog as mongoose.Model<ForecastAlertLogRecord>) ||
  mongoose.model<ForecastAlertLogRecord>('ForecastAlertLog', ForecastAlertLogSchema);
export const TriggerRuleVersionModel =
  (mongoose.models.TriggerRuleVersion as mongoose.Model<TriggerRuleVersionRecord>) ||
  mongoose.model<TriggerRuleVersionRecord>('TriggerRuleVersion', TriggerRuleVersionSchema);
export const TriggerFireLogModel =
  (mongoose.models.TriggerFireLog as mongoose.Model<TriggerFireLogRecord>) ||
  mongoose.model<TriggerFireLogRecord>('TriggerFireLog', TriggerFireLogSchema);
export const PartnerBatchModel =
  (mongoose.models.PartnerBatch as mongoose.Model<PartnerBatchRecord>) ||
  mongoose.model<PartnerBatchRecord>('PartnerBatch', PartnerBatchSchema);
export const AssistantToolLogModel =
  (mongoose.models.AssistantToolLog as mongoose.Model<AssistantToolLogRecord>) ||
  mongoose.model<AssistantToolLogRecord>('AssistantToolLog', AssistantToolLogSchema);

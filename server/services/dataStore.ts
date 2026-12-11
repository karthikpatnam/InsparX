import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import {
  getSupabaseClient,
  isMongoConnected,
  isSupabaseConnected,
  isSupabaseV2Connected,
  isSupabaseV3Connected,
} from '../config/db.js';
import {
  AssistantToolLogModel,
  AssistantToolLogRecord,
  AuditLogModel,
  AuditLogRecord,
  BehavioralInputs,
  ClaimModel,
  ClaimRecord,
  ForecastAlertLogModel,
  ForecastAlertLogRecord,
  NotificationModel,
  NotificationRecord,
  PartnerBatchModel,
  PartnerBatchRecord,
  PolicyModel,
  PolicyRecord,
  PushSubscriptionModel,
  PushSubscriptionRecord,
  ShiftSessionModel,
  ShiftSessionRecord,
  TriggerEvidence,
  TriggerFireLogModel,
  TriggerFireLogRecord,
  TriggerRuleVersionModel,
  TriggerRuleVersionRecord,
  UserModel,
  UserRecord,
  WalletEntryModel,
  WalletEntryRecord,
} from '../models/schemas.js';

interface LocalDatabaseShape {
  users: UserRecord[];
  policies: PolicyRecord[];
  claims: ClaimRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
  shifts: ShiftSessionRecord[];
  walletEntries: WalletEntryRecord[];
  pushSubscriptions: PushSubscriptionRecord[];
  forecastAlertLogs: ForecastAlertLogRecord[];
  triggerRuleVersions: TriggerRuleVersionRecord[];
  triggerFireLogs: TriggerFireLogRecord[];
  partnerBatches: PartnerBatchRecord[];
  assistantToolLogs: AssistantToolLogRecord[];
}

const memoryStore: LocalDatabaseShape = {
  users: [],
  policies: [],
  claims: [],
  notifications: [],
  auditLogs: [],
  shifts: [],
  walletEntries: [],
  pushSubscriptions: [],
  forecastAlertLogs: [],
  triggerRuleVersions: [],
  triggerFireLogs: [],
  partnerBatches: [],
  assistantToolLogs: [],
};

let initializedForDir: string | null = null;

function getDataDir(): string {
  const configured = process.env.INSPARX_DATA_DIR?.trim();
  if (configured) return path.resolve(configured);
  if (process.env.VERCEL) return path.join(os.tmpdir(), 'insparx-data');
  return path.join(process.cwd(), 'data');
}

function getStorePath(): string {
  return path.join(getDataDir(), 'store.json');
}

export function resetLocalStoreCache(): void {
  initializedForDir = null;
  memoryStore.users = [];
  memoryStore.policies = [];
  memoryStore.claims = [];
  memoryStore.notifications = [];
  memoryStore.auditLogs = [];
  memoryStore.shifts = [];
  memoryStore.walletEntries = [];
  memoryStore.pushSubscriptions = [];
  memoryStore.forecastAlertLogs = [];
  memoryStore.triggerRuleVersions = [];
  memoryStore.triggerFireLogs = [];
  memoryStore.partnerBatches = [];
  memoryStore.assistantToolLogs = [];
}

function loadLocalStore(): void {
  const dataDir = getDataDir();
  if (initializedForDir === dataDir) return;
  initializedForDir = dataDir;
  memoryStore.users = [];
  memoryStore.policies = [];
  memoryStore.claims = [];
  memoryStore.notifications = [];
  memoryStore.auditLogs = [];
  memoryStore.shifts = [];
  memoryStore.walletEntries = [];
  memoryStore.pushSubscriptions = [];
  memoryStore.forecastAlertLogs = [];
  memoryStore.triggerRuleVersions = [];
  memoryStore.triggerFireLogs = [];
  memoryStore.partnerBatches = [];
  memoryStore.assistantToolLogs = [];

  const storePath = getStorePath();
  try {
    if (fs.existsSync(storePath)) {
      const raw = fs.readFileSync(storePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<LocalDatabaseShape>;
      memoryStore.users = parsed.users || [];
      memoryStore.policies = parsed.policies || [];
      memoryStore.claims = parsed.claims || [];
      memoryStore.notifications = parsed.notifications || [];
      memoryStore.auditLogs = parsed.auditLogs || [];
      memoryStore.shifts = parsed.shifts || [];
      memoryStore.walletEntries = parsed.walletEntries || [];
      memoryStore.pushSubscriptions = parsed.pushSubscriptions || [];
      memoryStore.forecastAlertLogs = parsed.forecastAlertLogs || [];
      memoryStore.triggerRuleVersions = parsed.triggerRuleVersions || [];
      memoryStore.triggerFireLogs = parsed.triggerFireLogs || [];
      memoryStore.partnerBatches = parsed.partnerBatches || [];
      memoryStore.assistantToolLogs = parsed.assistantToolLogs || [];
    }
  } catch (err) {
    console.warn('[Store] Failed to load local JSON store, starting fresh:', (err as Error).message);
  }
}

function persistLocalStore(): void {
  const dataDir = getDataDir();
  const storePath = getStorePath();
  const tmpPath = `${storePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(tmpPath, JSON.stringify(memoryStore, null, 2), 'utf-8');
    fs.renameSync(tmpPath, storePath);
  } catch (err) {
    console.warn('[Store] Could not write local JSON store:', (err as Error).message);
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup errors
    }
  }
}

interface SupabaseUserRow {
  id: string;
  phone: string | null;
  email: string | null;
  password_hash: string | null;
  role: 'worker' | 'admin' | 'partner' | null;
  auth_provider: 'otp' | 'email' | 'supabase' | null;
  name: string | null;
  dob: string | null;
  gender: string | null;
  city: string | null;
  platform: string | null;
  work_type: string | null;
  working_hours: number | null;
  daily_earnings: number | null;
  upi_id?: string | null;
  location_permission: boolean | null;
  notification_opt_in: boolean | null;
  onboarded: boolean | null;
  behavioral: BehavioralInputs | null;
  nominee?: UserRecord['nominee'] | null;
  referral_code?: string | null;
  referred_by_user_id?: string | null;
  referral_rewarded?: boolean | null;
  device_fingerprint?: string | null;
  last_ip?: string | null;
  payouts_frozen?: boolean | null;
  payouts_frozen_reason?: string | null;
  leaderboard_opt_in?: boolean | null;
  partner_id?: string | null;
  safety_streak_weeks?: number | null;
  safety_badges?: string[] | null;
  created_at: string;
  updated_at: string;
}

function mapRowToUser(row: SupabaseUserRow): UserRecord {
  return {
    id: row.id,
    phone: row.phone ?? '',
    email: row.email ?? undefined,
    passwordHash: row.password_hash ?? undefined,
    role: row.role || 'worker',
    authProvider: row.auth_provider || 'otp',
    name: row.name ?? '',
    dob: row.dob ?? '',
    gender: row.gender ?? '',
    city: row.city ?? '',
    platform: row.platform ?? '',
    workType: row.work_type ?? '',
    workingHours: Number(row.working_hours ?? 8),
    dailyEarnings: Number(row.daily_earnings ?? 800),
    upiId: row.upi_id ?? undefined,
    locationPermission: Boolean(row.location_permission),
    notificationOptIn: Boolean(row.notification_opt_in),
    onboarded: Boolean(row.onboarded),
    behavioral: row.behavioral || { ...DEFAULT_BEHAVIORAL_INPUTS },
    nominee: row.nominee ?? undefined,
    referralCode: row.referral_code ?? undefined,
    referredByUserId: row.referred_by_user_id ?? undefined,
    referralRewarded: Boolean(row.referral_rewarded),
    deviceFingerprint: row.device_fingerprint ?? undefined,
    lastIp: row.last_ip ?? undefined,
    payoutsFrozen: Boolean(row.payouts_frozen),
    payoutsFrozenReason: row.payouts_frozen_reason ?? undefined,
    leaderboardOptIn: Boolean(row.leaderboard_opt_in),
    partnerId: row.partner_id ?? undefined,
    safetyStreakWeeks: Number(row.safety_streak_weeks ?? 0),
    safetyBadges: row.safety_badges || [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapUserToRow(user: UserRecord, includeV2: boolean, includeV3 = isSupabaseV3Connected()) {
  const base = {
    id: user.id,
    phone: user.phone || null,
    email: user.email || null,
    password_hash: user.passwordHash || null,
    role: user.role || 'worker',
    auth_provider: user.authProvider || 'otp',
    name: user.name,
    dob: user.dob,
    gender: user.gender,
    city: user.city,
    platform: user.platform,
    work_type: user.workType,
    working_hours: user.workingHours,
    daily_earnings: user.dailyEarnings,
    location_permission: user.locationPermission,
    notification_opt_in: user.notificationOptIn,
    onboarded: user.onboarded,
    behavioral: user.behavioral,
    created_at: user.createdAt,
    updated_at: user.updatedAt,
  };
  if (includeV3) {
    return {
      ...base,
      upi_id: user.upiId || null,
      nominee: user.nominee || null,
      referral_code: user.referralCode || null,
      referred_by_user_id: user.referredByUserId || null,
      referral_rewarded: Boolean(user.referralRewarded),
      device_fingerprint: user.deviceFingerprint || null,
      last_ip: user.lastIp || null,
      payouts_frozen: Boolean(user.payoutsFrozen),
      payouts_frozen_reason: user.payoutsFrozenReason || null,
      leaderboard_opt_in: Boolean(user.leaderboardOptIn),
      partner_id: user.partnerId || null,
      safety_streak_weeks: user.safetyStreakWeeks ?? 0,
      safety_badges: user.safetyBadges || [],
    };
  }
  if (includeV2) {
    return { ...base, upi_id: user.upiId || null };
  }
  return base;
}

interface SupabasePolicyRow {
  id: string;
  user_id: string;
  policy_number: string;
  tier: PolicyRecord['tier'];
  status: PolicyRecord['status'];
  billing_mode?: 'weekly' | 'hourly' | null;
  hourly_rate?: number | null;
  base_premium: number;
  dynamic_premium: number;
  coverage_limit: number;
  addons: string[] | null;
  risk_score: number;
  risk_tier: PolicyRecord['riskTier'];
  safety_index: number;
  safety_discount?: number | null;
  deduct_unpaid_from_payout?: boolean | null;
  unpaid_premium_balance?: number | null;
  last_billed_week_key?: string | null;
  auto_pay_mandate?: PolicyRecord['autoPayMandate'] | null;
  premium_reasoning: string;
  ai_analysis: PolicyRecord['aiAnalysis'] | null;
  premium_history: PolicyRecord['premiumHistory'] | null;
  updated_at: string;
}

function mapRowToPolicy(row: SupabasePolicyRow): PolicyRecord {
  return {
    id: row.id,
    userId: row.user_id,
    policyNumber: row.policy_number,
    tier: row.tier,
    status: row.status,
    billingMode: row.billing_mode || 'weekly',
    hourlyRate: row.hourly_rate !== undefined && row.hourly_rate !== null ? Number(row.hourly_rate) : undefined,
    basePremium: Number(row.base_premium),
    dynamicPremium: Number(row.dynamic_premium),
    coverageLimit: Number(row.coverage_limit),
    addons: row.addons || [],
    riskScore: Number(row.risk_score),
    riskTier: row.risk_tier,
    safetyIndex: Number(row.safety_index),
    safetyDiscount: row.safety_discount !== undefined && row.safety_discount !== null ? Number(row.safety_discount) : 0,
    deductUnpaidFromPayout: Boolean(row.deduct_unpaid_from_payout),
    unpaidPremiumBalance: Number(row.unpaid_premium_balance ?? 0),
    lastBilledWeekKey: row.last_billed_week_key ?? undefined,
    autoPayMandate: row.auto_pay_mandate ?? undefined,
    premiumReasoning: row.premium_reasoning,
    aiAnalysis: row.ai_analysis || undefined,
    premiumHistory: row.premium_history || [],
    updatedAt: row.updated_at,
  };
}

function mapPolicyToRow(policy: PolicyRecord, includeV3 = isSupabaseV3Connected()) {
  const base = {
    id: policy.id,
    user_id: policy.userId,
    policy_number: policy.policyNumber,
    tier: policy.tier,
    status: policy.status,
    base_premium: policy.basePremium,
    dynamic_premium: policy.dynamicPremium,
    coverage_limit: policy.coverageLimit,
    addons: policy.addons,
    risk_score: policy.riskScore,
    risk_tier: policy.riskTier,
    safety_index: policy.safetyIndex,
    premium_reasoning: policy.premiumReasoning,
    ai_analysis: policy.aiAnalysis || null,
    premium_history: policy.premiumHistory,
    updated_at: policy.updatedAt,
  };
  if (includeV3) {
    return {
      ...base,
      billing_mode: policy.billingMode || 'weekly',
      hourly_rate: policy.hourlyRate ?? 1.6,
      safety_discount: policy.safetyDiscount ?? 0,
      deduct_unpaid_from_payout: Boolean(policy.deductUnpaidFromPayout),
      unpaid_premium_balance: policy.unpaidPremiumBalance ?? 0,
      last_billed_week_key: policy.lastBilledWeekKey || null,
      auto_pay_mandate: policy.autoPayMandate || null,
    };
  }
  return base;
}

interface SupabaseClaimRow {
  id: string;
  user_id: string;
  claim_number: string;
  icon: string;
  title: string;
  category: ClaimRecord['category'];
  trigger_source: ClaimRecord['triggerSource'];
  status: ClaimRecord['status'];
  detail: string;
  amount_value: number;
  amount: string;
  disruption_hours: number;
  telemetry_confidence: number;
  review_required?: boolean | null;
  trigger_key?: string | null;
  trigger_evidence?: TriggerEvidence | null;
  evidence_photos?: ClaimRecord['evidencePhotos'] | null;
  ai_verification?: ClaimRecord['aiVerification'] | null;
  fraud_score?: number | null;
  fraud_signals?: ClaimRecord['fraudSignals'] | null;
  hospital_days?: number | null;
  rule_version_id?: string | null;
  rule_snapshot?: ClaimRecord['ruleSnapshot'] | null;
  color: ClaimRecord['color'];
  payout_reference: string | null;
  payout_method: string | null;
  created_at: string;
  updated_at: string;
  paid_at: string | null;
}

function mapRowToClaim(row: SupabaseClaimRow): ClaimRecord {
  return {
    id: row.id,
    userId: row.user_id,
    claimNumber: row.claim_number,
    icon: row.icon,
    title: row.title,
    category: row.category,
    triggerSource: row.trigger_source,
    status: row.status,
    detail: row.detail,
    amountValue: Number(row.amount_value),
    amount: row.amount,
    disruptionHours: Number(row.disruption_hours),
    telemetryConfidence: Number(row.telemetry_confidence),
    reviewRequired: Boolean(row.review_required),
    triggerKey: row.trigger_key || undefined,
    triggerEvidence: row.trigger_evidence || undefined,
    evidencePhotos: row.evidence_photos || undefined,
    aiVerification: row.ai_verification || undefined,
    fraudScore: row.fraud_score !== undefined && row.fraud_score !== null ? Number(row.fraud_score) : undefined,
    fraudSignals: row.fraud_signals || undefined,
    hospitalDays: row.hospital_days !== undefined && row.hospital_days !== null ? Number(row.hospital_days) : undefined,
    ruleVersionId: row.rule_version_id || undefined,
    ruleSnapshot: row.rule_snapshot || undefined,
    color: row.color,
    payoutReference: row.payout_reference || undefined,
    payoutMethod: row.payout_method || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    paidAt: row.paid_at || undefined,
  };
}

function mapClaimToRow(claim: ClaimRecord, includeV2: boolean, includeV3 = isSupabaseV3Connected()) {
  const base = {
    id: claim.id,
    user_id: claim.userId,
    claim_number: claim.claimNumber,
    icon: claim.icon,
    title: claim.title,
    category: claim.category,
    trigger_source: claim.triggerSource,
    status: claim.status,
    detail: claim.detail,
    amount_value: claim.amountValue,
    amount: claim.amount,
    disruption_hours: claim.disruptionHours,
    telemetry_confidence: claim.telemetryConfidence,
    color: claim.color,
    payout_reference: claim.payoutReference || null,
    payout_method: claim.payoutMethod || null,
    created_at: claim.createdAt,
    updated_at: claim.updatedAt,
    paid_at: claim.paidAt || null,
  };
  if (includeV3) {
    return {
      ...base,
      review_required: Boolean(claim.reviewRequired),
      trigger_key: claim.triggerKey || null,
      trigger_evidence: claim.triggerEvidence || null,
      evidence_photos: claim.evidencePhotos || null,
      ai_verification: claim.aiVerification || null,
      fraud_score: claim.fraudScore ?? 0,
      fraud_signals: claim.fraudSignals || null,
      hospital_days: claim.hospitalDays ?? null,
      rule_version_id: claim.ruleVersionId || null,
      rule_snapshot: claim.ruleSnapshot || null,
    };
  }
  if (includeV2) {
    return {
      ...base,
      review_required: Boolean(claim.reviewRequired),
      trigger_key: claim.triggerKey || null,
      trigger_evidence: claim.triggerEvidence || null,
    };
  }
  return base;
}

interface SupabaseNotificationRow {
  id: string;
  user_id: string;
  type: NotificationRecord['type'];
  title: string;
  body: string;
  read: boolean;
  created_at: string;
}

function mapRowToNotification(row: SupabaseNotificationRow): NotificationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    title: row.title,
    body: row.body,
    read: Boolean(row.read),
    createdAt: row.created_at,
  };
}

interface SupabaseAuditLogRow {
  id: string;
  actor_user_id: string;
  actor_email: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  summary: string;
  meta: Record<string, unknown> | null;
  created_at: string;
}

function mapRowToAuditLog(row: SupabaseAuditLogRow): AuditLogRecord {
  return {
    id: row.id,
    actorUserId: row.actor_user_id,
    actorEmail: row.actor_email || undefined,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id || undefined,
    summary: row.summary,
    meta: row.meta || undefined,
    createdAt: row.created_at,
  };
}

export const DEFAULT_BEHAVIORAL_INPUTS: BehavioralInputs = {
  avgDailyTrips: 18,
  nightShiftRatio: 20,
  safetyDrivingScore: 86,
  harshBrakingEvents: 2,
  zoneRiskLevel: 'Moderate',
  weatherExposureHours: 6,
};

export function createSeedClaimsForUser(userId: string): ClaimRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: crypto.randomUUID(),
      userId,
      claimNumber: `CLM-${crypto.randomInt(100000, 1000000)}`,
      icon: 'CloudRain',
      title: 'Rainstorm, Oct 12',
      category: 'WEATHER',
      triggerSource: 'ZERO_TOUCH',
      status: 'PAID',
      detail: 'Automatic UPI payout settled',
      amountValue: 120,
      amount: '₹120',
      disruptionHours: 2.5,
      telemetryConfidence: 98.4,
      color: 'green',
      payoutReference: 'UPI-INSPX-884120',
      payoutMethod: 'UPI Auto-Pay',
      createdAt: now,
      updatedAt: now,
      paidAt: now,
    },
    {
      id: crypto.randomUUID(),
      userId,
      claimNumber: `CLM-${crypto.randomInt(100000, 1000000)}`,
      icon: 'Zap',
      title: 'High Wind, Oct 10',
      category: 'WEATHER',
      triggerSource: 'ZERO_TOUCH',
      status: 'PROCESSING',
      detail: 'Validating route telemetry',
      amountValue: 450,
      amount: '₹450',
      disruptionHours: 4.0,
      telemetryConfidence: 92.1,
      color: 'blue',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      userId,
      claimNumber: `CLM-${crypto.randomInt(100000, 1000000)}`,
      icon: 'AlertTriangle',
      title: 'Heatwave, Oct 08',
      category: 'HEALTH',
      triggerSource: 'MANUAL',
      status: 'APPROVED',
      detail: 'Ready for instant payout',
      amountValue: 185,
      amount: '₹185',
      disruptionHours: 3.0,
      telemetryConfidence: 95.0,
      color: 'green',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      userId,
      claimNumber: `CLM-${crypto.randomInt(100000, 1000000)}`,
      icon: 'CloudRain',
      title: 'Flash Flood, Sep 28',
      category: 'WEATHER',
      triggerSource: 'ZERO_TOUCH',
      status: 'PAID',
      detail: 'Automatic UPI payout settled',
      amountValue: 1200,
      amount: '₹1,200',
      disruptionHours: 8.0,
      telemetryConfidence: 99.1,
      color: 'green',
      payoutReference: 'UPI-INSPX-771200',
      payoutMethod: 'UPI Auto-Pay',
      createdAt: now,
      updatedAt: now,
      paidAt: now,
    },
  ];
}

export const dataStore = {
  async getAllUsers(): Promise<UserRecord[]> {
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient().from('insparx_users').select('*');
      if (error) throw new Error(error.message);
      return ((data || []) as SupabaseUserRow[]).map(mapRowToUser);
    }
    if (isMongoConnected()) {
      return UserModel.find().lean<UserRecord[]>();
    }
    loadLocalStore();
    return memoryStore.users;
  },

  async getAllPolicies(): Promise<PolicyRecord[]> {
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient().from('insparx_policies').select('*');
      if (error) throw new Error(error.message);
      return ((data || []) as SupabasePolicyRow[]).map(mapRowToPolicy);
    }
    if (isMongoConnected()) {
      return PolicyModel.find().lean<PolicyRecord[]>();
    }
    loadLocalStore();
    return memoryStore.policies;
  },

  async getAllClaims(): Promise<ClaimRecord[]> {
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_claims')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data || []) as SupabaseClaimRow[]).map(mapRowToClaim);
    }
    if (isMongoConnected()) {
      return ClaimModel.find().sort({ createdAt: -1 }).lean<ClaimRecord[]>();
    }
    loadLocalStore();
    return [...memoryStore.claims].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async findClaimByIdOnly(claimId: string): Promise<ClaimRecord | null> {
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_claims')
        .select('*')
        .eq('id', claimId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapRowToClaim(data as SupabaseClaimRow) : null;
    }
    if (isMongoConnected()) {
      const doc = await ClaimModel.findOne({ id: claimId }).lean<ClaimRecord>();
      return doc || null;
    }
    loadLocalStore();
    return memoryStore.claims.find((c) => c.id === claimId) || null;
  },

  async findClaimByTriggerKey(userId: string, triggerKey: string): Promise<ClaimRecord | null> {
    if (isSupabaseConnected()) {
      if (isSupabaseV2Connected()) {
        const { data, error } = await getSupabaseClient()
          .from('insparx_claims')
          .select('*')
          .eq('user_id', userId)
          .eq('trigger_key', triggerKey)
          .maybeSingle();
        if (error) throw new Error(error.message);
        return data ? mapRowToClaim(data as SupabaseClaimRow) : null;
      }
      const userClaims = await this.getClaimsByUserId(userId);
      return userClaims.find((c) => c.triggerKey === triggerKey) || null;
    }
    if (isMongoConnected()) {
      const doc = await ClaimModel.findOne({ userId, triggerKey }).lean<ClaimRecord>();
      return doc || null;
    }
    loadLocalStore();
    return memoryStore.claims.find((c) => c.userId === userId && c.triggerKey === triggerKey) || null;
  },

  async findUserByPhone(phone: string): Promise<UserRecord | null> {
    if (!phone) return null;
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_users')
        .select('*')
        .eq('phone', phone)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapRowToUser(data as SupabaseUserRow) : null;
    }
    if (isMongoConnected()) {
      const doc = await UserModel.findOne({ phone }).lean<UserRecord>();
      return doc || null;
    }
    loadLocalStore();
    return memoryStore.users.find((u) => u.phone === phone) || null;
  },

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return null;
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_users')
        .select('*')
        .eq('email', normalized)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapRowToUser(data as SupabaseUserRow) : null;
    }
    if (isMongoConnected()) {
      const doc = await UserModel.findOne({ email: normalized }).lean<UserRecord>();
      return doc || null;
    }
    loadLocalStore();
    return memoryStore.users.find((u) => (u.email || '').toLowerCase() === normalized) || null;
  },

  async findUserById(id: string): Promise<UserRecord | null> {
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_users')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapRowToUser(data as SupabaseUserRow) : null;
    }
    if (isMongoConnected()) {
      const doc = await UserModel.findOne({ id }).lean<UserRecord>();
      return doc || null;
    }
    loadLocalStore();
    return memoryStore.users.find((u) => u.id === id) || null;
  },

  async createUser(input: string | Partial<UserRecord>): Promise<UserRecord> {
    const now = new Date().toISOString();
    const opts = typeof input === 'string' ? { phone: input } : input;
    const defaultRefCode = `INSPX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const newUser: UserRecord = {
      id: opts.id || crypto.randomUUID(),
      phone: opts.phone || '',
      email: opts.email ? opts.email.trim().toLowerCase() : undefined,
      passwordHash: opts.passwordHash,
      role: opts.role || 'worker',
      authProvider: opts.authProvider || 'otp',
      name: opts.name || '',
      dob: opts.dob || '',
      gender: opts.gender || '',
      city: opts.city || '',
      platform: opts.platform || '',
      workType: opts.workType || '',
      workingHours: opts.workingHours ?? 8,
      dailyEarnings: opts.dailyEarnings ?? 800,
      upiId: opts.upiId,
      locationPermission: opts.locationPermission ?? false,
      notificationOptIn: opts.notificationOptIn ?? false,
      onboarded: opts.onboarded ?? false,
      behavioral: opts.behavioral || { ...DEFAULT_BEHAVIORAL_INPUTS },
      nominee: opts.nominee,
      referralCode: opts.referralCode || defaultRefCode,
      referredByUserId: opts.referredByUserId,
      referralRewarded: opts.referralRewarded ?? false,
      deviceFingerprint: opts.deviceFingerprint,
      lastIp: opts.lastIp,
      payoutsFrozen: opts.payoutsFrozen ?? false,
      payoutsFrozenReason: opts.payoutsFrozenReason,
      leaderboardOptIn: opts.leaderboardOptIn ?? false,
      partnerId: opts.partnerId,
      safetyStreakWeeks: opts.safetyStreakWeeks ?? 0,
      safetyBadges: opts.safetyBadges || [],
      createdAt: now,
      updatedAt: now,
    };

    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_users')
        .insert(mapUserToRow(newUser, isSupabaseV2Connected()))
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return mapRowToUser(data as SupabaseUserRow);
    }
    if (isMongoConnected()) {
      await UserModel.create(newUser);
    } else {
      loadLocalStore();
      memoryStore.users.push(newUser);
      persistLocalStore();
    }
    return newUser;
  },

  async updateUser(id: string, patch: Partial<UserRecord>): Promise<UserRecord | null> {
    const updatedAt = new Date().toISOString();
    if (isSupabaseConnected()) {
      const existing = await this.findUserById(id);
      if (!existing) return null;
      const merged: UserRecord = {
        ...existing,
        ...patch,
        behavioral: {
          ...existing.behavioral,
          ...(patch.behavioral || {}),
        },
        updatedAt,
      };
      const { data, error } = await getSupabaseClient()
        .from('insparx_users')
        .update(mapUserToRow(merged, isSupabaseV2Connected()))
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return mapRowToUser(data as SupabaseUserRow);
    }
    if (isMongoConnected()) {
      const doc = await UserModel.findOneAndUpdate(
        { id },
        { $set: { ...patch, updatedAt } },
        { new: true }
      ).lean<UserRecord>();
      return doc || null;
    }
    loadLocalStore();
    const index = memoryStore.users.findIndex((u) => u.id === id);
    if (index === -1) return null;
    const merged: UserRecord = {
      ...memoryStore.users[index],
      ...patch,
      behavioral: {
        ...memoryStore.users[index].behavioral,
        ...(patch.behavioral || {}),
      },
      updatedAt,
    };
    memoryStore.users[index] = merged;
    persistLocalStore();
    return merged;
  },

  async getPolicyByUserId(userId: string): Promise<PolicyRecord | null> {
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_policies')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapRowToPolicy(data as SupabasePolicyRow) : null;
    }
    if (isMongoConnected()) {
      const doc = await PolicyModel.findOne({ userId }).lean<PolicyRecord>();
      return doc || null;
    }
    loadLocalStore();
    return memoryStore.policies.find((p) => p.userId === userId) || null;
  },

  async upsertPolicy(policy: PolicyRecord): Promise<PolicyRecord> {
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_policies')
        .upsert(mapPolicyToRow(policy), { onConflict: 'user_id' })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return mapRowToPolicy(data as SupabasePolicyRow);
    }
    if (isMongoConnected()) {
      const doc = await PolicyModel.findOneAndUpdate(
        { userId: policy.userId },
        { $set: policy },
        { upsert: true, new: true }
      ).lean<PolicyRecord>();
      return doc || policy;
    }
    loadLocalStore();
    const idx = memoryStore.policies.findIndex((p) => p.userId === policy.userId);
    if (idx === -1) {
      memoryStore.policies.push(policy);
    } else {
      memoryStore.policies[idx] = policy;
    }
    persistLocalStore();
    return policy;
  },

  async getClaimsByUserId(userId: string): Promise<ClaimRecord[]> {
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_claims')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data || []) as SupabaseClaimRow[]).map(mapRowToClaim);
    }
    if (isMongoConnected()) {
      return ClaimModel.find({ userId }).sort({ createdAt: -1 }).lean<ClaimRecord[]>();
    }
    loadLocalStore();
    return memoryStore.claims
      .filter((c) => c.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async seedClaimsIfEmpty(userId: string): Promise<ClaimRecord[]> {
    const existing = await this.getClaimsByUserId(userId);
    if (existing.length > 0) return existing;
    const seeded = createSeedClaimsForUser(userId);
    if (isSupabaseConnected()) {
      const includeV2 = isSupabaseV2Connected();
      const { error } = await getSupabaseClient()
        .from('insparx_claims')
        .insert(seeded.map((c) => mapClaimToRow(c, includeV2)));
      if (error) throw new Error(error.message);
      return seeded;
    }
    if (isMongoConnected()) {
      await ClaimModel.insertMany(seeded);
    } else {
      loadLocalStore();
      memoryStore.claims.push(...seeded);
      persistLocalStore();
    }
    return seeded;
  },

  async createClaim(claim: ClaimRecord): Promise<ClaimRecord> {
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_claims')
        .insert(mapClaimToRow(claim, isSupabaseV2Connected()))
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return mapRowToClaim(data as SupabaseClaimRow);
    }
    if (isMongoConnected()) {
      await ClaimModel.create(claim);
    } else {
      loadLocalStore();
      memoryStore.claims.unshift(claim);
      persistLocalStore();
    }
    return claim;
  },

  async updateClaim(userId: string, claimId: string, patch: Partial<ClaimRecord>): Promise<ClaimRecord | null> {
    const updatedAt = new Date().toISOString();
    if (isSupabaseConnected()) {
      const existing = await this.findClaimById(userId, claimId);
      if (!existing) return null;
      const merged: ClaimRecord = { ...existing, ...patch, updatedAt };
      const { data, error } = await getSupabaseClient()
        .from('insparx_claims')
        .update(mapClaimToRow(merged, isSupabaseV2Connected()))
        .eq('id', claimId)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return mapRowToClaim(data as SupabaseClaimRow);
    }
    if (isMongoConnected()) {
      const doc = await ClaimModel.findOneAndUpdate(
        { id: claimId, userId },
        { $set: { ...patch, updatedAt } },
        { new: true }
      ).lean<ClaimRecord>();
      return doc || null;
    }
    loadLocalStore();
    const idx = memoryStore.claims.findIndex((c) => c.id === claimId && c.userId === userId);
    if (idx === -1) return null;
    memoryStore.claims[idx] = {
      ...memoryStore.claims[idx],
      ...patch,
      updatedAt,
    };
    persistLocalStore();
    return memoryStore.claims[idx];
  },

  async findClaimById(userId: string, claimId: string): Promise<ClaimRecord | null> {
    if (isSupabaseConnected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_claims')
        .select('*')
        .eq('id', claimId)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapRowToClaim(data as SupabaseClaimRow) : null;
    }
    if (isMongoConnected()) {
      const doc = await ClaimModel.findOne({ id: claimId, userId }).lean<ClaimRecord>();
      return doc || null;
    }
    loadLocalStore();
    return memoryStore.claims.find((c) => c.id === claimId && c.userId === userId) || null;
  },

  async createNotification(notification: NotificationRecord): Promise<NotificationRecord> {
    if (isSupabaseV2Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_notifications')
        .insert({
          id: notification.id,
          user_id: notification.userId,
          type: notification.type,
          title: notification.title,
          body: notification.body,
          read: notification.read,
          created_at: notification.createdAt,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return mapRowToNotification(data as SupabaseNotificationRow);
    }
    if (isMongoConnected()) {
      await NotificationModel.create(notification);
      return notification;
    }
    loadLocalStore();
    memoryStore.notifications.unshift(notification);
    if (memoryStore.notifications.length > 500) {
      memoryStore.notifications = memoryStore.notifications.slice(0, 500);
    }
    persistLocalStore();
    return notification;
  },

  async getNotificationsByUserId(userId: string, limit = 30): Promise<NotificationRecord[]> {
    if (isSupabaseV2Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return ((data || []) as SupabaseNotificationRow[]).map(mapRowToNotification);
    }
    if (isMongoConnected()) {
      return NotificationModel.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean<NotificationRecord[]>();
    }
    loadLocalStore();
    return memoryStore.notifications
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  },

  async getUnreadNotificationCount(userId: string): Promise<number> {
    if (isSupabaseV2Connected()) {
      const { count, error } = await getSupabaseClient()
        .from('insparx_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('read', false);
      if (error) throw new Error(error.message);
      return count || 0;
    }
    if (isMongoConnected()) {
      return NotificationModel.countDocuments({ userId, read: false });
    }
    loadLocalStore();
    return memoryStore.notifications.filter((n) => n.userId === userId && !n.read).length;
  },

  async markNotificationsRead(userId: string, ids?: string[]): Promise<void> {
    if (isSupabaseV2Connected()) {
      let query = getSupabaseClient()
        .from('insparx_notifications')
        .update({ read: true })
        .eq('user_id', userId);
      if (ids && ids.length > 0) {
        query = query.in('id', ids);
      }
      const { error } = await query;
      if (error) throw new Error(error.message);
      return;
    }
    if (isMongoConnected()) {
      const filter: { userId: string; id?: { $in: string[] } } = { userId };
      if (ids && ids.length > 0) {
        filter.id = { $in: ids };
      }
      await NotificationModel.updateMany(filter, { $set: { read: true } });
      return;
    }
    loadLocalStore();
    const idSet = ids && ids.length > 0 ? new Set(ids) : null;
    for (const notif of memoryStore.notifications) {
      if (notif.userId === userId && (!idSet || idSet.has(notif.id))) {
        notif.read = true;
      }
    }
    persistLocalStore();
  },

  async createAuditLog(entry: AuditLogRecord): Promise<AuditLogRecord> {
    if (isSupabaseV2Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_audit_logs')
        .insert({
          id: entry.id,
          actor_user_id: entry.actorUserId,
          actor_email: entry.actorEmail || null,
          action: entry.action,
          target_type: entry.targetType,
          target_id: entry.targetId || null,
          summary: entry.summary,
          meta: entry.meta || null,
          created_at: entry.createdAt,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return mapRowToAuditLog(data as SupabaseAuditLogRow);
    }
    if (isMongoConnected()) {
      await AuditLogModel.create(entry);
      return entry;
    }
    loadLocalStore();
    memoryStore.auditLogs.unshift(entry);
    if (memoryStore.auditLogs.length > 500) {
      memoryStore.auditLogs = memoryStore.auditLogs.slice(0, 500);
    }
    persistLocalStore();
    return entry;
  },

  async getAuditLogs(limit = 50): Promise<AuditLogRecord[]> {
    if (isSupabaseV2Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return ((data || []) as SupabaseAuditLogRow[]).map(mapRowToAuditLog);
    }
    if (isMongoConnected()) {
      return AuditLogModel.find().sort({ createdAt: -1 }).limit(limit).lean<AuditLogRecord[]>();
    }
    loadLocalStore();
    return [...memoryStore.auditLogs]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  },

  async findUserByReferralCode(code: string): Promise<UserRecord | null> {
    const clean = code.trim().toUpperCase();
    if (!clean) return null;
    if (isSupabaseV3Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_users')
        .select('*')
        .eq('referral_code', clean)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapRowToUser(data as SupabaseUserRow) : null;
    }
    if (isMongoConnected()) {
      const doc = await UserModel.findOne({ referralCode: clean }).lean<UserRecord>();
      return doc || null;
    }
    loadLocalStore();
    return memoryStore.users.find((u) => (u.referralCode || '').toUpperCase() === clean) || null;
  },

  // --- Shift Sessions ---
  async getShiftsByUserId(userId: string): Promise<ShiftSessionRecord[]> {
    if (isSupabaseV3Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_shifts')
        .select('*')
        .eq('user_id', userId)
        .order('start_time', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        city: String(r.city),
        startTime: String(r.start_time),
        endTime: r.end_time ? String(r.end_time) : undefined,
        status: r.status as ShiftSessionRecord['status'],
        minutes: Number(r.minutes ?? 0),
        billedAmount: r.billed_amount !== null && r.billed_amount !== undefined ? Number(r.billed_amount) : undefined,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    }
    if (isMongoConnected()) {
      return ShiftSessionModel.find({ userId }).sort({ startTime: -1 }).lean<ShiftSessionRecord[]>();
    }
    loadLocalStore();
    return memoryStore.shifts
      .filter((s) => s.userId === userId)
      .sort((a, b) => b.startTime.localeCompare(a.startTime));
  },

  async getAllShifts(): Promise<ShiftSessionRecord[]> {
    if (isSupabaseV3Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_shifts')
        .select('*')
        .order('start_time', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        city: String(r.city),
        startTime: String(r.start_time),
        endTime: r.end_time ? String(r.end_time) : undefined,
        status: r.status as ShiftSessionRecord['status'],
        minutes: Number(r.minutes ?? 0),
        billedAmount: r.billed_amount !== null && r.billed_amount !== undefined ? Number(r.billed_amount) : undefined,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    }
    if (isMongoConnected()) {
      return ShiftSessionModel.find().sort({ startTime: -1 }).lean<ShiftSessionRecord[]>();
    }
    loadLocalStore();
    return [...memoryStore.shifts].sort((a, b) => b.startTime.localeCompare(a.startTime));
  },

  async createShift(shift: ShiftSessionRecord): Promise<ShiftSessionRecord> {
    if (isSupabaseV3Connected()) {
      const { error } = await getSupabaseClient().from('insparx_shifts').insert({
        id: shift.id,
        user_id: shift.userId,
        city: shift.city,
        start_time: shift.startTime,
        end_time: shift.endTime || null,
        status: shift.status,
        minutes: shift.minutes,
        billed_amount: shift.billedAmount ?? null,
        created_at: shift.createdAt,
        updated_at: shift.updatedAt,
      });
      if (error) throw new Error(error.message);
      return shift;
    }
    if (isMongoConnected()) {
      await ShiftSessionModel.create(shift);
      return shift;
    }
    loadLocalStore();
    memoryStore.shifts.unshift(shift);
    persistLocalStore();
    return shift;
  },

  async updateShift(id: string, patch: Partial<ShiftSessionRecord>): Promise<ShiftSessionRecord | null> {
    const updatedAt = new Date().toISOString();
    if (isSupabaseV3Connected()) {
      const { data: existing } = await getSupabaseClient().from('insparx_shifts').select('*').eq('id', id).maybeSingle();
      if (!existing) return null;
      const merged = {
        end_time: patch.endTime !== undefined ? patch.endTime : existing.end_time,
        status: patch.status ?? existing.status,
        minutes: patch.minutes ?? existing.minutes,
        billed_amount: patch.billedAmount !== undefined ? patch.billedAmount : existing.billed_amount,
        updated_at: updatedAt,
      };
      const { data, error } = await getSupabaseClient()
        .from('insparx_shifts')
        .update(merged)
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return {
        id: String(data.id),
        userId: String(data.user_id),
        city: String(data.city),
        startTime: String(data.start_time),
        endTime: data.end_time ? String(data.end_time) : undefined,
        status: data.status,
        minutes: Number(data.minutes ?? 0),
        billedAmount: data.billed_amount !== null && data.billed_amount !== undefined ? Number(data.billed_amount) : undefined,
        createdAt: String(data.created_at),
        updatedAt: String(data.updated_at),
      };
    }
    if (isMongoConnected()) {
      const doc = await ShiftSessionModel.findOneAndUpdate({ id }, { $set: { ...patch, updatedAt } }, { new: true }).lean<ShiftSessionRecord>();
      return doc || null;
    }
    loadLocalStore();
    const idx = memoryStore.shifts.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    memoryStore.shifts[idx] = { ...memoryStore.shifts[idx], ...patch, updatedAt };
    persistLocalStore();
    return memoryStore.shifts[idx];
  },

  // --- Wallet Entries ---
  async getWalletEntriesByUserId(userId: string): Promise<WalletEntryRecord[]> {
    if (isSupabaseV3Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_wallet_entries')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        type: r.type as WalletEntryRecord['type'],
        amount: Number(r.amount),
        balanceAfter: Number(r.balance_after),
        description: String(r.description),
        referenceId: r.reference_id ? String(r.reference_id) : undefined,
        createdAt: String(r.created_at),
      }));
    }
    if (isMongoConnected()) {
      return WalletEntryModel.find({ userId }).sort({ createdAt: -1 }).lean<WalletEntryRecord[]>();
    }
    loadLocalStore();
    return memoryStore.walletEntries
      .filter((w) => w.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async getAllWalletEntries(): Promise<WalletEntryRecord[]> {
    if (isSupabaseV3Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_wallet_entries')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        type: r.type as WalletEntryRecord['type'],
        amount: Number(r.amount),
        balanceAfter: Number(r.balance_after),
        description: String(r.description),
        referenceId: r.reference_id ? String(r.reference_id) : undefined,
        createdAt: String(r.created_at),
      }));
    }
    if (isMongoConnected()) {
      return WalletEntryModel.find().sort({ createdAt: -1 }).lean<WalletEntryRecord[]>();
    }
    loadLocalStore();
    return [...memoryStore.walletEntries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async createWalletEntry(entry: WalletEntryRecord): Promise<WalletEntryRecord> {
    if (isSupabaseV3Connected()) {
      const { error } = await getSupabaseClient().from('insparx_wallet_entries').insert({
        id: entry.id,
        user_id: entry.userId,
        type: entry.type,
        amount: entry.amount,
        balance_after: entry.balanceAfter,
        description: entry.description,
        reference_id: entry.referenceId || null,
        created_at: entry.createdAt,
      });
      if (error) throw new Error(error.message);
      return entry;
    }
    if (isMongoConnected()) {
      await WalletEntryModel.create(entry);
      return entry;
    }
    loadLocalStore();
    memoryStore.walletEntries.unshift(entry);
    persistLocalStore();
    return entry;
  },

  // --- Push Subscriptions & Forecast Alert Logs ---
  async getPushSubscriptionsByUserId(userId: string): Promise<PushSubscriptionRecord[]> {
    if (isSupabaseV3Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_push_subscriptions')
        .select('*')
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
      return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        endpoint: String(r.endpoint),
        keys: r.keys as PushSubscriptionRecord['keys'],
        createdAt: String(r.created_at),
      }));
    }
    if (isMongoConnected()) {
      return PushSubscriptionModel.find({ userId }).lean<PushSubscriptionRecord[]>();
    }
    loadLocalStore();
    return memoryStore.pushSubscriptions.filter((s) => s.userId === userId);
  },

  async upsertPushSubscription(sub: PushSubscriptionRecord): Promise<PushSubscriptionRecord> {
    if (isSupabaseV3Connected()) {
      await getSupabaseClient()
        .from('insparx_push_subscriptions')
        .delete()
        .eq('user_id', sub.userId)
        .eq('endpoint', sub.endpoint);
      const { error } = await getSupabaseClient().from('insparx_push_subscriptions').insert({
        id: sub.id,
        user_id: sub.userId,
        endpoint: sub.endpoint,
        keys: sub.keys,
        created_at: sub.createdAt,
      });
      if (error) throw new Error(error.message);
      return sub;
    }
    if (isMongoConnected()) {
      await PushSubscriptionModel.findOneAndUpdate(
        { userId: sub.userId, endpoint: sub.endpoint },
        { $set: sub },
        { upsert: true, new: true }
      );
      return sub;
    }
    loadLocalStore();
    const idx = memoryStore.pushSubscriptions.findIndex(
      (s) => s.userId === sub.userId && s.endpoint === sub.endpoint
    );
    if (idx === -1) memoryStore.pushSubscriptions.push(sub);
    else memoryStore.pushSubscriptions[idx] = sub;
    persistLocalStore();
    return sub;
  },

  async deletePushSubscription(userId: string, endpoint: string): Promise<void> {
    if (isSupabaseV3Connected()) {
      await getSupabaseClient()
        .from('insparx_push_subscriptions')
        .delete()
        .eq('user_id', userId)
        .eq('endpoint', endpoint);
      return;
    }
    if (isMongoConnected()) {
      await PushSubscriptionModel.deleteMany({ userId, endpoint });
      return;
    }
    loadLocalStore();
    memoryStore.pushSubscriptions = memoryStore.pushSubscriptions.filter(
      (s) => !(s.userId === userId && s.endpoint === endpoint)
    );
    persistLocalStore();
  },

  async hasForecastAlertToday(userId: string, triggerId: string, istDate: string): Promise<boolean> {
    if (isSupabaseV3Connected()) {
      const { data } = await getSupabaseClient()
        .from('insparx_forecast_alert_logs')
        .select('id')
        .eq('user_id', userId)
        .eq('trigger_id', triggerId)
        .eq('ist_date', istDate)
        .limit(1);
      return Boolean(data && data.length > 0);
    }
    if (isMongoConnected()) {
      const count = await ForecastAlertLogModel.countDocuments({ userId, triggerId, istDate });
      return count > 0;
    }
    loadLocalStore();
    return memoryStore.forecastAlertLogs.some(
      (l) => l.userId === userId && l.triggerId === triggerId && l.istDate === istDate
    );
  },

  async createForecastAlertLog(log: ForecastAlertLogRecord): Promise<ForecastAlertLogRecord> {
    if (isSupabaseV3Connected()) {
      await getSupabaseClient().from('insparx_forecast_alert_logs').insert({
        id: log.id,
        user_id: log.userId,
        trigger_id: log.triggerId,
        ist_date: log.istDate,
        probability: log.probability,
        created_at: log.createdAt,
      });
      return log;
    }
    if (isMongoConnected()) {
      await ForecastAlertLogModel.create(log);
      return log;
    }
    loadLocalStore();
    memoryStore.forecastAlertLogs.unshift(log);
    persistLocalStore();
    return log;
  },

  // --- Trigger Rule Versions & Public Fire Logs ---
  async getTriggerRuleVersions(): Promise<TriggerRuleVersionRecord[]> {
    if (isSupabaseV3Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_trigger_rule_versions')
        .select('*')
        .order('version', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        version: Number(r.version),
        rules: r.rules as TriggerRuleVersionRecord['rules'],
        activeFrom: String(r.active_from),
        createdBy: String(r.created_by),
        createdByEmail: r.created_by_email ? String(r.created_by_email) : undefined,
        reason: String(r.reason),
        createdAt: String(r.created_at),
      }));
    }
    if (isMongoConnected()) {
      return TriggerRuleVersionModel.find().sort({ version: -1 }).lean<TriggerRuleVersionRecord[]>();
    }
    loadLocalStore();
    return [...memoryStore.triggerRuleVersions].sort((a, b) => b.version - a.version);
  },

  async createTriggerRuleVersion(rec: TriggerRuleVersionRecord): Promise<TriggerRuleVersionRecord> {
    if (isSupabaseV3Connected()) {
      const { error } = await getSupabaseClient().from('insparx_trigger_rule_versions').insert({
        id: rec.id,
        version: rec.version,
        rules: rec.rules,
        active_from: rec.activeFrom,
        created_by: rec.createdBy,
        created_by_email: rec.createdByEmail || null,
        reason: rec.reason,
        created_at: rec.createdAt,
      });
      if (error) throw new Error(error.message);
      return rec;
    }
    if (isMongoConnected()) {
      await TriggerRuleVersionModel.create(rec);
      return rec;
    }
    loadLocalStore();
    memoryStore.triggerRuleVersions.unshift(rec);
    persistLocalStore();
    return rec;
  },

  async getTriggerFireLogs(limit = 100): Promise<TriggerFireLogRecord[]> {
    if (isSupabaseV3Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_trigger_fire_logs')
        .select('*')
        .order('fired_at', { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        triggerId: String(r.trigger_id),
        triggerName: String(r.trigger_name),
        city: String(r.city),
        metric: String(r.metric),
        observedValue: Number(r.observed_value),
        threshold: Number(r.threshold),
        unit: String(r.unit),
        dataSource: String(r.data_source),
        firedAt: String(r.fired_at),
        workersPaid: Number(r.workers_paid),
        ruleVersion: Number(r.rule_version),
      }));
    }
    if (isMongoConnected()) {
      return TriggerFireLogModel.find().sort({ firedAt: -1 }).limit(limit).lean<TriggerFireLogRecord[]>();
    }
    loadLocalStore();
    return [...memoryStore.triggerFireLogs]
      .sort((a, b) => b.firedAt.localeCompare(a.firedAt))
      .slice(0, limit);
  },

  async createTriggerFireLog(log: TriggerFireLogRecord): Promise<TriggerFireLogRecord> {
    if (isSupabaseV3Connected()) {
      const { error } = await getSupabaseClient().from('insparx_trigger_fire_logs').insert({
        id: log.id,
        trigger_id: log.triggerId,
        trigger_name: log.triggerName,
        city: log.city,
        metric: log.metric,
        observed_value: log.observedValue,
        threshold: log.threshold,
        unit: log.unit,
        data_source: log.dataSource,
        fired_at: log.firedAt,
        workers_paid: log.workersPaid,
        rule_version: log.ruleVersion,
      });
      if (error) throw new Error(error.message);
      return log;
    }
    if (isMongoConnected()) {
      await TriggerFireLogModel.create(log);
      return log;
    }
    loadLocalStore();
    memoryStore.triggerFireLogs.unshift(log);
    persistLocalStore();
    return log;
  },

  // --- Partner Batches & Assistant Tool Logs ---
  async getPartnerBatches(partnerUserId: string): Promise<PartnerBatchRecord[]> {
    if (isSupabaseV3Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_partner_batches')
        .select('*')
        .eq('partner_user_id', partnerUserId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        partnerUserId: String(r.partner_user_id),
        totalRiders: Number(r.total_riders),
        totalPremiumPaid: Number(r.total_premium_paid),
        riderUserIds: (r.rider_user_ids as string[]) || [],
        createdAt: String(r.created_at),
      }));
    }
    if (isMongoConnected()) {
      return PartnerBatchModel.find({ partnerUserId }).sort({ createdAt: -1 }).lean<PartnerBatchRecord[]>();
    }
    loadLocalStore();
    return memoryStore.partnerBatches
      .filter((b) => b.partnerUserId === partnerUserId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async createPartnerBatch(batch: PartnerBatchRecord): Promise<PartnerBatchRecord> {
    if (isSupabaseV3Connected()) {
      const { error } = await getSupabaseClient().from('insparx_partner_batches').insert({
        id: batch.id,
        partner_user_id: batch.partnerUserId,
        total_riders: batch.totalRiders,
        total_premium_paid: batch.totalPremiumPaid,
        rider_user_ids: batch.riderUserIds,
        created_at: batch.createdAt,
      });
      if (error) throw new Error(error.message);
      return batch;
    }
    if (isMongoConnected()) {
      await PartnerBatchModel.create(batch);
      return batch;
    }
    loadLocalStore();
    memoryStore.partnerBatches.unshift(batch);
    persistLocalStore();
    return batch;
  },

  async getAssistantToolLogsByUserId(userId: string, limit = 50): Promise<AssistantToolLogRecord[]> {
    if (isSupabaseV3Connected()) {
      const { data, error } = await getSupabaseClient()
        .from('insparx_assistant_tool_logs')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        toolName: String(r.tool_name),
        args: (r.args as Record<string, unknown>) || {},
        resultSummary: String(r.result_summary),
        createdAt: String(r.created_at),
      }));
    }
    if (isMongoConnected()) {
      return AssistantToolLogModel.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean<AssistantToolLogRecord[]>();
    }
    loadLocalStore();
    return memoryStore.assistantToolLogs
      .filter((l) => l.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  },

  async createAssistantToolLog(log: AssistantToolLogRecord): Promise<AssistantToolLogRecord> {
    if (isSupabaseV3Connected()) {
      await getSupabaseClient().from('insparx_assistant_tool_logs').insert({
        id: log.id,
        user_id: log.userId,
        tool_name: log.toolName,
        args: log.args,
        result_summary: log.resultSummary,
        created_at: log.createdAt,
      });
      return log;
    }
    if (isMongoConnected()) {
      await AssistantToolLogModel.create(log);
      return log;
    }
    loadLocalStore();
    memoryStore.assistantToolLogs.unshift(log);
    if (memoryStore.assistantToolLogs.length > 500) {
      memoryStore.assistantToolLogs = memoryStore.assistantToolLogs.slice(0, 500);
    }
    persistLocalStore();
    return log;
  },
};

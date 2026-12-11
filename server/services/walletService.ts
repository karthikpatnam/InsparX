import crypto from 'crypto';
import {
  AutoPayMandate,
  ClaimRecord,
  PolicyRecord,
  UserRecord,
  WalletEntryRecord,
  WalletEntryType,
} from '../models/schemas.js';
import { dataStore } from './dataStore.js';
import { getISTDateString, toISTDate } from './istDate.js';
import { notifyUser } from './notificationService.js';

export const REFERRAL_BONUS_INR = 50;

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getISTMondayWeekKey(date: Date | string = new Date()): string {
  const ist = toISTDate(date);
  const day = ist.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(ist.getTime() + diffToMonday * 24 * 60 * 60 * 1000);
  const y = monday.getUTCFullYear();
  const m = String(monday.getUTCMonth() + 1).padStart(2, '0');
  const d = String(monday.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function getWalletBalance(userId: string): Promise<number> {
  const entries = await dataStore.getWalletEntriesByUserId(userId);
  return roundMoney(entries.reduce((sum, e) => sum + Number(e.amount), 0));
}

async function triggerReferralBonusIfEligible(userId: string): Promise<void> {
  const user = await dataStore.findUserById(userId);
  if (!user || !user.referredByUserId || user.referralRewarded) return;
  if (user.referredByUserId === user.id) return;

  const referrer = await dataStore.findUserById(user.referredByUserId);
  if (!referrer) return;

  // Guard against repeat devices before rewarding
  if (
    user.deviceFingerprint &&
    referrer.deviceFingerprint &&
    user.deviceFingerprint === referrer.deviceFingerprint
  ) {
    return;
  }

  // Mark rewarded BEFORE creating ledger entries so concurrent debits can never award twice
  await dataStore.updateUser(user.id, { referralRewarded: true });

  await recordWalletEntry(
    user.id,
    'REFERRAL_BONUS',
    REFERRAL_BONUS_INR,
    `Referral bonus unlocked on first premium payment`,
    referrer.id
  );
  await recordWalletEntry(
    referrer.id,
    'REFERRAL_BONUS',
    REFERRAL_BONUS_INR,
    `Referral bonus for inviting ${user.name || 'a rider'}`,
    user.id
  );

  await Promise.all([
    notifyUser(
      user.id,
      'PAYOUT',
      `₹${REFERRAL_BONUS_INR} Referral Bonus Credited`,
      `Your first premium payment unlocked ₹${REFERRAL_BONUS_INR} referral bonus in your InsparX Wallet.`
    ),
    notifyUser(
      referrer.id,
      'PAYOUT',
      `₹${REFERRAL_BONUS_INR} Referral Bonus Earned`,
      `${user.name || 'Your referred rider'} paid their first premium — ₹${REFERRAL_BONUS_INR} credited to your Wallet.`
    ),
  ]);
}

export async function recordWalletEntry(
  userId: string,
  type: WalletEntryType,
  amount: number,
  description: string,
  referenceId?: string
): Promise<WalletEntryRecord> {
  const signedAmount =
    type === 'PREMIUM_DEBIT' ? -Math.abs(roundMoney(amount)) : Math.abs(roundMoney(amount));
  const currentBalance = await getWalletBalance(userId);
  const balanceAfter = roundMoney(currentBalance + signedAmount);

  const entry: WalletEntryRecord = {
    id: crypto.randomUUID(),
    userId,
    type,
    amount: signedAmount,
    balanceAfter,
    description,
    referenceId,
    createdAt: new Date().toISOString(),
  };

  const saved = await dataStore.createWalletEntry(entry);

  if (type === 'PREMIUM_DEBIT') {
    await triggerReferralBonusIfEligible(userId);
  }

  return saved;
}

export async function creditClaimPayoutToWallet(
  user: UserRecord,
  policy: PolicyRecord | null,
  claim: ClaimRecord
): Promise<{ payoutEntry: WalletEntryRecord; deductedAmount: number }> {
  const payoutEntry = await recordWalletEntry(
    user.id,
    'PAYOUT_CREDIT',
    claim.amountValue,
    `Claim payout: ${claim.title} (${claim.claimNumber})`,
    claim.claimNumber
  );

  let deductedAmount = 0;
  if (policy && policy.deductUnpaidFromPayout && (policy.unpaidPremiumBalance || 0) > 0) {
    deductedAmount = roundMoney(Math.min(claim.amountValue, policy.unpaidPremiumBalance || 0));
    if (deductedAmount > 0) {
      await recordWalletEntry(
        user.id,
        'PREMIUM_DEBIT',
        deductedAmount,
        `Unpaid premium recovered from payout ${claim.claimNumber}`,
        claim.claimNumber
      );
      await dataStore.upsertPolicy({
        ...policy,
        unpaidPremiumBalance: roundMoney((policy.unpaidPremiumBalance || 0) - deductedAmount),
        updatedAt: new Date().toISOString(),
      });
    }
  }

  return { payoutEntry, deductedAmount };
}

export async function simulateWeeklyBillingForUser(
  userId: string,
  referenceDate: Date = new Date()
): Promise<{
  status: 'BILLED' | 'DEFERRED' | 'SKIPPED_PAUSED' | 'SKIPPED_HOURLY' | 'ALREADY_BILLED' | 'NO_POLICY';
  amount: number;
  weekKey: string;
  unpaidPremiumBalance: number;
}> {
  const weekKey = getISTMondayWeekKey(referenceDate);
  const policy = await dataStore.getPolicyByUserId(userId);
  if (!policy) {
    return { status: 'NO_POLICY', amount: 0, weekKey, unpaidPremiumBalance: 0 };
  }
  if (policy.status === 'PAUSED') {
    return {
      status: 'SKIPPED_PAUSED',
      amount: 0,
      weekKey,
      unpaidPremiumBalance: policy.unpaidPremiumBalance || 0,
    };
  }
  if (policy.billingMode === 'hourly') {
    return {
      status: 'SKIPPED_HOURLY',
      amount: 0,
      weekKey,
      unpaidPremiumBalance: policy.unpaidPremiumBalance || 0,
    };
  }
  if (policy.lastBilledWeekKey === weekKey) {
    return {
      status: 'ALREADY_BILLED',
      amount: 0,
      weekKey,
      unpaidPremiumBalance: policy.unpaidPremiumBalance || 0,
    };
  }

  const premium = roundMoney(policy.dynamicPremium);
  const mandateStatus = policy.autoPayMandate?.status;
  const currentBalance = await getWalletBalance(userId);

  const shouldDefer =
    Boolean(policy.deductUnpaidFromPayout) &&
    (mandateStatus === 'PAUSED' || mandateStatus === 'REVOKED' || (!mandateStatus && currentBalance < premium));

  if (shouldDefer) {
    const nextUnpaid = roundMoney((policy.unpaidPremiumBalance || 0) + premium);
    await dataStore.upsertPolicy({
      ...policy,
      unpaidPremiumBalance: nextUnpaid,
      lastBilledWeekKey: weekKey,
      updatedAt: new Date().toISOString(),
    });
    return {
      status: 'DEFERRED',
      amount: premium,
      weekKey,
      unpaidPremiumBalance: nextUnpaid,
    };
  }

  await recordWalletEntry(
    userId,
    'PREMIUM_DEBIT',
    premium,
    `Monday 06:00 IST weekly premium (${policy.tier}, week ${weekKey})`,
    `WEEK-${weekKey}`
  );
  await dataStore.upsertPolicy({
    ...policy,
    lastBilledWeekKey: weekKey,
    updatedAt: new Date().toISOString(),
  });
  await notifyUser(
    userId,
    'POLICY',
    `Weekly Premium Billed (₹${premium})`,
    `Weekly ${policy.tier} premium of ₹${premium} debited for week ${weekKey}.`
  );

  return {
    status: 'BILLED',
    amount: premium,
    weekKey,
    unpaidPremiumBalance: policy.unpaidPremiumBalance || 0,
  };
}

export async function simulateWeeklyBillingAll(referenceDate: Date = new Date()) {
  const policies = await dataStore.getAllPolicies();
  const results = {
    weekKey: getISTMondayWeekKey(referenceDate),
    billed: 0,
    deferred: 0,
    skippedPaused: 0,
    skippedHourly: 0,
    alreadyBilled: 0,
  };

  for (const policy of policies) {
    const res = await simulateWeeklyBillingForUser(policy.userId, referenceDate);
    if (res.status === 'BILLED') results.billed += 1;
    else if (res.status === 'DEFERRED') results.deferred += 1;
    else if (res.status === 'SKIPPED_PAUSED') results.skippedPaused += 1;
    else if (res.status === 'SKIPPED_HOURLY') results.skippedHourly += 1;
    else if (res.status === 'ALREADY_BILLED') results.alreadyBilled += 1;
  }

  return results;
}

export async function updateAutoPayMandate(
  userId: string,
  action: 'create' | 'pause' | 'revoke',
  upiId?: string,
  maxAmount = 500
): Promise<AutoPayMandate> {
  const policy = await dataStore.getPolicyByUserId(userId);
  if (!policy) {
    throw new Error('Policy not found');
  }
  const user = await dataStore.findUserById(userId);
  const now = new Date().toISOString();
  const existing = policy.autoPayMandate;

  let next: AutoPayMandate;
  if (action === 'create') {
    const resolvedUpi = (upiId || existing?.upiId || user?.upiId || 'rider@okaxis').trim();
    next = {
      id: existing?.id || `MANDATE-${crypto.randomInt(100000, 999999)}`,
      upiId: resolvedUpi,
      status: 'ACTIVE',
      maxAmount,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
  } else if (action === 'pause') {
    if (!existing) throw new Error('No AutoPay mandate exists to pause.');
    next = { ...existing, status: 'PAUSED', updatedAt: now };
  } else {
    if (!existing) throw new Error('No AutoPay mandate exists to revoke.');
    next = { ...existing, status: 'REVOKED', updatedAt: now };
  }

  await dataStore.upsertPolicy({
    ...policy,
    autoPayMandate: next,
    updatedAt: now,
  });

  await notifyUser(
    userId,
    'POLICY',
    `UPI AutoPay Mandate ${next.status}`,
    `Your UPI AutoPay mandate (${next.upiId}) is now ${next.status}.`
  );

  return next;
}

export function computeLedgerMetrics(entries: WalletEntryRecord[]) {
  const premiumCollected = roundMoney(
    entries
      .filter((e) => e.type === 'PREMIUM_DEBIT')
      .reduce((sum, e) => sum + Math.abs(e.amount), 0)
  );
  const payoutsDisbursed = roundMoney(
    entries
      .filter((e) => e.type === 'PAYOUT_CREDIT')
      .reduce((sum, e) => sum + Math.max(0, e.amount), 0)
  );
  const refundsTotal = roundMoney(
    entries
      .filter((e) => e.type === 'REFUND')
      .reduce((sum, e) => sum + Math.max(0, e.amount), 0)
  );
  const referralBonusesTotal = roundMoney(
    entries
      .filter((e) => e.type === 'REFERRAL_BONUS')
      .reduce((sum, e) => sum + Math.max(0, e.amount), 0)
  );
  const lossRatioPct =
    premiumCollected > 0 ? Number(((payoutsDisbursed / premiumCollected) * 100).toFixed(1)) : 0;

  return {
    premiumCollected,
    payoutsDisbursed,
    refundsTotal,
    referralBonusesTotal,
    lossRatioPct,
    entryCount: entries.length,
  };
}

let billingIntervalHandle: NodeJS.Timeout | null = null;

export function startWeeklyBillingScheduler(): void {
  if (process.env.NODE_ENV === 'test') return;
  if (billingIntervalHandle) clearInterval(billingIntervalHandle);

  billingIntervalHandle = setInterval(() => {
    const now = new Date();
    const ist = toISTDate(now);
    const isMonday = ist.getUTCDay() === 1;
    const isAfterSixAm = ist.getUTCHours() >= 6;
    if (isMonday && isAfterSixAm) {
      simulateWeeklyBillingAll(now).catch((err) => {
        console.warn('[Wallet] Monday billing check error:', (err as Error).message);
      });
    }
  }, 15 * 60 * 1000);

  if (typeof billingIntervalHandle.unref === 'function') {
    billingIntervalHandle.unref();
  }
}

export function stopWeeklyBillingScheduler(): void {
  if (billingIntervalHandle) {
    clearInterval(billingIntervalHandle);
    billingIntervalHandle = null;
  }
}

export function getCurrentISTDateLabel(): string {
  return getISTDateString();
}

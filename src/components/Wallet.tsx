import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { AnimatedRupee } from './AnimatedNumber';
import { CardsSkeleton } from './Skeletons';
import { api } from '../services/api';
import { downloadWalletStatementPdf } from '../services/pdfCertificate';

const FILTER_TYPES = ['ALL', 'PREMIUM_DEBIT', 'PAYOUT_CREDIT', 'REFUND', 'REFERRAL_BONUS'] as const;
const UPI_REGEX = /^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/;

export const Wallet: React.FC = () => {
  const [wallet, setWallet] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [filterType, setFilterType] = useState<(typeof FILTER_TYPES)[number]>('ALL');
  const [mandateUpi, setMandateUpi] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWallet = async (type: string = filterType) => {
    setError(null);
    try {
      const [walletRes, profRes] = await Promise.all([api.getWallet(type), api.getProfile()]);
      setWallet(walletRes);
      setProfile(profRes);
      if (!mandateUpi && (walletRes.mandate?.upiId || profRes.upiId)) {
        setMandateUpi(walletRes.mandate?.upiId || profRes.upiId);
      }
    } catch (err) {
      const msg = (err as Error).message || 'Failed to load wallet';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWallet(filterType);
  }, [filterType]);

  const handleMandateAction = async (action: 'create' | 'pause' | 'revoke') => {
    const trimmedUpi = mandateUpi.trim();
    if (action === 'create') {
      if (!trimmedUpi || !UPI_REGEX.test(trimmedUpi)) {
        toast.error('Please enter a valid UPI ID (e.g. rider@okaxis).');
        return;
      }
    }
    setBusy(true);
    try {
      await api.updateMandate(action, trimmedUpi || undefined);
      await loadWallet(filterType);
      toast.success(`UPI AutoPay mandate ${action}d`);
    } catch (err) {
      toast.error((err as Error).message || 'Mandate update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleDeductUnpaid = async () => {
    if (!wallet) return;
    setBusy(true);
    try {
      const res = await api.updateWalletSettings(!wallet.deductUnpaidFromPayout);
      setWallet({ ...wallet, deductUnpaidFromPayout: res.deductUnpaidFromPayout });
      toast.success(
        res.deductUnpaidFromPayout
          ? 'Unpaid premiums will be deducted from your next claim payout'
          : 'Auto-deduction from payout disabled'
      );
    } catch (err) {
      toast.error((err as Error).message || 'Failed to update wallet setting');
    } finally {
      setBusy(false);
    }
  };

  const handleSimulateBilling = async () => {
    setBusy(true);
    try {
      const res = await api.simulateWeeklyBilling();
      const status = res.billingResult?.status;
      if (status === 'BILLED') {
        toast.success(`Monday 06:00 IST premium billed (₹${res.billingResult.amount})`);
      } else if (status === 'DEFERRED') {
        toast.info(`Premium deferred to unpaid balance (₹${res.unpaidPremiumBalance})`);
      } else if (status === 'SKIPPED_PAUSED') {
        toast.info('Skipped billing because policy cover is PAUSED');
      } else if (status === 'ALREADY_BILLED') {
        toast.info(`Already billed for week ${res.billingResult.weekKey}`);
      } else {
        toast.info(`Billing status: ${status}`);
      }
      await loadWallet(filterType);
    } catch (err) {
      toast.error((err as Error).message || 'Failed to simulate weekly billing');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadStatement = async () => {
    if (!wallet) return;
    const monthLabel = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    await downloadWalletStatementPdf({
      holderName: profile?.name || 'InsparX Rider',
      monthLabel,
      balance: Number(wallet.balance || 0),
      unpaidPremiumBalance: Number(wallet.unpaidPremiumBalance || 0),
      entries: wallet.entries || [],
    });
    toast.success('Downloaded monthly wallet statement PDF');
  };

  if (loading) return <CardsSkeleton />;
  if (error && !wallet) {
    return (
      <div className="p-8 text-center space-y-4 bg-surface-container-lowest rounded-3xl border border-error/20">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error font-bold">{error}</p>
        <button onClick={() => loadWallet()} className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-bold">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline font-extrabold text-3xl md:text-4xl text-on-surface tracking-tight mb-2">
            Wallet & Premium Ledger
          </h1>
          <p className="text-secondary text-base md:text-lg max-w-2xl">
            Running balance across weekly/hourly premiums, instant payouts, refunds, and referral bonuses.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleSimulateBilling}
            disabled={busy}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container-high font-bold text-xs text-on-surface flex items-center gap-2 disabled:opacity-50"
          >
            <Icons.Clock className="w-4 h-4 text-primary" />
            Simulate Mon 06:00 IST Billing
          </button>
          <button
            onClick={handleDownloadStatement}
            className="min-h-[44px] px-4 py-2 rounded-xl luminous-gradient text-white font-bold text-xs flex items-center gap-2 shadow-md"
          >
            <Icons.Download className="w-4 h-4" />
            Monthly Statement PDF
          </button>
        </div>
      </section>

      {/* Balance + AutoPay Mandate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="luminous-gradient text-white p-6 md:p-8 rounded-3xl shadow-xl flex flex-col justify-between space-y-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest opacity-80">Wallet Running Balance</p>
              <div className="text-4xl md:text-5xl font-headline font-extrabold tracking-tight mt-2" data-testid="wallet-balance">
                <AnimatedRupee value={Number(wallet.balance || 0)} />
              </div>
            </div>
            <div className="bg-white/15 p-3 rounded-2xl">
              <Icons.Wallet className="w-7 h-7" />
            </div>
          </div>

          <div className="bg-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Unpaid / Deferred Premium</span>
              <span>₹{Number(wallet.unpaidPremiumBalance || 0).toFixed(2)}</span>
            </div>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-xs opacity-90">Deduct unpaid premium from next payout</span>
              <input
                type="checkbox"
                checked={Boolean(wallet.deductUnpaidFromPayout)}
                onChange={handleToggleDeductUnpaid}
                disabled={busy}
                className="w-4 h-4 accent-emerald-400"
              />
            </label>
          </div>
        </div>

        <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl border border-outline-variant/40 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-headline font-bold text-xl text-on-surface">UPI AutoPay Mandate</h3>
              <p className="text-xs text-secondary mt-0.5">
                Automated Monday 06:00 IST premium debit up to ₹500/week.
              </p>
            </div>
            <span
              className={`text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full ${
                wallet.mandate?.status === 'ACTIVE'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : wallet.mandate?.status === 'PAUSED'
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
              }`}
            >
              {wallet.mandate?.status || 'NOT SET'}
            </span>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="mandate-upi" className="text-xs font-bold text-secondary uppercase">
              Mandate UPI ID
            </label>
            <input
              id="mandate-upi"
              type="text"
              value={mandateUpi}
              onChange={(e) => setMandateUpi(e.target.value)}
              placeholder="rider@okaxis"
              className="w-full bg-surface-container-low rounded-xl p-3 text-sm font-semibold text-on-surface"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleMandateAction('create')}
              disabled={busy}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold disabled:opacity-50"
            >
              {wallet.mandate ? 'Activate / Update Mandate' : 'Create Mandate'}
            </button>
            {wallet.mandate && wallet.mandate.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => handleMandateAction('pause')}
                disabled={busy}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 text-xs font-bold disabled:opacity-50"
              >
                Pause
              </button>
            )}
            {wallet.mandate && wallet.mandate.status !== 'REVOKED' && (
              <button
                type="button"
                onClick={() => handleMandateAction('revoke')}
                disabled={busy}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-error-container text-error text-xs font-bold disabled:opacity-50"
              >
                Revoke
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Filterable Ledger Statement */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-headline font-bold text-xl text-on-surface">Ledger Statement</h2>
          <div className="flex flex-wrap gap-1.5 bg-surface-container-low p-1 rounded-xl">
            {FILTER_TYPES.map((type) => (
              <button
                key={type}
                onClick={() => setFilterType(type)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                  filterType === type ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-secondary'
                }`}
              >
                {type === 'ALL' ? 'All' : type.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {(wallet.entries || []).length === 0 ? (
          <div className="bg-surface-container-lowest p-10 rounded-3xl text-center border border-outline-variant/40 text-sm text-secondary">
            No wallet ledger entries yet for this filter.
          </div>
        ) : (
          <div className="space-y-2.5">
            {wallet.entries.map((entry: any) => (
              <div
                key={entry.id}
                className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      entry.amount >= 0
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {entry.amount >= 0 ? (
                      <Icons.TrendingUp className="w-4 h-4" />
                    ) : (
                      <Icons.CreditCard className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <p className="font-bold text-sm text-on-surface">{entry.description}</p>
                    <p className="text-[11px] text-secondary">
                      <span className="font-bold">{entry.type}</span> •{' '}
                      {new Date(entry.createdAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p
                    className={`font-headline font-extrabold text-base ${
                      entry.amount >= 0 ? 'text-emerald-600' : 'text-error'
                    }`}
                  >
                    {entry.amount >= 0 ? `+₹${entry.amount.toFixed(2)}` : `-₹${Math.abs(entry.amount).toFixed(2)}`}
                  </p>
                  <p className="text-[11px] text-secondary font-semibold">
                    Bal: ₹{Number(entry.balanceAfter).toFixed(2)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

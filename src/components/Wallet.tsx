import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { AnimatedRupee } from './AnimatedNumber';
import { CardsSkeleton } from './Skeletons';
import { api } from '../services/api';
import { SegmentedTabs } from './MotionPrimitives';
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
      <div className="p-8 text-center space-y-4 insparx-card border-error-rule">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error-ink font-semibold">{error}</p>
        <button
          type="button"
          onClick={() => loadWallet()}
          className="px-5 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-sm font-semibold min-h-[44px] transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 insparx-stagger">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline font-bold text-2xl md:text-3xl text-ink tracking-tight">
            Wallet &amp; Premium Ledger
          </h1>
          <p className="text-ink-2 text-sm md:text-base mt-1">
            Running balance across weekly or hourly premiums, instant payouts, refunds, and referral bonuses.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSimulateBilling}
            disabled={busy}
            className="min-h-[42px] px-4 py-2 rounded-lg border border-rule bg-surface hover:bg-paper-2 font-semibold text-xs text-ink flex items-center gap-2 disabled:opacity-55 transition-colors whitespace-nowrap"
          >
            <Icons.Clock className="w-4 h-4 text-accent-text" />
            <span>Simulate Mon 06:00 IST Billing</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadStatement}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink font-semibold text-xs flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Icons.Download className="w-4 h-4" />
            <span>Monthly Statement PDF</span>
          </button>
        </div>
      </section>

      {/* Balance + AutoPay Mandate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="insparx-card p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-ink-2">Wallet Running Balance</p>
              <div
                className="text-4xl md:text-5xl font-headline font-bold tracking-tight text-ink mt-1.5 tabular-nums"
                data-testid="wallet-balance"
              >
                <AnimatedRupee value={Number(wallet.balance || 0)} />
              </div>
            </div>
            <div className="bg-accent-soft p-2.5 rounded-lg text-accent-text shrink-0">
              <Icons.Wallet className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-paper-2 border border-rule rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
              <span className="text-ink-2">Unpaid / Deferred Premium</span>
              <span className="text-ink">₹{Number(wallet.unpaidPremiumBalance || 0).toFixed(2)}</span>
            </div>
            <label className="flex items-center justify-between gap-3 cursor-pointer pt-2 border-t border-rule">
              <span className="text-xs text-ink-2">Deduct unpaid premium from next payout</span>
              <input
                type="checkbox"
                checked={Boolean(wallet.deductUnpaidFromPayout)}
                onChange={handleToggleDeductUnpaid}
                disabled={busy}
                className="w-4 h-4 accent-accent"
              />
            </label>
          </div>
        </div>

        <div className="insparx-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-headline font-bold text-lg text-ink">UPI AutoPay Mandate</h2>
              <p className="text-xs text-ink-2 mt-0.5">
                Automated Monday 06:00 IST premium debit up to ₹500/week.
              </p>
            </div>
            <span
              className={`text-xs font-semibold px-2.5 py-0.5 rounded-md ${
                wallet.mandate?.status === 'ACTIVE'
                  ? 'bg-success-soft text-success-ink'
                  : wallet.mandate?.status === 'PAUSED'
                  ? 'bg-warning-soft text-warning-ink'
                  : 'bg-paper-3 text-ink-2'
              }`}
            >
              {wallet.mandate?.status || 'NOT SET'}
            </span>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="mandate-upi" className="block text-xs font-semibold text-ink-2">
              Mandate UPI ID
            </label>
            <input
              id="mandate-upi"
              type="text"
              value={mandateUpi}
              onChange={(e) => setMandateUpi(e.target.value)}
              placeholder="rider@okaxis"
              className="w-full insparx-input px-3.5 text-sm font-medium"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleMandateAction('create')}
              disabled={busy}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-xs font-semibold disabled:opacity-55 transition-colors"
            >
              {wallet.mandate ? 'Activate / Update Mandate' : 'Create Mandate'}
            </button>
            {wallet.mandate && wallet.mandate.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => handleMandateAction('pause')}
                disabled={busy}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-warning-soft text-warning-ink border border-warning-rule text-xs font-semibold disabled:opacity-55"
              >
                Pause
              </button>
            )}
            {wallet.mandate && wallet.mandate.status !== 'REVOKED' && (
              <button
                type="button"
                onClick={() => handleMandateAction('revoke')}
                disabled={busy}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-error-soft text-error-ink border border-error-rule text-xs font-semibold disabled:opacity-55"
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
          <h2 className="font-headline font-bold text-lg text-ink">Ledger Statement</h2>
          <SegmentedTabs
            layoutId="wallet-filter-tab"
            ariaLabel="Filter wallet ledger entries"
            value={filterType}
            onChange={setFilterType}
            options={FILTER_TYPES.map((type) => ({
              id: type,
              label: type === 'ALL' ? 'All' : type.replace('_', ' '),
            }))}
          />
        </div>

        {(wallet.entries || []).length === 0 ? (
          <div className="insparx-card p-10 text-center text-sm text-ink-2">
            No wallet ledger entries yet for this filter.
          </div>
        ) : (
          <div className="insparx-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-paper-2 border-b border-rule text-xs font-semibold text-ink-2">
                  <tr>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule tabular-nums">
                  {wallet.entries.map((entry: any) => (
                    <tr key={entry.id} className="hover:bg-paper-2/50 transition-colors">
                      <td className="px-4 py-3 font-medium text-ink">{entry.description}</td>
                      <td className="px-4 py-3">
                        <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-paper-2 border border-rule text-ink-2">
                          {entry.type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-2 whitespace-nowrap">
                        {new Date(entry.createdAt).toLocaleString('en-IN')}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-headline font-bold whitespace-nowrap ${
                          entry.amount >= 0 ? 'text-success-ink' : 'text-error-ink'
                        }`}
                      >
                        {entry.amount >= 0
                          ? `+₹${entry.amount.toFixed(2)}`
                          : `-₹${Math.abs(entry.amount).toFixed(2)}`}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-ink-2 font-medium whitespace-nowrap">
                        ₹{Number(entry.balanceAfter).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

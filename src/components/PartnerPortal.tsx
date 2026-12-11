import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { CardsSkeleton } from './Skeletons';
import { api } from '../services/api';

const SAMPLE_CSV = `name,phone,email,city,platform,tier,dailyEarnings
Aarav Nair,9811100001,aarav.fleet@insparx.in,Mumbai,Swiggy,Shield Plus,950
Kiran Das,9811100002,kiran.fleet@insparx.in,Bengaluru,Zepto,Sanctuary Pro,1100
Meena Rao,9811100003,meena.fleet@insparx.in,Hyderabad,Blinkit,Essential,800`;

export const PartnerPortal: React.FC = () => {
  const [overview, setOverview] = useState<any>(null);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [lastBatch, setLastBatch] = useState<any>(null);

  const loadOverview = async () => {
    try {
      const res = await api.getPartnerOverview();
      setOverview(res);
    } catch (err) {
      toast.error((err as Error).message || 'Failed to load partner portal');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
  };

  const handleEnroll = async () => {
    if (!csvText.trim()) {
      toast.error('Please upload or paste rider CSV data.');
      return;
    }
    setEnrolling(true);
    try {
      const res = await api.enrollPartnerCsv(csvText);
      setLastBatch(res);
      toast.success(
        `Enrolled ${res.enrolledCount} rider(s) and paid ₹${res.totalPremiumPaid} aggregate premium`
      );
      await loadOverview();
    } catch (err) {
      toast.error((err as Error).message || 'Bulk CSV enrollment failed');
    } finally {
      setEnrolling(false);
    }
  };

  if (loading) return <CardsSkeleton count={3} />;

  return (
    <div className="space-y-6">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-accent-text mb-1">Fleet &amp; Dark-Store Partner Portal</p>
          <h1 className="font-headline font-bold text-2xl md:text-3xl text-ink tracking-tight">
            Partner Fleet Coverage
          </h1>
          <p className="text-ink-2 text-sm md:text-base mt-1">
            Enroll riders in bulk from CSV, fund weekly premiums, and monitor aggregate coverage and payouts (privacy-protected).
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          className="min-h-[42px] px-4 py-2 rounded-lg border border-rule bg-surface hover:bg-paper-2 text-xs font-semibold flex items-center gap-1.5 self-start md:self-auto transition-colors"
        >
          <Icons.RefreshCw className="w-4 h-4 text-accent-text" />
          <span>Refresh</span>
        </button>
      </section>

      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-rule rounded-xl overflow-hidden bg-surface divide-y lg:divide-y-0 lg:divide-x divide-rule">
          <div className="p-5">
            <p className="text-xs font-medium text-ink-2">Enrolled Riders</p>
            <p className="font-headline font-bold text-2xl md:text-3xl text-ink mt-1 tabular-nums">{overview.totalRiders}</p>
            <p className="text-xs text-success-ink font-medium mt-1 tabular-nums">
              {overview.activeCoverageCount} Active Policies
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-ink-2">Aggregate Coverage</p>
            <p className="font-headline font-bold text-2xl text-accent-text mt-1 tabular-nums">
              ₹{Number(overview.totalCoverageLimit || 0).toLocaleString('en-IN')}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-ink-2">Premiums Paid</p>
            <p className="font-headline font-bold text-2xl text-ink mt-1 tabular-nums">
              ₹{Number(overview.totalPremiumPaidByPartner || 0).toLocaleString('en-IN')}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-ink-2">Fleet Payouts</p>
            <p className="font-headline font-bold text-2xl text-success-ink mt-1 tabular-nums">
              ₹{Number(overview.totalPayoutsDisbursed || 0).toLocaleString('en-IN')}
            </p>
            <p className="text-xs text-ink-2 mt-1 tabular-nums">
              {overview.aggregatePaidClaimsCount} settled of {overview.aggregateClaimsCount} claims
            </p>
          </div>
        </div>
      )}

      {/* Bulk CSV Enrollment */}
      <section className="insparx-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-headline font-bold text-lg text-ink">Bulk CSV Rider Enrollment</h2>
            <p className="text-xs text-ink-2">
              Columns: name, phone, email, city, platform, tier, dailyEarnings
            </p>
          </div>
          <label className="cursor-pointer min-h-[40px] px-4 py-2 rounded-lg border border-rule bg-paper-2 hover:bg-paper-3 text-xs font-semibold flex items-center gap-2 transition-colors self-start sm:self-auto">
            <Icons.Upload className="w-4 h-4 text-accent-text" />
            <span>Upload .csv File</span>
            <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>

        <textarea
          rows={6}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          aria-label="Partner rider CSV input"
          className="w-full bg-paper-2 rounded-lg p-4 font-mono text-xs text-ink border border-rule-2"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setCsvText(SAMPLE_CSV)}
            className="text-xs font-semibold text-accent-text hover:underline"
          >
            Load Sample CSV
          </button>
          <button
            type="button"
            onClick={handleEnroll}
            disabled={enrolling}
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink font-semibold text-xs disabled:opacity-55 transition-colors"
          >
            {enrolling ? 'Enrolling & Paying Premiums…' : 'Enroll Riders & Pay Premiums'}
          </button>
        </div>

        {lastBatch && (
          <div className="p-4 rounded-lg bg-success-soft border border-success-rule text-xs text-success-ink tabular-nums">
            Enrolled <strong>{lastBatch.enrolledCount}</strong> riders. Total Premium Paid:{' '}
            <strong>₹{lastBatch.totalPremiumPaid}</strong>
          </div>
        )}
      </section>

      {/* Aggregate City Breakdown */}
      {overview?.cityBreakdown?.length > 0 && (
        <section className="insparx-card p-6 space-y-4">
          <h2 className="font-headline font-bold text-lg text-ink">Aggregate Coverage by City</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {overview.cityBreakdown.map((c: any) => (
              <div key={c.city} className="p-4 rounded-lg bg-paper-2 border border-rule space-y-1 tabular-nums">
                <p className="font-headline font-bold text-sm text-ink">{c.city}</p>
                <p className="text-xs text-ink-2">
                  {c.riders} rider(s), {c.activePolicies} active cover
                </p>
                <p className="text-xs font-semibold text-success-ink">
                  Aggregate Payouts: ₹{Number(c.payoutsDisbursed || 0).toLocaleString('en-IN')}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

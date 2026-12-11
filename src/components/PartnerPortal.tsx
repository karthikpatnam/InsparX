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
        `Enrolled ${res.enrolledCount} rider(s) & paid ₹${res.totalPremiumPaid} aggregate premium`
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
    <div className="space-y-8">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold mb-2">
            <Icons.Building2 className="w-3.5 h-3.5" />
            Fleet & Dark-Store Partner Portal
          </div>
          <h1 className="font-headline font-extrabold text-3xl md:text-4xl text-on-surface tracking-tight">
            Partner Fleet Coverage
          </h1>
          <p className="text-secondary text-sm md:text-base mt-1">
            Enroll riders in bulk from CSV, fund weekly premiums, and monitor aggregate coverage & payouts (privacy-protected).
          </p>
        </div>
        <button
          onClick={loadOverview}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-surface-container-low text-xs font-bold flex items-center gap-1.5 self-start md:self-auto"
        >
          <Icons.RefreshCw className="w-4 h-4 text-primary" /> Refresh
        </button>
      </section>

      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40">
            <p className="text-xs font-bold text-secondary uppercase">Enrolled Riders</p>
            <p className="font-headline font-extrabold text-3xl text-on-surface mt-1">{overview.totalRiders}</p>
            <p className="text-[11px] text-emerald-600 font-semibold mt-0.5">
              {overview.activeCoverageCount} Active Policies
            </p>
          </div>
          <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40">
            <p className="text-xs font-bold text-secondary uppercase">Aggregate Coverage</p>
            <p className="font-headline font-extrabold text-2xl text-primary mt-1">
              ₹{Number(overview.totalCoverageLimit || 0).toLocaleString('en-IN')}
            </p>
          </div>
          <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40">
            <p className="text-xs font-bold text-secondary uppercase">Premiums Paid</p>
            <p className="font-headline font-extrabold text-2xl text-on-surface mt-1">
              ₹{Number(overview.totalPremiumPaidByPartner || 0).toLocaleString('en-IN')}
            </p>
          </div>
          <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40">
            <p className="text-xs font-bold text-secondary uppercase">Fleet Payouts</p>
            <p className="font-headline font-extrabold text-2xl text-emerald-600 mt-1">
              ₹{Number(overview.totalPayoutsDisbursed || 0).toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] text-secondary mt-0.5">
              {overview.aggregatePaidClaimsCount} settled of {overview.aggregateClaimsCount} claims
            </p>
          </div>
        </div>
      )}

      {/* Bulk CSV Enrollment */}
      <section className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl border border-outline-variant/40 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-headline font-bold text-xl text-on-surface">Bulk CSV Rider Enrollment</h2>
            <p className="text-xs text-secondary">
              Columns: name, phone, email, city, platform, tier, dailyEarnings
            </p>
          </div>
          <label className="cursor-pointer min-h-[40px] px-4 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container-high text-xs font-bold flex items-center gap-2">
            <Icons.Upload className="w-4 h-4 text-primary" />
            Upload .csv File
            <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>

        <textarea
          rows={6}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          aria-label="Partner rider CSV input"
          className="w-full bg-surface-container-low rounded-2xl p-4 font-mono text-xs text-on-surface border border-outline-variant/40"
        />

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setCsvText(SAMPLE_CSV)}
            className="text-xs font-bold text-primary hover:underline"
          >
            Load Sample CSV
          </button>
          <button
            type="button"
            onClick={handleEnroll}
            disabled={enrolling}
            className="min-h-[44px] px-6 py-2.5 rounded-xl luminous-gradient text-white font-bold text-xs shadow-md disabled:opacity-50"
          >
            {enrolling ? 'Enrolling & Paying Premiums...' : 'Enroll Riders & Pay Premiums'}
          </button>
        </div>

        {lastBatch && (
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200">
            Enrolled <strong>{lastBatch.enrolledCount}</strong> riders • Total Premium Paid:{' '}
            <strong>₹{lastBatch.totalPremiumPaid}</strong>
          </div>
        )}
      </section>

      {/* Aggregate City Breakdown (No Personal Claim Details) */}
      {overview?.cityBreakdown?.length > 0 && (
        <section className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/40 space-y-3">
          <h2 className="font-headline font-bold text-lg text-on-surface">Aggregate Coverage by City</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {overview.cityBreakdown.map((c: any) => (
              <div key={c.city} className="p-4 rounded-2xl bg-surface-container-low space-y-1">
                <p className="font-headline font-bold text-sm text-on-surface">{c.city}</p>
                <p className="text-xs text-secondary">
                  {c.riders} rider(s) • {c.activePolicies} active cover
                </p>
                <p className="text-xs font-bold text-emerald-700">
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

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { AnimatedRupee } from './AnimatedNumber';
import { CardsSkeleton } from './Skeletons';
import { useI18n } from '../context/I18nContext';
import { api } from '../services/api';
import { Modal } from './Modal';

const TRIGGER_TABLE = [
  { name: 'Heavy Rain', threshold: '≥ 7.5 mm/h (5 mm/h w/ Monsoon Rider)', hours: '3h (+1h Rider)', tier: 'Essential' },
  { name: 'Severe Storm', threshold: 'Wind ≥ 50 km/h', hours: '3h', tier: 'Essential' },
  { name: 'Heatwave', threshold: 'Temperature ≥ 40°C', hours: '2h', tier: 'Shield Plus' },
  { name: 'Severe AQI', threshold: 'US AQI ≥ 300', hours: '2h', tier: 'Shield Plus' },
];

export const Claims: React.FC = () => {
  const { t } = useI18n();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'SETTLED'>('ALL');
  const [isNewClaimOpen, setIsNewClaimOpen] = useState(false);
  const [showZeroTouchGuide, setShowZeroTouchGuide] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [newClaim, setNewClaim] = useState({
    title: 'Severe Monsoon Water-Logging',
    category: 'WEATHER' as 'WEATHER' | 'TRAFFIC' | 'HEALTH' | 'ACCIDENT',
    disruptionHours: 3,
  });
  const [hospitalDays, setHospitalDays] = useState(0);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [hasAccidentRider, setHasAccidentRider] = useState(false);

  const loadClaims = async () => {
    setError(null);
    try {
      const [res, polRes] = await Promise.all([
        api.getClaims(),
        api.getPolicies().catch(() => null),
      ]);
      setData(res);
      setHasAccidentRider(Boolean(polRes?.policy?.addons?.includes('Accident & Hospital Cash')));
    } catch (err) {
      const msg = (err as Error).message || 'Failed to load claims';
      setError(msg);
      toast.error(msg);
    }
  };

  useEffect(() => {
    loadClaims();
  }, []);

  const handleCreateClaim = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setFormError(null);
    if (!newClaim.title.trim()) {
      setFormError('Please enter a disruption event title.');
      return;
    }
    if (newClaim.disruptionHours < 0.5 || newClaim.disruptionHours > 24) {
      setFormError('Disruption hours must be between 0.5 and 24.');
      return;
    }
    if (newClaim.category === 'ACCIDENT' && hasAccidentRider && hospitalDays > 0 && selectedFiles.length === 0) {
      setFormError('Accident & Hospital Cash claims require at least one supporting photo or document.');
      return;
    }
    setSubmitting(true);
    try {
      const payload: any = {
        ...newClaim,
        triggerSource: 'MANUAL',
      };
      if (selectedFiles.length > 0) {
        payload.files = selectedFiles;
      }
      if (newClaim.category === 'ACCIDENT' && hasAccidentRider && hospitalDays > 0) {
        payload.hospitalDays = hospitalDays;
      }
      const res = await api.createClaim(payload);
      setData(res);
      setSelectedFiles([]);
      setHospitalDays(0);
      setIsNewClaimOpen(false);
      toast.success('Manual claim submitted for telemetry verification');
    } catch (err) {
      const msg = (err as Error).message || 'Failed to submit claim';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleProcess = async (claimId: string) => {
    setBusyId(claimId);
    try {
      const res = await api.processClaim(claimId);
      setData(res);
      toast.success(`Claim updated to ${res.claim?.status || 'next stage'}`);
    } catch (err) {
      toast.error((err as Error).message || 'Failed to process claim');
    } finally {
      setBusyId(null);
    }
  };

  const handlePayout = async (claimId: string) => {
    setBusyId(claimId);
    try {
      const res = await api.payoutClaim(claimId, 'UPI Instant Transfer');
      setData(res);
      toast.success(`UPI payout disbursed (${res.claim?.payoutReference || 'Settled'})`);
    } catch (err) {
      toast.error((err as Error).message || 'Failed to disburse payout');
    } finally {
      setBusyId(null);
    }
  };

  if (error && !data) {
    return (
      <div className="p-8 text-center space-y-4 bg-surface-container-lowest rounded-3xl border border-error/20">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error font-bold">{error}</p>
        <button
          onClick={loadClaims}
          className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-bold min-h-[44px]"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return <CardsSkeleton />;

  const filteredClaims = (data.history || []).filter((c: any) => {
    if (filter === 'ACTIVE') return ['PENDING', 'PROCESSING', 'APPROVED'].includes(c.status);
    if (filter === 'SETTLED') return c.status === 'PAID' || c.status === 'REJECTED';
    return true;
  });

  const coverageLimit = Number(data.coverageLimit || 35000);
  const coverageRemaining = Number(data.coverageRemaining ?? coverageLimit);
  const coverageUsedPct = Math.min(100, Math.max(0, Math.round(((coverageLimit - coverageRemaining) / coverageLimit) * 100)));

  return (
    <div className="space-y-8">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline font-extrabold text-3xl md:text-4xl text-on-surface tracking-tight mb-2">
            {t('claims.title')}
          </h1>
          <p className="text-secondary text-base md:text-lg max-w-2xl">
            Zero-touch weather payouts and manual claims verified against live city telemetry.
          </p>
        </div>
        <button
          onClick={() => {
            setFormError(null);
            setIsNewClaimOpen(true);
          }}
          className="luminous-gradient text-white px-6 py-3.5 rounded-2xl font-bold text-sm shadow-lg flex items-center gap-2 self-start md:self-auto min-h-[48px]"
        >
          <Icons.PlusCircle className="w-5 h-5" />
          {t('claims.fileManual')}
        </button>
      </section>

      {/* Money-First Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="luminous-gradient p-6 rounded-3xl flex flex-col justify-between text-on-primary shadow-xl">
          <div className="flex items-center justify-between">
            <Icons.IndianRupee className="w-8 h-8" />
            <span className="text-[10px] font-bold uppercase tracking-widest bg-white/15 px-2.5 py-1 rounded-full">
              This IST Month
            </span>
          </div>
          <div className="mt-4">
            <div className="text-3xl md:text-4xl font-headline font-extrabold tracking-tighter">
              <AnimatedRupee value={Number(data.paidThisMonthValue ?? 0)} />
            </div>
            <div className="text-xs font-bold opacity-85 uppercase tracking-wider mt-1">
              {t('claims.paidThisMonth')} (All-Time {data.paidTotal || data.paidThisMonth})
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest p-6 rounded-3xl flex flex-col justify-between border border-outline-variant/40 shadow-sm">
          <div className="flex items-center justify-between">
            <Icons.Zap className="text-primary w-8 h-8" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-primary bg-primary/10 px-2.5 py-1 rounded-full">
              {data.autoProcessedRate} Zero-Touch
            </span>
          </div>
          <div className="mt-4">
            <div className="text-3xl font-headline font-extrabold text-on-surface tracking-tight">
              {data.approvedReadyCount} Ready • {data.pendingCount} Active
            </div>
            <div className="text-xs font-bold text-secondary uppercase tracking-wider mt-1">
              Ready for Payout / In Queue
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest p-6 rounded-3xl flex flex-col justify-between border border-outline-variant/40 shadow-sm">
          <div className="flex items-center justify-between">
            <Icons.ShieldCheck className="text-emerald-600 w-8 h-8" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-secondary">
              {100 - coverageUsedPct}% Left
            </span>
          </div>
          <div className="mt-3 space-y-2">
            <div className="text-2xl md:text-3xl font-headline font-extrabold text-on-surface tracking-tight">
              <AnimatedRupee value={coverageRemaining} />
            </div>
            <div className="h-2 w-full bg-surface-container-highest rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full"
                style={{ width: `${100 - coverageUsedPct}%` }}
              />
            </div>
            <div className="text-[11px] font-bold text-secondary">
              {t('claims.coverageRemaining')} of ₹{coverageLimit.toLocaleString('en-IN')}
            </div>
          </div>
        </div>
      </div>

      {/* How Zero-Touch Works Panel */}
      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/40 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowZeroTouchGuide((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-surface-container-low transition-colors min-h-[48px]"
        >
          <div className="flex items-center gap-3">
            <div className="bg-primary/10 p-2 rounded-xl text-primary">
              <Icons.Zap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-headline font-bold text-sm text-on-surface">How zero-touch parametric claims work</h3>
              <p className="text-xs text-secondary">
                Automatic claims fire at most once per trigger, city, and IST day when weather thresholds cross.
              </p>
            </div>
          </div>
          <Icons.ChevronRight
            className={`w-5 h-5 text-secondary transition-transform ${showZeroTouchGuide ? 'rotate-90' : ''}`}
          />
        </button>
        {showZeroTouchGuide && (
          <div className="px-5 pb-5 pt-2 border-t border-outline-variant/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {TRIGGER_TABLE.map((t) => (
              <div key={t.name} className="p-3.5 rounded-xl bg-surface-container-low space-y-1">
                <p className="font-headline font-bold text-sm text-on-surface">{t.name}</p>
                <p className="text-xs text-primary font-semibold">{t.threshold}</p>
                <p className="text-[11px] text-secondary">
                  {t.hours} • Min tier: <strong>{t.tier}</strong>
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Claims Ledger */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <h3 className="font-headline font-bold text-xl flex items-center gap-3">
            Claims Ledger
            <span className="bg-primary/10 text-primary text-[10px] px-3 py-1 rounded-full uppercase tracking-widest font-bold">
              {filteredClaims.length} Records
            </span>
          </h3>
          <div className="flex gap-2">
            {(['ALL', 'ACTIVE', 'SETTLED'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                className={`px-4 py-2 rounded-full text-xs font-bold transition-all min-h-[40px] ${
                  filter === tab ? 'bg-primary text-white' : 'bg-surface-container-low text-secondary'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filteredClaims.length === 0 ? (
          <div className="bg-surface-container-lowest p-10 rounded-3xl text-center space-y-2 border border-outline-variant/40">
            <Icons.FileText className="w-8 h-8 text-primary mx-auto opacity-70" />
            <h4 className="font-headline font-bold text-base text-on-surface">No claims in this view</h4>
            <p className="text-xs text-secondary">
              File a manual claim if your shift was disrupted, or let zero-touch telemetry monitor your city automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filteredClaims.map((claim: any) => {
              const Icon = (Icons as any)[claim.icon] || Icons.AlertTriangle;
              const isBusy = busyId === claim.id;
              const ev = claim.triggerEvidence;

              return (
                <div
                  key={claim.id}
                  className="bg-surface-container-lowest p-5 rounded-2xl shadow-[0_8px_24px_rgba(25,27,35,0.04)] border border-outline-variant/40 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all"
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                        claim.status === 'PAID' || claim.status === 'APPROVED'
                          ? 'bg-green-50 text-green-600 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : claim.status === 'PROCESSING'
                          ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300'
                          : claim.status === 'REJECTED'
                          ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-300'
                          : 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-headline font-bold text-on-surface text-base">{claim.title}</span>
                        <span className="text-[10px] font-bold text-secondary bg-surface-container-low px-2 py-0.5 rounded">
                          {claim.claimNumber}
                        </span>
                        {claim.reviewRequired && (claim.status === 'PENDING' || claim.status === 'PROCESSING') && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-800">
                            Under review
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            claim.status === 'PAID' || claim.status === 'APPROVED'
                              ? 'bg-green-100 text-green-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                              : claim.status === 'PROCESSING'
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                              : claim.status === 'REJECTED'
                              ? 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                          }`}
                        >
                          {t('status.' + claim.status, claim.status)}
                        </span>
                        <span className="text-xs text-on-surface-variant font-medium">
                          {claim.detail} • {claim.disruptionHours}h disruption
                        </span>
                      </div>
                      {ev && (
                        <p className="text-[11px] font-semibold text-primary mt-1.5">
                          {ev.metric} {ev.observedValue} {ev.unit} ≥ {ev.threshold} {ev.unit} · {ev.source} ·{' '}
                          {new Date(ev.observedAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      )}
                      {claim.aiVerification && (
                        <p className="text-[11px] text-secondary mt-1">
                          AI Evidence: <strong>{claim.aiVerification.hazardType}</strong> (Severity{' '}
                          {claim.aiVerification.severity}/10,{' '}
                          {claim.aiVerification.matchesClaim ? 'Matches claim' : 'Mismatch'})
                        </p>
                      )}
                      {claim.evidencePhotos?.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          {claim.evidencePhotos.map((p: any) => (
                            <div key={p.id} className="flex items-center gap-1.5 bg-surface-container-low px-2 py-1 rounded-lg">
                              <img src={p.url} alt={p.filename} className="w-7 h-7 rounded object-cover" />
                              {p.flags?.length > 0 && (
                                <span className="text-[10px] font-bold text-red-700 bg-red-100 px-1.5 py-0.5 rounded">
                                  {p.flags.join(', ')}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                    <div className="text-left md:text-right">
                      <div className="font-headline font-extrabold text-lg text-on-surface">{claim.amount}</div>
                      <div className="text-[10px] font-bold text-secondary uppercase">{claim.triggerSource}</div>
                    </div>

                    {claim.status === 'PENDING' && (
                      <button
                        onClick={() => handleProcess(claim.id)}
                        disabled={isBusy}
                        className="px-4 py-2.5 rounded-xl bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60 font-bold text-xs disabled:opacity-50 min-h-[44px]"
                      >
                        {isBusy ? 'Processing...' : t('claims.runTelemetry')}
                      </button>
                    )}

                    {claim.status === 'PROCESSING' && !claim.reviewRequired && (
                      <button
                        onClick={() => handleProcess(claim.id)}
                        disabled={isBusy}
                        className="px-4 py-2.5 rounded-xl bg-blue-100 text-blue-900 hover:bg-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-900/60 font-bold text-xs disabled:opacity-50 min-h-[44px]"
                      >
                        {isBusy ? 'Verifying...' : t('claims.verifyApprove')}
                      </button>
                    )}

                    {claim.status === 'PROCESSING' && claim.reviewRequired && (
                      <span className="px-3 py-2 rounded-xl bg-purple-50 text-purple-800 dark:bg-purple-950/60 dark:text-purple-200 font-bold text-xs border border-purple-200 dark:border-purple-800">
                        Admin Queue
                      </span>
                    )}

                    {claim.status === 'APPROVED' && (
                      <button
                        onClick={() => handlePayout(claim.id)}
                        disabled={isBusy}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-bold text-xs shadow-md disabled:opacity-50 min-h-[44px]"
                      >
                        {isBusy ? 'Paying...' : t('claims.instantPayout')}
                      </button>
                    )}

                    {claim.status === 'PAID' && (
                      <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold text-[11px] border border-emerald-200 dark:border-emerald-800">
                        Settled
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* File Manual Claim Modal */}
      <Modal
        isOpen={isNewClaimOpen}
        onClose={() => setIsNewClaimOpen(false)}
        title="File Manual Disruption Claim"
      >
        <form onSubmit={handleCreateClaim} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="claim-title" className="text-xs font-bold text-secondary uppercase">
              Disruption Event Title
            </label>
            <input
              id="claim-title"
              type="text"
              value={newClaim.title}
              onChange={(e) => setNewClaim({ ...newClaim, title: e.target.value })}
              className="w-full bg-surface-container-low rounded-xl p-3 text-sm font-medium"
              placeholder="e.g. Heavy Monsoon Flooding in Andheri"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="claim-category" className="text-xs font-bold text-secondary uppercase">
                Category
              </label>
              <select
                id="claim-category"
                value={newClaim.category}
                onChange={(e) => setNewClaim({ ...newClaim, category: e.target.value as any })}
                className="w-full mt-1 bg-surface-container-low rounded-xl p-3 text-sm font-bold"
              >
                <option value="WEATHER">Weather</option>
                <option value="TRAFFIC">Traffic / Road</option>
                <option value="HEALTH">Heat / Health</option>
                <option value="ACCIDENT">Accident</option>
              </select>
            </div>
            <div>
              <label htmlFor="claim-hours" className="text-xs font-bold text-secondary uppercase">
                Disruption Hours
              </label>
              <input
                id="claim-hours"
                type="number"
                min={0.5}
                max={24}
                step={0.5}
                value={newClaim.disruptionHours}
                onChange={(e) => setNewClaim({ ...newClaim, disruptionHours: Number(e.target.value) })}
                className="w-full mt-1 bg-surface-container-low rounded-xl p-3 text-sm font-bold"
              />
            </div>
          </div>
          {newClaim.category === 'ACCIDENT' && hasAccidentRider && (
            <div>
              <label htmlFor="claim-hospital-days" className="text-xs font-bold text-secondary uppercase">
                Hospital Cash Days (0–10, ₹500/day)
              </label>
              <input
                id="claim-hospital-days"
                type="number"
                min={0}
                max={10}
                value={hospitalDays}
                onChange={(e) => setHospitalDays(Math.min(10, Math.max(0, Number(e.target.value))))}
                className="w-full mt-1 bg-surface-container-low rounded-xl p-3 text-sm font-bold"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="claim-photos" className="text-xs font-bold text-secondary uppercase flex items-center gap-1.5">
              <Icons.Camera className="w-3.5 h-3.5" /> Evidence Photos (up to 3 · JPEG/PNG/WebP · max 5 MB)
            </label>
            <input
              id="claim-photos"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length > 3) {
                  toast.error('Maximum 3 photos allowed.');
                }
                const valid = picked.slice(0, 3).filter((f) => f.size <= 5 * 1024 * 1024);
                if (valid.length < Math.min(picked.length, 3)) {
                  toast.error('Files larger than 5 MB were skipped.');
                }
                setSelectedFiles(valid);
              }}
              className="w-full bg-surface-container-low rounded-xl p-2.5 text-xs"
            />
            {selectedFiles.length > 0 && (
              <p className="text-[11px] text-primary font-semibold">
                {selectedFiles.length} file(s) ready (EXIF location & timestamp checked, then scrubbed)
              </p>
            )}
          </div>

          {formError && (
            <div role="alert" className="bg-error-container text-error text-xs font-bold px-3.5 py-2.5 rounded-xl">
              {formError}
            </div>
          )}
          <div className="p-3 rounded-xl bg-primary/5 border border-primary/15 text-xs text-secondary">
            Amounts are calculated server-side from your daily earnings and verified against live weather and zone telemetry.
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full luminous-gradient text-white py-3.5 rounded-2xl font-bold text-sm disabled:opacity-50 min-h-[48px]"
          >
            {submitting ? 'Submitting Claim...' : 'Submit Claim'}
          </button>
        </form>
      </Modal>
    </div>
  );
};

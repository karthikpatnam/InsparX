import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { AnimatedRupee } from './AnimatedNumber';
import { CardsSkeleton } from './Skeletons';
import { useI18n } from '../context/I18nContext';
import { api } from '../services/api';
import { Modal } from './Modal';
import { SegmentedTabs } from './MotionPrimitives';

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
      <div className="p-8 text-center space-y-4 insparx-card border-error-rule">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error-ink font-semibold">{error}</p>
        <button
          type="button"
          onClick={loadClaims}
          className="px-5 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-sm font-semibold min-h-[44px] transition-colors"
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
    <div className="space-y-6 insparx-stagger">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline font-bold text-2xl md:text-3xl text-ink tracking-tight">
            {t('claims.title')}
          </h1>
          <p className="text-ink-2 text-sm md:text-base mt-1">
            Zero-touch weather payouts and manual claims verified against live city telemetry.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setIsNewClaimOpen(true);
          }}
          className="bg-accent hover:bg-accent-hover text-accent-ink px-5 py-2.5 rounded-lg font-semibold text-sm flex items-center gap-2 self-start md:self-auto min-h-[44px] transition-colors whitespace-nowrap"
        >
          <Icons.PlusCircle className="w-4 h-4" />
          <span>{t('claims.fileManual')}</span>
        </button>
      </section>

      {/* Money-First Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="insparx-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-2">This IST Month</span>
            <Icons.IndianRupee className="w-4 h-4 text-accent-text" />
          </div>
          <div>
            <div className="text-3xl font-headline font-bold tracking-tight text-ink tabular-nums">
              <AnimatedRupee value={Number(data.paidThisMonthValue ?? 0)} />
            </div>
            <p className="text-xs text-ink-2 mt-1 tabular-nums">
              {t('claims.paidThisMonth')} (All-Time {data.paidTotal || data.paidThisMonth})
            </p>
          </div>
        </div>

        <div className="insparx-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-2">Queue &amp; Automation</span>
            <span className="text-xs font-semibold text-accent-text bg-accent-soft px-2 py-0.5 rounded-md tabular-nums">
              {data.autoProcessedRate} Zero-Touch
            </span>
          </div>
          <div>
            <div className="text-2xl font-headline font-bold text-ink tracking-tight tabular-nums">
              {data.approvedReadyCount} Ready, {data.pendingCount} Active
            </div>
            <p className="text-xs text-ink-2 mt-1">Ready for payout or in review queue</p>
          </div>
        </div>

        <div className="insparx-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-2">{t('claims.coverageRemaining')}</span>
            <span className="text-xs font-semibold text-success-ink tabular-nums">
              {100 - coverageUsedPct}% left
            </span>
          </div>
          <div className="space-y-2">
            <div className="text-2xl font-headline font-bold text-ink tracking-tight tabular-nums">
              <AnimatedRupee value={coverageRemaining} />
            </div>
            <div className="h-1.5 w-full bg-paper-3 rounded-full overflow-hidden">
              <div className="h-full bg-success rounded-full" style={{ width: `${100 - coverageUsedPct}%` }} />
            </div>
            <p className="text-xs text-ink-2 tabular-nums">
              of ₹{coverageLimit.toLocaleString('en-IN')} weekly limit
            </p>
          </div>
        </div>
      </div>

      {/* How Zero-Touch Works Disclosure */}
      <div className="insparx-card overflow-hidden">
        <button
          type="button"
          onClick={() => setShowZeroTouchGuide((v) => !v)}
          aria-expanded={showZeroTouchGuide}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-paper-2 transition-colors min-h-[48px]"
        >
          <div className="flex items-center gap-3">
            <div className="bg-accent-soft p-2 rounded-lg text-accent-text shrink-0">
              <Icons.Zap className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-headline font-bold text-sm text-ink">How zero-touch parametric claims work</h2>
              <p className="text-xs text-ink-2">
                Automatic claims fire at most once per trigger, city, and IST day when weather thresholds cross.
              </p>
            </div>
          </div>
          <Icons.ChevronRight
            className={`w-4 h-4 text-muted shrink-0 transition-transform ${showZeroTouchGuide ? 'rotate-90' : ''}`}
          />
        </button>
        {showZeroTouchGuide && (
          <div className="px-5 pb-5 pt-3 border-t border-rule grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {TRIGGER_TABLE.map((item) => (
              <div key={item.name} className="p-3.5 rounded-lg bg-paper-2 border border-rule space-y-1">
                <p className="font-headline font-bold text-sm text-ink">{item.name}</p>
                <p className="text-xs text-accent-text font-semibold tabular-nums">{item.threshold}</p>
                <p className="text-xs text-ink-2">
                  {item.hours}, Min tier: <strong className="text-ink">{item.tier}</strong>
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Claims Ledger */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="font-headline font-bold text-lg text-ink">Claims Ledger</h2>
            <span className="bg-paper-2 border border-rule text-ink-2 text-xs px-2.5 py-0.5 rounded-md font-medium tabular-nums">
              {filteredClaims.length} records
            </span>
          </div>
          <SegmentedTabs
            layoutId="claims-filter-tab"
            ariaLabel="Filter claims by status"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'ALL', label: 'ALL' },
              { id: 'ACTIVE', label: 'ACTIVE' },
              { id: 'SETTLED', label: 'SETTLED' },
            ]}
          />
        </div>

        {filteredClaims.length === 0 ? (
          <div className="insparx-card p-10 text-center space-y-2">
            <Icons.FileText className="w-7 h-7 text-accent-text mx-auto opacity-80" />
            <h3 className="font-headline font-bold text-base text-ink">No claims in this view</h3>
            <p className="text-xs text-ink-2 max-w-md mx-auto">
              File a manual claim if your shift was disrupted, or let zero-touch telemetry monitor your city automatically.
            </p>
          </div>
        ) : (
          <div className="insparx-card divide-y divide-rule overflow-hidden">
            {filteredClaims.map((claim: any) => {
              const Icon = (Icons as any)[claim.icon] || Icons.AlertTriangle;
              const isBusy = busyId === claim.id;
              const ev = claim.triggerEvidence;

              return (
                <div
                  key={claim.id}
                  className="p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-paper-2/50 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                        claim.status === 'PAID' || claim.status === 'APPROVED'
                          ? 'bg-success-soft text-success-ink'
                          : claim.status === 'PROCESSING'
                          ? 'bg-info-soft text-info-ink'
                          : claim.status === 'REJECTED'
                          ? 'bg-error-soft text-error-ink'
                          : 'bg-warning-soft text-warning-ink'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-headline font-bold text-ink text-sm md:text-base">{claim.title}</span>
                        <span className="text-xs font-mono font-medium text-ink-2 bg-paper-2 border border-rule px-2 py-0.5 rounded">
                          {claim.claimNumber}
                        </span>
                        {claim.reviewRequired && (claim.status === 'PENDING' || claim.status === 'PROCESSING') && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-info-soft text-info-ink">
                            Under review
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-semibold ${
                            claim.status === 'PAID' || claim.status === 'APPROVED'
                              ? 'bg-success-soft text-success-ink'
                              : claim.status === 'PROCESSING'
                              ? 'bg-info-soft text-info-ink'
                              : claim.status === 'REJECTED'
                              ? 'bg-error-soft text-error-ink'
                              : 'bg-warning-soft text-warning-ink'
                          }`}
                        >
                          {t('status.' + claim.status, claim.status)}
                        </span>
                        <span className="text-xs text-ink-2 tabular-nums">
                          {claim.detail} ({claim.disruptionHours}h disruption)
                        </span>
                      </div>

                      {ev && (
                        <p className="text-xs font-medium text-accent-text tabular-nums">
                          {ev.metric} {ev.observedValue} {ev.unit} ≥ {ev.threshold} {ev.unit} ({ev.source},{' '}
                          {new Date(ev.observedAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          )
                        </p>
                      )}
                      {claim.aiVerification && (
                        <p className="text-xs text-ink-2">
                          AI Evidence: <strong className="text-ink">{claim.aiVerification.hazardType}</strong> (Severity{' '}
                          {claim.aiVerification.severity}/10,{' '}
                          {claim.aiVerification.matchesClaim ? 'Matches claim' : 'Mismatch'})
                        </p>
                      )}
                      {claim.evidencePhotos?.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {claim.evidencePhotos.map((p: any) => (
                            <div key={p.id} className="flex items-center gap-1.5 bg-paper-2 border border-rule px-2 py-1 rounded-md">
                              <img src={p.url} alt={p.filename} className="w-7 h-7 rounded object-cover" />
                              {p.flags?.length > 0 && (
                                <span className="text-xs font-semibold text-error-ink bg-error-soft px-1.5 py-0.5 rounded">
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
                    <div className="text-left md:text-right tabular-nums">
                      <div className="font-headline font-bold text-base text-ink">{claim.amount}</div>
                      <div className="text-xs font-medium text-ink-2">{claim.triggerSource}</div>
                    </div>

                    {claim.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => handleProcess(claim.id)}
                        disabled={isBusy}
                        className="px-3.5 py-2 rounded-lg bg-warning-soft text-warning-ink border border-warning-rule font-semibold text-xs disabled:opacity-55 min-h-[40px] whitespace-nowrap"
                      >
                        {isBusy ? 'Processing…' : t('claims.runTelemetry')}
                      </button>
                    )}

                    {claim.status === 'PROCESSING' && !claim.reviewRequired && (
                      <button
                        type="button"
                        onClick={() => handleProcess(claim.id)}
                        disabled={isBusy}
                        className="px-3.5 py-2 rounded-lg bg-info-soft text-info-ink border border-info-rule font-semibold text-xs disabled:opacity-55 min-h-[40px] whitespace-nowrap"
                      >
                        {isBusy ? 'Verifying…' : t('claims.verifyApprove')}
                      </button>
                    )}

                    {claim.status === 'PROCESSING' && claim.reviewRequired && (
                      <span className="px-3 py-1.5 rounded-lg bg-paper-2 text-ink-2 font-semibold text-xs border border-rule whitespace-nowrap">
                        Admin Queue
                      </span>
                    )}

                    {claim.status === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => handlePayout(claim.id)}
                        disabled={isBusy}
                        className="px-3.5 py-2 rounded-lg bg-success hover:bg-success-ink text-accent-ink font-semibold text-xs disabled:opacity-55 min-h-[40px] transition-colors whitespace-nowrap"
                      >
                        {isBusy ? 'Paying…' : t('claims.instantPayout')}
                      </button>
                    )}

                    {claim.status === 'PAID' && (
                      <span className="px-3 py-1.5 rounded-lg bg-success-soft text-success-ink font-semibold text-xs border border-success-rule whitespace-nowrap">
                        Settled
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* File Manual Claim Modal */}
      <Modal
        isOpen={isNewClaimOpen}
        onClose={() => setIsNewClaimOpen(false)}
        title="File Manual Disruption Claim"
      >
        <form onSubmit={handleCreateClaim} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="claim-title" className="block text-xs font-semibold text-ink-2">
              Disruption Event Title
            </label>
            <input
              id="claim-title"
              type="text"
              value={newClaim.title}
              onChange={(e) => setNewClaim({ ...newClaim, title: e.target.value })}
              className="w-full insparx-input px-3.5 text-sm font-medium"
              placeholder="e.g. Heavy Monsoon Flooding in Andheri"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="claim-category" className="block text-xs font-semibold text-ink-2">
                Category
              </label>
              <select
                id="claim-category"
                value={newClaim.category}
                onChange={(e) => setNewClaim({ ...newClaim, category: e.target.value as any })}
                className="w-full insparx-input px-3 text-sm font-semibold"
              >
                <option value="WEATHER">Weather</option>
                <option value="TRAFFIC">Traffic / Road</option>
                <option value="HEALTH">Heat / Health</option>
                <option value="ACCIDENT">Accident</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="claim-hours" className="block text-xs font-semibold text-ink-2">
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
                className="w-full insparx-input px-3 text-sm font-semibold tabular-nums"
              />
            </div>
          </div>
          {newClaim.category === 'ACCIDENT' && hasAccidentRider && (
            <div className="space-y-1.5">
              <label htmlFor="claim-hospital-days" className="block text-xs font-semibold text-ink-2">
                Hospital Cash Days (0–10, ₹500/day)
              </label>
              <input
                id="claim-hospital-days"
                type="number"
                min={0}
                max={10}
                value={hospitalDays}
                onChange={(e) => setHospitalDays(Math.min(10, Math.max(0, Number(e.target.value))))}
                className="w-full insparx-input px-3 text-sm font-semibold tabular-nums"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="claim-photos" className="text-xs font-semibold text-ink-2 flex items-center gap-1.5">
              <Icons.Camera className="w-3.5 h-3.5" />
              <span>Evidence Photos (up to 3, JPEG/PNG/WebP, max 5 MB)</span>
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
              className="w-full insparx-input p-2.5 text-xs"
            />
            {selectedFiles.length > 0 && (
              <p className="text-xs text-accent-text font-semibold">
                {selectedFiles.length} file(s) ready (EXIF location and timestamp checked, then scrubbed)
              </p>
            )}
          </div>

          {formError && (
            <div role="alert" className="bg-error-soft border border-error-rule text-error-ink text-xs font-semibold px-3.5 py-2.5 rounded-lg">
              {formError}
            </div>
          )}
          <div className="p-3 rounded-lg bg-paper-2 border border-rule text-xs text-ink-2">
            Amounts are calculated server-side from your daily earnings and verified against live weather and zone telemetry.
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-accent hover:bg-accent-hover text-accent-ink py-3 rounded-lg font-semibold text-sm disabled:opacity-55 min-h-[44px] transition-colors"
          >
            {submitting ? 'Submitting Claim…' : 'Submit Claim'}
          </button>
        </form>
      </Modal>
    </div>
  );
};

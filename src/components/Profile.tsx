import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { CardsSkeleton } from './Skeletons';
import { useI18n } from '../context/I18nContext';
import { api } from '../services/api';

interface ProfileProps {
  onLogout?: () => void;
}

const UPI_REGEX = /^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/;

export const Profile: React.FC<ProfileProps> = ({ onLogout }) => {
  const { language, setLanguage, t } = useI18n();
  const [profile, setProfile] = useState<any>(null);
  const [policy, setPolicy] = useState<any>(null);
  const [upiInput, setUpiInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [togglingCover, setTogglingCover] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [nominee, setNominee] = useState({ name: '', relation: '', phone: '' });
  const [savingNominee, setSavingNominee] = useState(false);
  const [referrals, setReferrals] = useState<any>(null);
  const [referralInput, setReferralInput] = useState('');
  const [applyingReferral, setApplyingReferral] = useState(false);

  const loadProfile = () => {
    setLoading(true);
    setError(null);
    Promise.all([api.getProfile(), api.getPolicies(), api.getReferrals().catch(() => null)])
      .then(([profileData, policyRes, refRes]) => {
        setProfile(profileData);
        setUpiInput(profileData.upiId || '');
        setNominee(profileData.nominee || { name: '', relation: '', phone: '' });
        setPolicy(policyRes.policy);
        if (refRes) setReferrals(refRes);
      })
      .catch((err) => {
        const msg = (err as Error).message || 'Failed to load profile';
        setError(msg);
        toast.error(msg);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSavePreferences = async () => {
    if (!profile) return;
    const trimmedUpi = upiInput.trim();
    if (trimmedUpi && !UPI_REGEX.test(trimmedUpi)) {
      toast.error('Invalid UPI ID format (expected e.g. rahul@okaxis).');
      return;
    }

    setSavingPrefs(true);
    try {
      const res = await api.autosaveProfile({
        upiId: trimmedUpi,
        locationPermission: Boolean(profile.locationPermission),
        notificationOptIn: Boolean(profile.notificationOptIn),
      });
      setProfile(res.profile);
      toast.success('UPI & telemetry preferences saved');
    } catch (err) {
      toast.error((err as Error).message || 'Failed to save preferences');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleToggleCover = async () => {
    if (!policy) return;
    setTogglingCover(true);
    try {
      const res =
        policy.status === 'PAUSED' ? await api.resumePolicy() : await api.pausePolicy();
      setPolicy(res.policy);
      toast.success(
        res.policy.status === 'PAUSED'
          ? 'Cover paused — no weekly premium charged until resumed'
          : `Cover resumed (${res.policy.status})`
      );
    } catch (err) {
      toast.error((err as Error).message || 'Failed to update cover status');
    } finally {
      setTogglingCover(false);
    }
  };

  const handleRecalculate = async () => {
    if (!profile) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await api.updateBehavioral({
        ...profile.behavioral,
        workingHours: profile.workingHours,
        dailyEarnings: profile.dailyEarnings,
      });
      setProfile(res.profile);
      setPolicy(res.policy);
      setMessage(
        `Updated behavioral telemetry — weekly premium is now ₹${res.policy.dynamicPremium}/wk (${res.policy.riskTier} Risk).`
      );
      toast.success('Behavioral telemetry updated');
    } catch (err) {
      const msg = (err as Error).message || 'Failed to update behavioral telemetry';
      setMessage(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNominee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nominee.name.trim() || !nominee.relation.trim() || nominee.phone.replace(/\D/g, '').length !== 10) {
      toast.error('Please enter nominee name, relation, and a 10-digit phone number.');
      return;
    }
    setSavingNominee(true);
    try {
      const res = await api.updateNominee({
        name: nominee.name.trim(),
        relation: nominee.relation.trim(),
        phone: nominee.phone.replace(/\D/g, ''),
      });
      setNominee(res.nominee);
      toast.success('Nominee details saved');
    } catch (err) {
      toast.error((err as Error).message || 'Failed to save nominee');
    } finally {
      setSavingNominee(false);
    }
  };

  const handleApplyReferral = async () => {
    if (!referralInput.trim()) return;
    setApplyingReferral(true);
    try {
      const res = await api.applyReferralCode(referralInput.trim());
      toast.success(res.message);
      setReferralInput('');
      const fresh = await api.getReferrals();
      setReferrals(fresh);
    } catch (err) {
      toast.error((err as Error).message || 'Failed to apply referral code');
    } finally {
      setApplyingReferral(false);
    }
  };

  if (loading) return <CardsSkeleton />;
  if (error || !profile) {
    return (
      <div className="p-8 text-center space-y-4 bg-surface-container-lowest rounded-3xl border border-error/20">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error font-bold">{error || 'Profile unavailable.'}</p>
        <button onClick={loadProfile} className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-bold min-h-[44px]">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline font-extrabold text-3xl md:text-4xl text-on-surface tracking-tight mb-2">
            {t('profile.title')}
          </h1>
          <p className="text-secondary text-base md:text-lg">
            Manage your UPI payout handle, shift cover status, consents, and behavioral telemetry.
          </p>
        </div>
        {onLogout && (
          <button
            onClick={onLogout}
            className="self-start sm:self-auto flex items-center gap-2 px-4 py-2.5 rounded-xl bg-error-container/60 text-error font-bold text-sm hover:bg-error-container transition-colors min-h-[44px]"
          >
            <Icons.LogOut className="w-4 h-4" />
            Sign Out
          </button>
        )}
      </section>

      {/* Identity Card */}
      <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-sm border border-outline-variant/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 mb-8">
          <div className="flex items-center gap-5">
            <div className="w-16 h-16 md:w-20 md:h-20 rounded-full bg-primary/10 flex items-center justify-center text-primary text-2xl md:text-3xl font-bold shrink-0">
              {profile.name?.charAt(0) || 'U'}
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="font-headline font-bold text-2xl text-on-surface">{profile.name || 'InsparX Worker'}</h2>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                    profile.role === 'admin' ? 'bg-[#081633] text-white' : 'bg-primary/10 text-primary'
                  }`}
                >
                  {profile.role || 'worker'}
                </span>
              </div>
              <p className="text-secondary font-medium text-sm">
                {profile.city || 'Mumbai'}
                {profile.email ? ` • ${profile.email}` : ''}
                {profile.phone ? ` • +91 ${profile.phone}` : ''}
              </p>
            </div>
          </div>
          {policy && (
            <div className="bg-primary/5 px-5 py-3 rounded-2xl border border-primary/10">
              <p className="text-[10px] font-bold text-secondary uppercase tracking-widest">Active Policy</p>
              <p className="font-headline font-extrabold text-primary text-lg">
                {policy.tier} • {policy.policyNumber}
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <ProfileField label="Date of Birth" value={profile.dob} icon={<Icons.Clock />} />
          <ProfileField label="Gender" value={profile.gender} icon={<Icons.User />} />
          <ProfileField label="Platform" value={profile.platform} icon={<Icons.ShoppingBasket />} />
          <ProfileField label="Work Type" value={profile.workType} icon={<Icons.Zap />} />
          <ProfileField label="Working Hours" value={`${profile.workingHours} hrs/day`} icon={<Icons.Clock />} />
          <ProfileField label="Daily Earnings" value={`₹${profile.dailyEarnings}`} icon={<Icons.IndianRupee />} />
        </div>
      </div>

      {/* UPI ID, Telemetry Consents & Language */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-sm border border-outline-variant/40 space-y-5">
          <div>
            <h3 className="font-headline font-bold text-xl text-on-surface">UPI Payout & Consent Settings</h3>
            <p className="text-xs text-secondary mt-1">
              Sanctuary Pro members with a verified UPI ID receive instant zero-touch payouts.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-upi" className="text-xs font-bold text-secondary uppercase tracking-wider">
              UPI ID {profile.maskedUpiId ? `(Masked in receipts: ${profile.maskedUpiId})` : ''}
            </label>
            <input
              id="profile-upi"
              type="text"
              value={upiInput}
              onChange={(e) => setUpiInput(e.target.value)}
              placeholder="rahul.verma@okaxis"
              className="w-full bg-surface-container-low rounded-xl p-3.5 text-sm font-semibold text-on-surface"
            />
          </div>

          <div className="space-y-3">
            <ToggleRow
              label="Location Telemetry Consent"
              desc="Required for zero-touch weather triggers in your city"
              checked={Boolean(profile.locationPermission)}
              onToggle={() =>
                setProfile({ ...profile, locationPermission: !profile.locationPermission })
              }
            />
            <ToggleRow
              label="Instant Payout & Weather Alerts"
              desc="Receive live SSE push notifications"
              checked={Boolean(profile.notificationOptIn)}
              onToggle={() =>
                setProfile({ ...profile, notificationOptIn: !profile.notificationOptIn })
              }
            />
          </div>

          <div className="space-y-1.5 pt-2">
            <label className="text-xs font-bold text-secondary uppercase tracking-wider flex items-center gap-1.5">
              <Icons.Globe className="w-3.5 h-3.5" /> App Language
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { code: 'en', label: 'English' },
                  { code: 'hi', label: 'हिन्दी' },
                  { code: 'te', label: 'తెలుగు' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLanguage(opt.code)}
                  className={`min-h-[44px] rounded-xl text-xs font-bold transition-all ${
                    language === opt.code
                      ? 'bg-primary text-on-primary shadow'
                      : 'bg-surface-container-low text-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleSavePreferences}
            disabled={savingPrefs}
            className="w-full luminous-gradient text-white py-3.5 rounded-2xl font-bold text-sm min-h-[48px] disabled:opacity-50"
          >
            {savingPrefs ? 'Saving Preferences...' : t('profile.savePrefs')}
          </button>
        </div>

        {/* Cover Pause / Resume Card */}
        <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-sm border border-outline-variant/40 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-xl text-on-surface">Weekly Cover Status</h3>
              <span
                className={`text-xs font-extrabold uppercase px-3 py-1 rounded-full ${
                  policy?.status === 'ACTIVE'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : policy?.status === 'PAUSED'
                    ? 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {policy?.status || 'ACTIVE'}
              </span>
            </div>
            <p className="text-sm text-secondary leading-relaxed">
              Taking a week off delivery shifts? Pause your cover anytime. While paused,{' '}
              <strong>no weekly premium is charged</strong> and manual or zero-touch claims are suspended.
            </p>
            <div className="p-4 rounded-2xl bg-surface-container-low text-xs text-secondary space-y-1">
              <p>
                Coverage limit: <strong className="text-on-surface">₹{(policy?.coverageLimit || 35000).toLocaleString('en-IN')}</strong>
              </p>
              <p>
                Weekly premium: <strong className="text-on-surface">₹{policy?.dynamicPremium || 45}/week</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleCover}
            disabled={togglingCover}
            className={`w-full py-3.5 rounded-2xl font-bold text-sm min-h-[48px] flex items-center justify-center gap-2 transition-colors ${
              policy?.status === 'PAUSED'
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-amber-100 hover:bg-amber-200 text-amber-900 dark:bg-amber-950/70 dark:hover:bg-amber-900/70 dark:text-amber-200'
            }`}
          >
            {policy?.status === 'PAUSED' ? (
              <>
                <Icons.PlayCircle className="w-5 h-5" />
                {togglingCover ? 'Resuming Cover...' : t('profile.resumeCover')}
              </>
            ) : (
              <>
                <Icons.PauseCircle className="w-5 h-5" />
                {togglingCover ? 'Pausing Cover...' : t('profile.pauseCover')}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Behavioral & Activity Parameters */}
      <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-sm border border-outline-variant/40 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-headline font-bold text-xl text-on-surface">Behavioral & Activity Inputs</h3>
            <p className="text-xs text-secondary mt-1">
              Adjust your weekly driving & shift telemetry to update your risk tier and dynamic premium.
            </p>
          </div>
          <button
            onClick={handleRecalculate}
            disabled={saving}
            className="luminous-gradient text-white px-5 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 disabled:opacity-50 min-h-[44px]"
          >
            {saving ? <Icons.Loader2 className="w-4 h-4 animate-spin" /> : <Icons.SlidersHorizontal className="w-4 h-4" />}
            {saving ? 'Updating...' : 'Save & Recalculate Premium'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-surface-container-low rounded-2xl space-y-2">
            <label className="text-[10px] font-bold text-secondary uppercase tracking-widest">
              Safety Driving Score ({profile.behavioral?.safetyDrivingScore ?? 86}/100)
            </label>
            <input
              type="range"
              min={30}
              max={100}
              value={profile.behavioral?.safetyDrivingScore ?? 86}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  behavioral: { ...profile.behavioral, safetyDrivingScore: Number(e.target.value) },
                })
              }
              className="w-full accent-primary"
            />
          </div>
          <div className="p-4 bg-surface-container-low rounded-2xl space-y-2">
            <label className="text-[10px] font-bold text-secondary uppercase tracking-widest">
              Night Shift Ratio ({profile.behavioral?.nightShiftRatio ?? 20}%)
            </label>
            <input
              type="range"
              min={0}
              max={100}
              value={profile.behavioral?.nightShiftRatio ?? 20}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  behavioral: { ...profile.behavioral, nightShiftRatio: Number(e.target.value) },
                })
              }
              className="w-full accent-primary"
            />
          </div>
          <div className="p-4 bg-surface-container-low rounded-2xl space-y-2">
            <label className="text-[10px] font-bold text-secondary uppercase tracking-widest">
              Zone Risk Level
            </label>
            <select
              value={profile.behavioral?.zoneRiskLevel ?? 'Moderate'}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  behavioral: { ...profile.behavioral, zoneRiskLevel: e.target.value },
                })
              }
              className="w-full bg-surface-container-lowest rounded-xl p-2.5 text-sm font-bold text-on-surface"
            >
              <option value="Low">Low</option>
              <option value="Moderate">Moderate</option>
              <option value="High">High</option>
            </select>
          </div>
        </div>

        {message && (
          <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold px-4 py-3 rounded-xl">
            {message}
          </div>
        )}
      </div>

      {/* Nominee & Referral Program */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleSaveNominee}
          className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-sm border border-outline-variant/40 space-y-4"
        >
          <div>
            <h3 className="font-headline font-bold text-xl text-on-surface">Nominee Details</h3>
            <p className="text-xs text-secondary mt-0.5">
              Designated beneficiary for Personal Accident & Hospital Cash claims.
            </p>
          </div>
          <div className="space-y-3">
            <div>
              <label htmlFor="nominee-name" className="sr-only">
                Nominee Full Name
              </label>
              <input
                id="nominee-name"
                type="text"
                placeholder="Nominee Full Name"
                value={nominee.name}
                onChange={(e) => setNominee({ ...nominee, name: e.target.value })}
                className="w-full bg-surface-container-low rounded-xl p-3 text-sm font-semibold text-on-surface"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="nominee-relation" className="sr-only">
                  Relation
                </label>
                <input
                  id="nominee-relation"
                  type="text"
                  placeholder="Relation (e.g. Spouse)"
                  value={nominee.relation}
                  onChange={(e) => setNominee({ ...nominee, relation: e.target.value })}
                  className="w-full bg-surface-container-low rounded-xl p-3 text-sm font-semibold text-on-surface"
                />
              </div>
              <div>
                <label htmlFor="nominee-phone" className="sr-only">
                  Nominee Phone
                </label>
                <input
                  id="nominee-phone"
                  type="tel"
                  placeholder="10-digit Phone"
                  value={nominee.phone}
                  onChange={(e) => setNominee({ ...nominee, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                  className="w-full bg-surface-container-low rounded-xl p-3 text-sm font-semibold text-on-surface"
                />
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingNominee}
            className="w-full luminous-gradient text-white py-3 rounded-2xl font-bold text-sm min-h-[46px] disabled:opacity-50"
          >
            {savingNominee ? 'Saving Nominee...' : 'Save Nominee Details'}
          </button>
        </form>

        <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-sm border border-outline-variant/40 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-headline font-bold text-xl text-on-surface">Referral Program</h3>
              <p className="text-xs text-secondary mt-0.5">
                Earn ₹50 in your Wallet for both you & your friend once their first premium is collected.
              </p>
            </div>
            <Icons.Gift className="w-6 h-6 text-primary shrink-0" />
          </div>

          {referrals && (
            <>
              <div className="p-4 rounded-2xl bg-primary/5 border border-primary/15 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-secondary uppercase">Your Code</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(referrals.referralCode);
                      toast.success('Copied referral code');
                    }}
                    className="font-mono font-extrabold text-sm text-primary flex items-center gap-1"
                  >
                    {referrals.referralCode} <Icons.Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-secondary truncate">{referrals.shareLink}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(referrals.shareLink);
                      toast.success('Copied share link');
                    }}
                    className="text-primary font-bold shrink-0 flex items-center gap-1"
                  >
                    <Icons.Share2 className="w-3.5 h-3.5" /> Copy Link
                  </button>
                </div>
                <p className="text-[11px] font-semibold text-emerald-700">
                  Referred: {referrals.referredCount} • Bonus Earned: ₹{referrals.totalBonusEarned}
                </p>
              </div>

              {!referrals.referredByApplied && (
                <div className="flex gap-2">
                  <label htmlFor="referral-code-input" className="sr-only">
                    Referral code
                  </label>
                  <input
                    id="referral-code-input"
                    type="text"
                    placeholder="Have a friend's referral code?"
                    value={referralInput}
                    onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
                    className="flex-1 bg-surface-container-low rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-on-surface"
                  />
                  <button
                    type="button"
                    onClick={handleApplyReferral}
                    disabled={applyingReferral || !referralInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-primary text-white text-xs font-bold disabled:opacity-50"
                  >
                    {applyingReferral ? 'Applying...' : 'Apply'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

const ToggleRow = ({
  label,
  desc,
  checked,
  onToggle,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}) => (
  <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-surface-container-low">
    <div>
      <p className="text-sm font-bold text-on-surface">{label}</p>
      <p className="text-[11px] text-secondary">{desc}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`w-12 h-7 rounded-full transition-colors relative shrink-0 ${
        checked ? 'bg-primary' : 'bg-slate-300 dark:bg-slate-600'
      }`}
    >
      <span
        className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${
          checked ? 'left-6' : 'left-1'
        }`}
      />
    </button>
  </div>
);

const ProfileField = ({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactElement<{ className?: string }>;
}) => (
  <div className="flex items-center gap-4 p-4 bg-surface-container-low rounded-2xl">
    <div className="text-primary opacity-70">{React.cloneElement(icon, { className: 'w-5 h-5' })}</div>
    <div>
      <p className="text-[10px] font-bold text-secondary uppercase tracking-widest">{label}</p>
      <p className="font-bold text-on-surface">{value || 'Not set'}</p>
    </div>
  </div>
);

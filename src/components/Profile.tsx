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
          ? 'Cover paused: no weekly premium charged until resumed'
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
        `Updated behavioral telemetry: weekly premium is now ₹${res.policy.dynamicPremium}/wk (${res.policy.riskTier} Risk).`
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
      <div className="p-8 text-center space-y-4 insparx-card border-error-rule">
        <Icons.AlertTriangle className="w-8 h-8 text-error mx-auto" />
        <p className="text-error-ink font-semibold">{error || 'Profile unavailable.'}</p>
        <button
          type="button"
          onClick={loadProfile}
          className="px-5 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-sm font-semibold min-h-[44px] transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline font-bold text-2xl md:text-3xl text-ink tracking-tight">
            {t('profile.title')}
          </h1>
          <p className="text-ink-2 text-sm md:text-base mt-1">
            Manage your UPI payout handle, shift cover status, consents, and behavioral telemetry.
          </p>
        </div>
        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            className="self-start sm:self-auto flex items-center gap-2 px-4 py-2 rounded-lg bg-error-soft text-error-ink border border-error-rule font-semibold text-sm hover:opacity-90 transition-opacity min-h-[44px]"
          >
            <Icons.LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        )}
      </section>

      {/* Identity Card */}
      <div className="insparx-card p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-accent-soft flex items-center justify-center text-accent-text text-xl font-bold shrink-0">
              {profile.name?.charAt(0) || 'U'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-headline font-bold text-xl text-ink">{profile.name || 'InsparX Worker'}</h2>
                <span
                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-md ${
                    profile.role === 'admin' ? 'bg-brand-navy text-brand-navy-ink' : 'bg-accent-soft text-accent-text'
                  }`}
                >
                  {profile.role || 'worker'}
                </span>
              </div>
              <p className="text-ink-2 text-sm mt-0.5">
                {profile.city || 'Mumbai'}
                {profile.email ? `, ${profile.email}` : ''}
                {profile.phone ? `, +91 ${profile.phone}` : ''}
              </p>
            </div>
          </div>
          {policy && (
            <div className="bg-paper-2 border border-rule px-4 py-2.5 rounded-lg">
              <p className="text-xs font-medium text-ink-2">Active Policy</p>
              <p className="font-headline font-bold text-accent-text text-base tabular-nums">
                {policy.tier} ({policy.policyNumber})
              </p>
            </div>
          )}
        </div>

        <dl className="grid grid-cols-2 md:grid-cols-3 border border-rule rounded-lg overflow-hidden bg-paper-2 divide-y md:divide-y-0 md:divide-x divide-rule">
          <ProfileField label="Date of Birth" value={profile.dob} />
          <ProfileField label="Gender" value={profile.gender} />
          <ProfileField label="Platform" value={profile.platform} />
          <ProfileField label="Work Type" value={profile.workType} />
          <ProfileField label="Working Hours" value={`${profile.workingHours} hrs/day`} />
          <ProfileField label="Daily Earnings" value={`₹${profile.dailyEarnings}`} />
        </dl>
      </div>

      {/* UPI ID, Consents & Cover Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="insparx-card p-6 space-y-5">
          <div>
            <h3 className="font-headline font-bold text-lg text-ink">UPI Payout &amp; Consent Settings</h3>
            <p className="text-xs text-ink-2 mt-1">
              Sanctuary Pro members with a verified UPI ID receive instant zero-touch payouts.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-upi" className="block text-xs font-semibold text-ink-2">
              UPI ID {profile.maskedUpiId ? `(Masked in receipts: ${profile.maskedUpiId})` : ''}
            </label>
            <input
              id="profile-upi"
              type="text"
              value={upiInput}
              onChange={(e) => setUpiInput(e.target.value)}
              placeholder="rahul.verma@okaxis"
              className="w-full insparx-input px-3.5 text-sm font-medium"
            />
          </div>

          <div className="divide-y divide-rule border border-rule rounded-lg bg-paper-2">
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

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-ink-2 flex items-center gap-1.5">
              <Icons.Globe className="w-3.5 h-3.5" />
              <span>App Language</span>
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
                  className={`min-h-[42px] rounded-lg text-xs font-semibold border transition-colors ${
                    language === opt.code
                      ? 'bg-accent text-accent-ink border-accent'
                      : 'bg-paper-2 text-ink-2 border-rule hover:text-ink'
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
            className="w-full bg-accent hover:bg-accent-hover text-accent-ink py-3 rounded-lg font-semibold text-sm min-h-[44px] disabled:opacity-55 transition-colors"
          >
            {savingPrefs ? 'Saving Preferences…' : t('profile.savePrefs')}
          </button>
        </div>

        {/* Cover Pause / Resume Card */}
        <div className="insparx-card p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-lg text-ink">Weekly Cover Status</h3>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-md ${
                  policy?.status === 'ACTIVE'
                    ? 'bg-success-soft text-success-ink'
                    : policy?.status === 'PAUSED'
                    ? 'bg-paper-3 text-ink-2'
                    : 'bg-warning-soft text-warning-ink'
                }`}
              >
                {policy?.status || 'ACTIVE'}
              </span>
            </div>
            <p className="text-sm text-ink-2 leading-relaxed">
              Taking a week off delivery shifts? Pause your cover anytime. While paused,{' '}
              <strong className="text-ink">no weekly premium is charged</strong> and manual or zero-touch claims are suspended.
            </p>
            <dl className="p-4 rounded-lg bg-paper-2 border border-rule text-xs space-y-2 tabular-nums">
              <div className="flex justify-between">
                <dt className="text-ink-2">Coverage limit</dt>
                <dd className="font-semibold text-ink">₹{(policy?.coverageLimit || 35000).toLocaleString('en-IN')}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-2">Weekly premium</dt>
                <dd className="font-semibold text-ink">₹{policy?.dynamicPremium || 45}/week</dd>
              </div>
            </dl>
          </div>

          <button
            type="button"
            onClick={handleToggleCover}
            disabled={togglingCover}
            className={`w-full py-3 rounded-lg font-semibold text-sm min-h-[44px] flex items-center justify-center gap-2 transition-colors ${
              policy?.status === 'PAUSED'
                ? 'bg-success hover:bg-success-ink text-accent-ink'
                : 'bg-warning-soft text-warning-ink border border-warning-rule'
            }`}
          >
            {policy?.status === 'PAUSED' ? (
              <>
                <Icons.PlayCircle className="w-4 h-4" />
                <span>{togglingCover ? 'Resuming Cover…' : t('profile.resumeCover')}</span>
              </>
            ) : (
              <>
                <Icons.PauseCircle className="w-4 h-4" />
                <span>{togglingCover ? 'Pausing Cover…' : t('profile.pauseCover')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Behavioral & Activity Parameters */}
      <div className="insparx-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-headline font-bold text-lg text-ink">Behavioral &amp; Activity Inputs</h3>
            <p className="text-xs text-ink-2 mt-0.5">
              Adjust your weekly driving and shift telemetry to update your risk tier and dynamic premium.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRecalculate}
            disabled={saving}
            className="bg-accent hover:bg-accent-hover text-accent-ink px-4 py-2.5 rounded-lg font-semibold text-xs flex items-center gap-2 disabled:opacity-55 min-h-[42px] transition-colors self-start sm:self-auto"
          >
            {saving ? <Icons.Loader2 className="w-4 h-4 animate-spin" /> : <Icons.SlidersHorizontal className="w-4 h-4" />}
            <span>{saving ? 'Updating…' : 'Save & Recalculate Premium'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-paper-2 border border-rule rounded-lg space-y-2">
            <label className="block text-xs font-semibold text-ink-2 tabular-nums">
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
              className="w-full accent-accent"
            />
          </div>
          <div className="p-4 bg-paper-2 border border-rule rounded-lg space-y-2">
            <label className="block text-xs font-semibold text-ink-2 tabular-nums">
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
              className="w-full accent-accent"
            />
          </div>
          <div className="p-4 bg-paper-2 border border-rule rounded-lg space-y-2">
            <label className="block text-xs font-semibold text-ink-2">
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
              className="w-full insparx-input px-3 text-sm font-semibold bg-surface"
            >
              <option value="Low">Low</option>
              <option value="Moderate">Moderate</option>
              <option value="High">High</option>
            </select>
          </div>
        </div>

        {message && (
          <div className="bg-success-soft border border-success-rule text-success-ink text-xs font-semibold px-4 py-3 rounded-lg">
            {message}
          </div>
        )}
      </div>

      {/* Nominee & Referral Program */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={handleSaveNominee} className="insparx-card p-6 space-y-4">
          <div>
            <h3 className="font-headline font-bold text-lg text-ink">Nominee Details</h3>
            <p className="text-xs text-ink-2 mt-0.5">
              Designated beneficiary for Personal Accident &amp; Hospital Cash claims.
            </p>
          </div>
          <div className="space-y-3">
            <div>
              <label htmlFor="nominee-name" className="block text-xs font-semibold text-ink-2 mb-1">
                Nominee Full Name
              </label>
              <input
                id="nominee-name"
                type="text"
                placeholder="Sunita Verma"
                value={nominee.name}
                onChange={(e) => setNominee({ ...nominee, name: e.target.value })}
                className="w-full insparx-input px-3.5 text-sm font-medium"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="nominee-relation" className="block text-xs font-semibold text-ink-2 mb-1">
                  Relation
                </label>
                <input
                  id="nominee-relation"
                  type="text"
                  placeholder="Spouse"
                  value={nominee.relation}
                  onChange={(e) => setNominee({ ...nominee, relation: e.target.value })}
                  className="w-full insparx-input px-3.5 text-sm font-medium"
                />
              </div>
              <div>
                <label htmlFor="nominee-phone" className="block text-xs font-semibold text-ink-2 mb-1">
                  Nominee Phone
                </label>
                <input
                  id="nominee-phone"
                  type="tel"
                  placeholder="9876543210"
                  value={nominee.phone}
                  onChange={(e) => setNominee({ ...nominee, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                  className="w-full insparx-input px-3.5 text-sm font-medium tabular-nums"
                />
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingNominee}
            className="w-full bg-accent hover:bg-accent-hover text-accent-ink py-3 rounded-lg font-semibold text-sm min-h-[44px] disabled:opacity-55 transition-colors"
          >
            {savingNominee ? 'Saving Nominee…' : 'Save Nominee Details'}
          </button>
        </form>

        <div className="insparx-card p-6 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-headline font-bold text-lg text-ink">Referral Program</h3>
              <p className="text-xs text-ink-2 mt-0.5">
                Earn ₹50 in your Wallet for both you and your friend once their first premium is collected.
              </p>
            </div>
            <Icons.Gift className="w-5 h-5 text-accent-text shrink-0" />
          </div>

          {referrals && (
            <>
              <div className="p-4 rounded-lg bg-paper-2 border border-rule space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink-2">Your Code</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(referrals.referralCode);
                      toast.success('Copied referral code');
                    }}
                    className="font-mono font-bold text-sm text-accent-text flex items-center gap-1"
                  >
                    <span>{referrals.referralCode}</span>
                    <Icons.Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-2 truncate">{referrals.shareLink}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(referrals.shareLink);
                      toast.success('Copied share link');
                    }}
                    className="text-accent-text font-semibold shrink-0 flex items-center gap-1"
                  >
                    <Icons.Share2 className="w-3.5 h-3.5" />
                    <span>Copy Link</span>
                  </button>
                </div>
                <p className="text-xs font-semibold text-success-ink tabular-nums">
                  Referred: {referrals.referredCount}, Bonus Earned: ₹{referrals.totalBonusEarned}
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
                    placeholder="Have a friend’s referral code?"
                    value={referralInput}
                    onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
                    className="flex-1 insparx-input px-3.5 text-sm font-mono font-semibold"
                  />
                  <button
                    type="button"
                    onClick={handleApplyReferral}
                    disabled={applyingReferral || !referralInput.trim()}
                    className="px-4 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-xs font-semibold disabled:opacity-55 transition-colors"
                  >
                    {applyingReferral ? 'Applying…' : 'Apply'}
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
  <div className="flex items-center justify-between gap-4 p-4">
    <div>
      <p className="text-sm font-semibold text-ink">{label}</p>
      <p className="text-xs text-ink-2">{desc}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${
        checked ? 'bg-accent' : 'bg-rule-2'
      }`}
    >
      <span
        className={`block w-4 h-4 rounded-full bg-surface transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

const ProfileField = ({ label, value }: { label: string; value: string }) => (
  <div className="p-3.5">
    <dt className="text-xs font-medium text-ink-2">{label}</dt>
    <dd className="font-semibold text-sm text-ink mt-0.5 tabular-nums">{value || 'Not set'}</dd>
  </div>
);

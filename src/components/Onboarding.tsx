import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import { Icons } from './Icons';
import { api } from '../services/api';

interface OnboardingProps {
  initialName?: string;
  onComplete: () => void;
}

export const Onboarding: React.FC<OnboardingProps> = ({ initialName = '', onComplete }) => {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: initialName,
    dob: '',
    gender: '',
    city: 'Mumbai',
    platform: 'Swiggy',
    workType: 'Full-Time',
    workingHours: '8',
    dailyEarnings: '850',
    locationPermission: true,
    notificationOptIn: true,
    behavioral: {
      avgDailyTrips: 18,
      nightShiftRatio: 20,
      safetyDrivingScore: 86,
      harshBrakingEvents: 2,
      zoneRiskLevel: 'Moderate' as 'Low' | 'Moderate' | 'High',
      weatherExposureHours: 6,
    },
  });

  const totalSteps = 4;

  useEffect(() => {
    const timer = setTimeout(() => {
      if (formData.name) {
        api.autosaveProfile(formData).catch(() => {});
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [formData]);

  const handleNext = async () => {
    setError(null);
    if (step < totalSteps) {
      setStep(step + 1);
    } else {
      setLoading(true);
      try {
        await api.registerProfile(formData);
        onComplete();
      } catch (err) {
        const msg = (err as Error).message || 'Registration failed';
        setError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    }
  };

  const handleBack = () => {
    if (step > 1) setStep(step - 1);
  };

  const updateField = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const updateBehavioral = (field: string, value: any) => {
    setFormData((prev) => ({
      ...prev,
      behavioral: { ...prev.behavioral, [field]: value },
    }));
  };

  const renderStep = () => {
    switch (step) {
      case 1:
        return (
          <motion.div
            key="step1"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="space-y-5"
          >
            <div className="space-y-1">
              <h2 className="text-xl font-headline font-bold text-ink">Personal Details</h2>
              <p className="text-ink-2 text-sm">Set up your rider policy profile.</p>
            </div>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="onb-name" className="block text-xs font-semibold text-ink-2">
                  Full Name
                </label>
                <input
                  id="onb-name"
                  type="text"
                  autoComplete="name"
                  value={formData.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full insparx-input px-3.5 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="onb-dob" className="block text-xs font-semibold text-ink-2">
                  Date of Birth
                </label>
                <input
                  id="onb-dob"
                  type="date"
                  value={formData.dob}
                  onChange={(e) => updateField('dob', e.target.value)}
                  className="w-full insparx-input px-3.5 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink-2">Gender</label>
                <div className="grid grid-cols-3 gap-2.5">
                  {['Male', 'Female', 'Other'].map((g) => (
                    <button
                      type="button"
                      key={g}
                      onClick={() => updateField('gender', g)}
                      className={`min-h-[44px] px-3 rounded-lg text-sm font-semibold border transition-colors ${
                        formData.gender === g
                          ? 'bg-accent text-accent-ink border-accent'
                          : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3 hover:text-ink'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        );
      case 2:
        return (
          <motion.div
            key="step2"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="space-y-5"
          >
            <div className="space-y-1">
              <h2 className="text-xl font-headline font-bold text-ink">Work Details</h2>
              <p className="text-ink-2 text-sm">Tell us about your gig platform and delivery zone.</p>
            </div>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="onb-city" className="block text-xs font-semibold text-ink-2">
                  City
                </label>
                <input
                  id="onb-city"
                  type="text"
                  value={formData.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  placeholder="e.g. Mumbai"
                  className="w-full insparx-input px-3.5 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="onb-platform" className="block text-xs font-semibold text-ink-2">
                  Primary Platform
                </label>
                <select
                  id="onb-platform"
                  value={formData.platform}
                  onChange={(e) => updateField('platform', e.target.value)}
                  className="w-full insparx-input px-3.5 text-sm"
                >
                  <option value="">Select Platform</option>
                  <option value="Swiggy">Swiggy</option>
                  <option value="Zomato">Zomato</option>
                  <option value="Uber">Uber</option>
                  <option value="Ola">Ola</option>
                  <option value="Dunzo">Dunzo</option>
                  <option value="Zepto">Zepto</option>
                  <option value="Blinkit">Blinkit</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink-2">Work Type</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {['Part-time', 'Full-Time'].map((t) => (
                    <button
                      type="button"
                      key={t}
                      onClick={() => updateField('workType', t)}
                      className={`min-h-[44px] px-3 rounded-lg text-sm font-semibold border transition-colors ${
                        formData.workType === t
                          ? 'bg-accent text-accent-ink border-accent'
                          : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3 hover:text-ink'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        );
      case 3:
        return (
          <motion.div
            key="step3"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="space-y-5"
          >
            <div className="space-y-1">
              <h2 className="text-xl font-headline font-bold text-ink">Activity &amp; Behavioral Baseline</h2>
              <p className="text-ink-2 text-sm">
                Used to compute your risk tier and dynamic weekly premium.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="onb-hours" className="block text-xs font-semibold text-ink-2">
                  Hours / Day
                </label>
                <input
                  id="onb-hours"
                  type="number"
                  min={1}
                  max={16}
                  value={formData.workingHours}
                  onChange={(e) => updateField('workingHours', e.target.value)}
                  className="w-full insparx-input px-3.5 text-sm tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="onb-earnings" className="block text-xs font-semibold text-ink-2">
                  Daily Earnings (₹)
                </label>
                <input
                  id="onb-earnings"
                  type="number"
                  min={100}
                  max={10000}
                  value={formData.dailyEarnings}
                  onChange={(e) => updateField('dailyEarnings', e.target.value)}
                  className="w-full insparx-input px-3.5 text-sm tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="onb-trips" className="block text-xs font-semibold text-ink-2">
                  Avg Daily Trips
                </label>
                <input
                  id="onb-trips"
                  type="number"
                  min={1}
                  max={80}
                  value={formData.behavioral.avgDailyTrips}
                  onChange={(e) => updateBehavioral('avgDailyTrips', Number(e.target.value))}
                  className="w-full insparx-input px-3.5 text-sm tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="onb-night" className="block text-xs font-semibold text-ink-2">
                  Night Shift %
                </label>
                <input
                  id="onb-night"
                  type="number"
                  min={0}
                  max={100}
                  value={formData.behavioral.nightShiftRatio}
                  onChange={(e) => updateBehavioral('nightShiftRatio', Number(e.target.value))}
                  className="w-full insparx-input px-3.5 text-sm tabular-nums"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-2">
                Primary Operating Zone Risk
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {(['Low', 'Moderate', 'High'] as const).map((z) => (
                  <button
                    type="button"
                    key={z}
                    onClick={() => updateBehavioral('zoneRiskLevel', z)}
                    className={`min-h-[44px] px-3 rounded-lg text-sm font-semibold border transition-colors ${
                      formData.behavioral.zoneRiskLevel === z
                        ? 'bg-accent text-accent-ink border-accent'
                        : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3 hover:text-ink'
                    }`}
                  >
                    {z}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        );
      case 4:
        return (
          <motion.div
            key="step4"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="space-y-5"
          >
            <div className="space-y-1">
              <h2 className="text-xl font-headline font-bold text-ink">Telemetry Permissions</h2>
              <p className="text-ink-2 text-sm">Enable automated weather &amp; route verification for zero-touch payouts.</p>
            </div>
            <div className="divide-y divide-rule border border-rule rounded-xl overflow-hidden bg-paper-2">
              <div className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="bg-accent-soft p-2.5 rounded-lg text-accent-text shrink-0">
                    <Icons.MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-ink text-sm">Location Telemetry</h3>
                    <p className="text-xs text-ink-2">Required for hyper-local rain &amp; disruption triggers.</p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={formData.locationPermission}
                  aria-label="Location Telemetry"
                  onClick={() => updateField('locationPermission', !formData.locationPermission)}
                  className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${
                    formData.locationPermission ? 'bg-accent' : 'bg-rule-2'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 bg-surface rounded-full transition-transform ${
                      formData.locationPermission ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
              <div className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="bg-accent-soft p-2.5 rounded-lg text-accent-text shrink-0">
                    <Icons.Bell className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-ink text-sm">Instant Payout Alerts</h3>
                    <p className="text-xs text-ink-2">Real-time notifications for approved claims.</p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={formData.notificationOptIn}
                  aria-label="Instant Payout Alerts"
                  onClick={() => updateField('notificationOptIn', !formData.notificationOptIn)}
                  className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${
                    formData.notificationOptIn ? 'bg-accent' : 'bg-rule-2'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 bg-surface rounded-full transition-transform ${
                      formData.notificationOptIn ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </motion.div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-paper flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-xl insparx-card p-6 sm:p-8 flex flex-col">
        <div className="flex justify-between items-center mb-6 pb-4 border-b border-rule">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-accent rounded-lg flex items-center justify-center text-accent-ink">
              <Icons.Shield className="w-4 h-4" />
            </div>
            <span className="font-headline font-bold text-lg tracking-tight text-ink">InsparX</span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold text-ink-2 tabular-nums">
              Step {step} of {totalSteps}
            </span>
            <div className="flex gap-1">
              {[1, 2, 3, 4].map((s) => (
                <div
                  key={s}
                  className={`h-1.5 w-5 rounded-full transition-colors ${
                    s <= step ? 'bg-accent' : 'bg-rule'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex-1">
          <AnimatePresence mode="wait">{renderStep()}</AnimatePresence>
        </div>

        {error && (
          <div role="alert" className="mt-4 bg-error-soft border border-error-rule text-error-ink text-xs font-semibold px-4 py-3 rounded-lg">
            {error}
          </div>
        )}

        <div className="mt-8 flex gap-3">
          {step > 1 && (
            <button
              type="button"
              onClick={handleBack}
              className="flex-1 bg-paper-2 hover:bg-paper-3 text-ink border border-rule py-3 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 min-h-[44px] transition-colors"
            >
              <Icons.ArrowLeft className="w-4 h-4" />
              Back
            </button>
          )}
          <button
            type="button"
            onClick={handleNext}
            disabled={loading || (step === 1 && !formData.name.trim()) || (step === 2 && (!formData.city.trim() || !formData.platform))}
            className="flex-[2] bg-accent hover:bg-accent-hover text-accent-ink py-3 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-55 min-h-[44px] transition-colors"
          >
            {loading ? 'Provisioning Policy…' : step === totalSteps ? 'Complete Setup' : 'Continue'}
            {!loading && <Icons.ArrowRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};

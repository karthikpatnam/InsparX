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
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="space-y-6"
          >
            <div className="space-y-2">
              <h2 className="text-2xl font-headline font-bold text-on-surface">Personal Details</h2>
              <p className="text-secondary text-sm">Let's start with the basics to set up your policy profile.</p>
            </div>
            <div className="space-y-4">
              <div className="space-y-1">
                <label htmlFor="onb-name" className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">
                  Full Name
                </label>
                <input
                  id="onb-name"
                  type="text"
                  autoComplete="name"
                  value={formData.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full bg-surface-container-low border border-outline-variant/50 rounded-2xl p-4 text-on-surface focus:ring-2 focus:ring-primary transition-all"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="onb-dob" className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">
                  Date of Birth
                </label>
                <input
                  id="onb-dob"
                  type="date"
                  value={formData.dob}
                  onChange={(e) => updateField('dob', e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/50 rounded-2xl p-4 text-on-surface focus:ring-2 focus:ring-primary transition-all"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">Gender</label>
                <div className="grid grid-cols-3 gap-3">
                  {['Male', 'Female', 'Other'].map((g) => (
                    <button
                      type="button"
                      key={g}
                      onClick={() => updateField('gender', g)}
                      className={`p-3 rounded-xl text-sm font-bold transition-all ${
                        formData.gender === g
                          ? 'bg-primary text-white shadow-lg'
                          : 'bg-surface-container-low text-secondary hover:bg-surface-container-high'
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
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="space-y-6"
          >
            <div className="space-y-2">
              <h2 className="text-2xl font-headline font-bold text-on-surface">Work Details</h2>
              <p className="text-secondary text-sm">Tell us about your gig platform and delivery zone.</p>
            </div>
            <div className="space-y-4">
              <div className="space-y-1">
                <label htmlFor="onb-city" className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">
                  City
                </label>
                <input
                  id="onb-city"
                  type="text"
                  value={formData.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  placeholder="e.g. Mumbai"
                  className="w-full bg-surface-container-low border border-outline-variant/50 rounded-2xl p-4 text-on-surface focus:ring-2 focus:ring-primary transition-all"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="onb-platform" className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">
                  Primary Platform
                </label>
                <select
                  id="onb-platform"
                  value={formData.platform}
                  onChange={(e) => updateField('platform', e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/50 rounded-2xl p-4 text-on-surface focus:ring-2 focus:ring-primary transition-all appearance-none"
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
              <div className="space-y-1">
                <label className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">Work Type</label>
                <div className="grid grid-cols-2 gap-3">
                  {['Part-time', 'Full-Time'].map((t) => (
                    <button
                      type="button"
                      key={t}
                      onClick={() => updateField('workType', t)}
                      className={`p-3 rounded-xl text-sm font-bold transition-all ${
                        formData.workType === t
                          ? 'bg-primary text-white shadow-lg'
                          : 'bg-surface-container-low text-secondary hover:bg-surface-container-high'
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
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="space-y-6"
          >
            <div className="space-y-2">
              <h2 className="text-2xl font-headline font-bold text-on-surface">Activity & Behavioral Baseline</h2>
              <p className="text-secondary text-sm">
                Used by our AI engine to compute your risk tier and dynamic weekly premium.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="onb-hours" className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">
                  Hours / Day
                </label>
                <input
                  id="onb-hours"
                  type="number"
                  min={1}
                  max={16}
                  value={formData.workingHours}
                  onChange={(e) => updateField('workingHours', e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/50 rounded-2xl p-4 text-on-surface"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="onb-earnings" className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">
                  Daily Earnings (₹)
                </label>
                <input
                  id="onb-earnings"
                  type="number"
                  min={100}
                  max={10000}
                  value={formData.dailyEarnings}
                  onChange={(e) => updateField('dailyEarnings', e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant/50 rounded-2xl p-4 text-on-surface"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="onb-trips" className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">
                  Avg Daily Trips
                </label>
                <input
                  id="onb-trips"
                  type="number"
                  min={1}
                  max={80}
                  value={formData.behavioral.avgDailyTrips}
                  onChange={(e) => updateBehavioral('avgDailyTrips', Number(e.target.value))}
                  className="w-full bg-surface-container-low border border-outline-variant/50 rounded-2xl p-4 text-on-surface"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="onb-night" className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">
                  Night Shift %
                </label>
                <input
                  id="onb-night"
                  type="number"
                  min={0}
                  max={100}
                  value={formData.behavioral.nightShiftRatio}
                  onChange={(e) => updateBehavioral('nightShiftRatio', Number(e.target.value))}
                  className="w-full bg-surface-container-low border border-outline-variant/50 rounded-2xl p-4 text-on-surface"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-secondary uppercase tracking-widest pl-1">
                Primary Operating Zone Risk
              </label>
              <div className="grid grid-cols-3 gap-3">
                {(['Low', 'Moderate', 'High'] as const).map((z) => (
                  <button
                    type="button"
                    key={z}
                    onClick={() => updateBehavioral('zoneRiskLevel', z)}
                    className={`p-3 rounded-xl text-sm font-bold transition-all ${
                      formData.behavioral.zoneRiskLevel === z
                        ? 'bg-primary text-white shadow-lg'
                        : 'bg-surface-container-low text-secondary hover:bg-surface-container-high'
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
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="space-y-6"
          >
            <div className="space-y-2">
              <h2 className="text-2xl font-headline font-bold text-on-surface">Telemetry Permissions</h2>
              <p className="text-secondary text-sm">Enable automated weather & route verification for zero-touch payouts.</p>
            </div>
            <div className="space-y-4">
              <div className="bg-surface-container-low p-5 rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="bg-primary/10 p-3 rounded-xl text-primary">
                    <Icons.MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-on-surface text-sm">Location Telemetry</h4>
                    <p className="text-[11px] text-secondary">Required for hyper-local rain & disruption triggers.</p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={formData.locationPermission}
                  aria-label="Location Telemetry"
                  onClick={() => updateField('locationPermission', !formData.locationPermission)}
                  className={`w-12 h-6 rounded-full transition-all relative ${
                    formData.locationPermission ? 'bg-primary' : 'bg-outline-variant'
                  }`}
                >
                  <div
                    className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${
                      formData.locationPermission ? 'left-7' : 'left-1'
                    }`}
                  ></div>
                </button>
              </div>
              <div className="bg-surface-container-low p-5 rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="bg-primary/10 p-3 rounded-xl text-primary">
                    <Icons.Bell className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-on-surface text-sm">Instant Payout Alerts</h4>
                    <p className="text-[11px] text-secondary">Real-time notifications for approved claims.</p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={formData.notificationOptIn}
                  aria-label="Instant Payout Alerts"
                  onClick={() => updateField('notificationOptIn', !formData.notificationOptIn)}
                  className={`w-12 h-6 rounded-full transition-all relative ${
                    formData.notificationOptIn ? 'bg-primary' : 'bg-outline-variant'
                  }`}
                >
                  <div
                    className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${
                      formData.notificationOptIn ? 'left-7' : 'left-1'
                    }`}
                  ></div>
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
    <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-xl insparx-card p-6 sm:p-10 flex flex-col">
        <div className="flex justify-between items-center mb-8">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-primary rounded-xl flex items-center justify-center text-white">
              <Icons.Shield className="w-5 h-5" />
            </div>
            <span className="font-headline font-extrabold text-lg tracking-tight text-on-surface">InsparX</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-secondary">Step {step}/{totalSteps}</span>
            <div className="flex gap-1">
              {[1, 2, 3, 4].map((s) => (
                <div
                  key={s}
                  className={`h-1.5 rounded-full transition-all ${s <= step ? 'w-6 bg-primary' : 'w-2 bg-outline-variant'}`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex-1">
          <AnimatePresence mode="wait">{renderStep()}</AnimatePresence>
        </div>

        {error && (
          <div role="alert" className="mt-4 bg-error-container text-error text-xs font-bold px-4 py-3 rounded-xl">
            {error}
          </div>
        )}

        <div className="mt-8 flex gap-3">
          {step > 1 && (
            <button
              type="button"
              onClick={handleBack}
              className="flex-1 bg-surface-container-high text-on-surface py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 min-h-[48px]"
            >
              <Icons.ArrowLeft className="w-4 h-4" />
              Back
            </button>
          )}
          <button
            type="button"
            onClick={handleNext}
            disabled={loading || (step === 1 && !formData.name.trim()) || (step === 2 && (!formData.city.trim() || !formData.platform))}
            className="flex-[2] bg-primary hover:bg-primary-container text-on-primary py-3.5 rounded-2xl font-bold text-sm shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 min-h-[48px]"
          >
            {loading ? 'Provisioning Policy...' : step === totalSteps ? 'Complete Setup' : 'Continue'}
            {!loading && <Icons.ArrowRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};

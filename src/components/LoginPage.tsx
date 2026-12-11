import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Icons } from './Icons';
import { api } from '../services/api';

interface LoginPageProps {
  onLogin: (user?: {
    name?: string;
    email?: string;
    phone?: string;
    role?: 'worker' | 'admin' | 'partner';
    onboarded?: boolean;
  }) => void;
}

type AuthMethod = 'email' | 'otp';
type EmailMode = 'signin' | 'signup';

export const LoginPage: React.FC<LoginPageProps> = ({ onLogin }) => {
  const [authMethod, setAuthMethod] = useState<AuthMethod>('email');
  const [emailMode, setEmailMode] = useState<EmailMode>('signin');

  // Email / Password state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [optionalPhone, setOptionalPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Mobile OTP state
  const [otpStep, setOtpStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [demoOtp, setDemoOtp] = useState<string | null>(null);
  const [resendTimer, setResendTimer] = useState(0);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [quickLoading, setQuickLoading] = useState<'worker' | 'admin' | 'partner' | null>(null);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setTimeout(() => setResendTimer((prev) => prev - 1), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  const switchMethod = (method: AuthMethod) => {
    setAuthMethod(method);
    setError(null);
  };

  const switchEmailMode = (mode: EmailMode) => {
    setEmailMode(mode);
    setError(null);
  };

  const handleQuickLogin = async (preset: 'worker' | 'admin' | 'partner') => {
    setError(null);
    setAuthMethod('email');
    setEmailMode('signin');
    const creds =
      preset === 'admin'
        ? { email: 'admin@insparx.in', password: 'Admin@1234' }
        : preset === 'partner'
        ? { email: 'partner@insparx.in', password: 'Partner@1234' }
        : { email: 'demo.worker@insparx.in', password: 'Demo@1234' };

    setEmail(creds.email);
    setPassword(creds.password);
    setQuickLoading(preset);

    try {
      const res = await api.loginWithEmail(creds);
      if (res.success) {
        onLogin(res.user);
      } else {
        setError(res.message || 'Quick sign in failed.');
      }
    } catch (err) {
      setError((err as Error).message || 'Unable to sign in.');
    } finally {
      setQuickLoading(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (emailMode === 'signup') {
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        setError('Password must be at least 8 characters with a letter and a number.');
        return;
      }
      if (!name.trim()) {
        setError('Enter your full name to create an account.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (optionalPhone && optionalPhone.length !== 10) {
        setError('Enter a 10-digit mobile number or leave it blank.');
        return;
      }
    } else if (!password) {
      setError('Enter your password.');
      return;
    }

    setLoading(true);
    try {
      const res =
        emailMode === 'signup'
          ? await api.registerWithEmail({
              name: name.trim(),
              email: trimmedEmail,
              password,
              phone: optionalPhone || undefined,
            })
          : await api.loginWithEmail({
              email: trimmedEmail,
              password,
            });

      if (res.success) {
        onLogin(res.user);
      } else {
        setError(res.message || 'Sign in failed.');
      }
    } catch (err) {
      setError((err as Error).message || 'Could not reach authentication server.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async () => {
    setError(null);
    if (phone.length !== 10) {
      setError('Enter a valid 10-digit mobile number.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.sendOTP(phone);
      if (res.success) {
        setDemoOtp(res.demoOtp || null);
        setOtpStep('otp');
        setResendTimer(30);
      }
    } catch (err) {
      setError((err as Error).message || 'Could not send verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (otpStep === 'phone') {
      await handleSendOtp();
      return;
    }

    const code = otp.join('');
    if (code.length !== 6) {
      setError('Enter all 6 digits of your verification code.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.verifyOTP(phone, code);
      if (res.success) {
        onLogin(res.user);
      } else {
        setError(res.message || 'Invalid verification code.');
      }
    } catch (err) {
      setError((err as Error).message || 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) {
      e.preventDefault();
      setOtp(pasted.split(''));
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-4 sm:p-6 md:p-10">
      <div className="w-full max-w-[1120px] grid grid-cols-1 lg:grid-cols-12 bg-white rounded-[32px] overflow-hidden shadow-[0_24px_70px_rgba(8,22,51,0.10)] border border-[#E2E8F0]">
        {/* Left Corridor Telemetry Stage */}
        <div className="hidden lg:flex lg:col-span-5 bg-[#081633] text-white p-10 xl:p-12 flex-col justify-between relative overflow-hidden">
          {/* Subtle architectural route grid */}
          <div
            className="absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                'linear-gradient(to right, #93C5FD 1px, transparent 1px), linear-gradient(to bottom, #93C5FD 1px, transparent 1px)',
              backgroundSize: '36px 36px',
            }}
          />
          <div className="absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-[#1D4ED8]/30 blur-3xl pointer-events-none" />

          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-10">
              <div className="w-10 h-10 rounded-xl bg-[#1D4ED8] flex items-center justify-center shadow-lg shadow-[#1D4ED8]/40">
                <Icons.Shield className="w-5 h-5 text-white" />
              </div>
              <span className="font-headline font-extrabold text-xl tracking-tight">InsparX</span>
            </div>

            <h1 className="font-headline text-3xl xl:text-4xl font-extrabold tracking-tight leading-[1.15] max-w-[16ch]">
              Protection built for every shift on the road.
            </h1>
            <p className="mt-4 text-slate-300 text-sm leading-relaxed max-w-[36ch]">
              Dynamic weekly coverage calibrated to your riding score, weather disruptions, and delivery corridor.
            </p>
          </div>

          {/* Live Route & Parametric Shield Widget */}
          <div className="relative z-10 my-8 rounded-2xl bg-[#0F244D]/90 border border-white/10 p-5 backdrop-blur-md">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-semibold text-slate-200">Andheri East Corridor</span>
              </div>
              <span className="text-xs font-semibold text-emerald-300 bg-emerald-500/15 px-2.5 py-0.5 rounded-full">
                Shield active
              </span>
            </div>

            <svg viewBox="0 0 280 76" className="w-full h-16 mb-3" fill="none" aria-hidden="true">
              <path
                d="M12 58 C 68 18, 128 66, 184 28 C 218 6, 246 32, 268 20"
                stroke="rgba(147,197,253,0.3)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="6 6"
              />
              <path
                d="M12 58 C 68 18, 128 66, 184 28"
                stroke="#38BDF8"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <circle cx="12" cy="58" r="5" fill="#38BDF8" />
              <circle cx="184" cy="28" r="6" fill="#10B981" />
              <circle cx="184" cy="28" r="11" stroke="#10B981" strokeOpacity="0.35" strokeWidth="2" />
              <circle cx="268" cy="20" r="4" fill="#93C5FD" />
            </svg>

            <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/10">
              <div>
                <p className="text-[11px] text-slate-400">Weekly rate</p>
                <p className="font-headline font-bold text-base text-white">₹45/wk</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Safety index</p>
                <p className="font-headline font-bold text-base text-emerald-300">91/100</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">UPI payout</p>
                <p className="font-headline font-bold text-base text-sky-300">&lt; 60s</p>
              </div>
            </div>
          </div>

          <p className="relative z-10 text-xs text-slate-400 leading-relaxed">
            Covers rainstorms, road closures, and heat stress for Swiggy, Zomato, Uber, and Blinkit partners.
          </p>
        </div>

        {/* Right Sign-In / Sign-Up Form Stage */}
        <div className="lg:col-span-7 p-6 sm:p-10 md:p-12 flex flex-col justify-center">
          {/* Mobile Brand Header */}
          <div className="flex items-center justify-between mb-6 lg:hidden">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#1D4ED8] flex items-center justify-center">
                <Icons.Shield className="w-5 h-5 text-white" />
              </div>
              <span className="font-headline font-extrabold text-xl text-[#081633]">InsparX</span>
            </div>
            <span className="text-xs font-semibold text-[#1D4ED8] bg-blue-50 px-3 py-1 rounded-full">
              JWT secured
            </span>
          </div>

          <div className="mb-6">
            <h2 className="font-headline text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">
              {authMethod === 'otp'
                ? otpStep === 'phone'
                  ? 'Sign in with mobile OTP'
                  : 'Enter verification code'
                : emailMode === 'signin'
                ? 'Sign in to your account'
                : 'Create your worker account'}
            </h2>
            <p className="text-sm text-slate-500 mt-1.5">
              {authMethod === 'otp'
                ? otpStep === 'phone'
                  ? 'We will text a 6-digit code to verify your shift profile.'
                  : `Code sent to +91 ${phone}.`
                : emailMode === 'signin'
                ? 'Manage risk triggers, dynamic premiums, and instant claims.'
                : 'Register with email to start automated income protection.'}
            </p>
          </div>

          {/* Auth Method Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F1F5F9] rounded-xl mb-6">
            <button
              type="button"
              onClick={() => switchMethod('email')}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                authMethod === 'email'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              <Icons.Mail className="w-4 h-4" />
              Email & password
            </button>
            <button
              type="button"
              onClick={() => switchMethod('otp')}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                authMethod === 'otp'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              <Icons.Phone className="w-4 h-4" />
              Mobile OTP
            </button>
          </div>

          <AnimatePresence mode="wait">
            {authMethod === 'email' ? (
              <motion.form
                key="email-form"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.15 }}
                onSubmit={handleEmailSubmit}
                className="space-y-4"
              >
                <div className="flex gap-5 border-b border-slate-200 text-sm">
                  <button
                    type="button"
                    onClick={() => switchEmailMode('signin')}
                    className={`pb-2.5 -mb-px font-semibold border-b-2 transition-colors ${
                      emailMode === 'signin'
                        ? 'text-[#1D4ED8] border-[#1D4ED8]'
                        : 'text-slate-500 border-transparent hover:text-slate-800'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => switchEmailMode('signup')}
                    className={`pb-2.5 -mb-px font-semibold border-b-2 transition-colors ${
                      emailMode === 'signup'
                        ? 'text-[#1D4ED8] border-[#1D4ED8]'
                        : 'text-slate-500 border-transparent hover:text-slate-800'
                    }`}
                  >
                    Create account
                  </button>
                </div>

                {emailMode === 'signup' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                    <div className="space-y-1.5">
                      <label htmlFor="login-name" className="block text-xs font-semibold text-slate-700">
                        Full name
                      </label>
                      <input
                        id="login-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Rahul Sharma"
                        className="w-full bg-[#F8FAFC] border border-slate-200 focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#1D4ED8]/15 rounded-xl py-3 px-3.5 text-sm text-slate-900 transition-all"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="login-opt-phone" className="block text-xs font-semibold text-slate-700">
                        Mobile number (optional)
                      </label>
                      <div className="relative">
                        <span className="text-xs font-semibold text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2">
                          +91
                        </span>
                        <input
                          id="login-opt-phone"
                          type="tel"
                          value={optionalPhone}
                          onChange={(e) => setOptionalPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder="9876543210"
                          className="w-full bg-[#F8FAFC] border border-slate-200 focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#1D4ED8]/15 rounded-xl py-3 pl-11 pr-3.5 text-sm text-slate-900 transition-all"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 pt-1">
                  <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700">
                    Email address
                  </label>
                  <div className="relative">
                    <Icons.Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="worker@insparx.in"
                      className="w-full bg-[#F8FAFC] border border-slate-200 focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#1D4ED8]/15 rounded-xl py-3 pl-10 pr-3.5 text-sm text-slate-900 transition-all"
                    />
                  </div>
                </div>

                <div className={`grid grid-cols-1 ${emailMode === 'signup' ? 'sm:grid-cols-2' : ''} gap-3.5`}>
                  <div className="space-y-1.5">
                    <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <div className="relative">
                      <Icons.Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={emailMode === 'signin' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={emailMode === 'signup' ? '8+ chars with letter & number' : 'Enter password'}
                        className="w-full bg-[#F8FAFC] border border-slate-200 focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#1D4ED8]/15 rounded-xl py-3 pl-10 pr-10 text-sm text-slate-900 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                      >
                        {showPassword ? <Icons.EyeOff className="w-4 h-4" /> : <Icons.Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {emailMode === 'signup' && (
                    <div className="space-y-1.5">
                      <label htmlFor="login-confirm-password" className="block text-xs font-semibold text-slate-700">
                        Confirm password
                      </label>
                      <div className="relative">
                        <Icons.KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="login-confirm-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          className="w-full bg-[#F8FAFC] border border-slate-200 focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#1D4ED8]/15 rounded-xl py-3 pl-10 pr-3.5 text-sm text-slate-900 transition-all"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {error && (
                  <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold px-4 py-3 rounded-xl">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || quickLoading !== null}
                  className="w-full bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-headline font-bold text-sm py-3.5 rounded-xl shadow-lg shadow-blue-700/20 active:scale-[0.99] transition-all disabled:opacity-50 flex justify-center items-center gap-2"
                >
                  {loading ? (
                    <>
                      <Icons.Loader2 className="w-4 h-4 animate-spin" />
                      {emailMode === 'signin' ? 'Signing in...' : 'Creating account...'}
                    </>
                  ) : (
                    <span>{emailMode === 'signin' ? 'Sign in' : 'Create account'}</span>
                  )}
                </button>
              </motion.form>
            ) : (
              <motion.form
                key="otp-form"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.15 }}
                onSubmit={handleVerifyOtp}
                className="space-y-5"
              >
                {otpStep === 'phone' ? (
                  <div className="space-y-1.5">
                    <label htmlFor="otp-phone" className="block text-xs font-semibold text-slate-700">
                      Mobile number
                    </label>
                    <div className="relative">
                      <span className="text-sm font-semibold text-slate-600 absolute left-4 top-1/2 -translate-y-1/2 border-r border-slate-200 pr-3">
                        +91
                      </span>
                      <input
                        id="otp-phone"
                        className="w-full bg-[#F8FAFC] border border-slate-200 focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#1D4ED8]/15 rounded-xl py-3.5 pl-16 pr-4 text-slate-900 font-headline font-bold text-lg tracking-wider transition-all"
                        placeholder="9876543210"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-slate-700">6-digit verification code</label>
                    <div className="flex justify-between gap-2">
                      {otp.map((digit, i) => (
                        <input
                          key={i}
                          aria-label={`OTP digit ${i + 1}`}
                          className="w-full aspect-square max-w-[54px] bg-[#F8FAFC] border border-slate-200 focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#1D4ED8]/15 rounded-xl text-center font-headline font-bold text-xl text-[#1D4ED8] transition-all"
                          maxLength={1}
                          type="text"
                          inputMode="numeric"
                          value={digit}
                          onPaste={handleOtpPaste}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, '').slice(-1);
                            const next = [...otp];
                            next[i] = val;
                            setOtp(next);
                            if (val && i < 5) {
                              (e.target.nextElementSibling as HTMLInputElement)?.focus();
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Backspace' && !digit && i > 0) {
                              (e.currentTarget.previousElementSibling as HTMLInputElement)?.focus();
                            }
                          }}
                        />
                      ))}
                    </div>

                    {demoOtp && (
                      <div className="flex items-center justify-between bg-blue-50 border border-blue-200 px-3.5 py-2.5 rounded-xl text-xs">
                        <span className="text-slate-700">
                          Demo code: <strong className="text-[#1D4ED8] font-bold">{demoOtp}</strong> (or 123456)
                        </span>
                        <button
                          type="button"
                          onClick={() => setOtp(demoOtp.split(''))}
                          className="text-[#1D4ED8] font-semibold hover:underline"
                        >
                          Fill code
                        </button>
                      </div>
                    )}

                    <div className="flex justify-between items-center pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setOtpStep('phone');
                          setError(null);
                          setOtp(['', '', '', '', '', '']);
                        }}
                        className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        Change number
                      </button>
                      {resendTimer > 0 ? (
                        <span className="text-xs text-slate-500 font-medium">Resend in {resendTimer}s</span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleSendOtp}
                          className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                        >
                          Resend code
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {error && (
                  <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold px-4 py-3 rounded-xl">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || (otpStep === 'phone' ? phone.length < 10 : otp.some((d) => !d))}
                  className="w-full bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-headline font-bold text-sm py-3.5 rounded-xl shadow-lg shadow-blue-700/20 active:scale-[0.99] transition-all disabled:opacity-50 flex justify-center items-center gap-2"
                >
                  {loading ? (
                    <>
                      <Icons.Loader2 className="w-4 h-4 animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    <span>{otpStep === 'phone' ? 'Send verification code' : 'Verify & enter'}</span>
                  )}
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Quick Demo & Admin Sign-In Bar */}
          <div className="mt-7 pt-5 border-t border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-slate-600">Instant demo access</span>
              <Link to="/triggers" className="text-[11px] font-semibold text-[#1D4ED8] hover:underline">
                Public Trigger Log →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleQuickLogin('worker')}
                disabled={loading || quickLoading !== null}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-[#F8FAFC] hover:border-[#1D4ED8]/40 hover:bg-blue-50/40 text-left transition-all disabled:opacity-50"
              >
                <div>
                  <p className="text-xs font-bold text-slate-900">Worker demo</p>
                  <p className="text-[11px] text-slate-500">demo.worker@insparx.in</p>
                </div>
                {quickLoading === 'worker' ? (
                  <Icons.Loader2 className="w-4 h-4 animate-spin text-[#1D4ED8]" />
                ) : (
                  <span className="text-[11px] font-semibold text-[#1D4ED8]">Sign in</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleQuickLogin('admin')}
                disabled={loading || quickLoading !== null}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-[#F8FAFC] hover:border-[#081633]/40 hover:bg-slate-100 text-left transition-all disabled:opacity-50"
              >
                <div>
                  <p className="text-xs font-bold text-slate-900">Admin access</p>
                  <p className="text-[11px] text-slate-500">admin@insparx.in</p>
                </div>
                {quickLoading === 'admin' ? (
                  <Icons.Loader2 className="w-4 h-4 animate-spin text-[#081633]" />
                ) : (
                  <span className="text-[11px] font-semibold text-[#081633]">Sign in</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleQuickLogin('partner')}
                disabled={loading || quickLoading !== null}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-[#F8FAFC] hover:border-emerald-600/40 hover:bg-emerald-50/40 text-left transition-all disabled:opacity-50"
              >
                <div>
                  <p className="text-xs font-bold text-slate-900">Partner portal</p>
                  <p className="text-[11px] text-slate-500">partner@insparx.in</p>
                </div>
                {quickLoading === 'partner' ? (
                  <Icons.Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                ) : (
                  <span className="text-[11px] font-semibold text-emerald-700">Sign in</span>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

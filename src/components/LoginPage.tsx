import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icons } from './Icons';
import { api, wasUserJustLoggedOut } from '../services/api';

interface LoginPageProps {
  onLogin: (user?: {
    name?: string;
    email?: string;
    phone?: string;
    role?: 'worker' | 'admin' | 'partner';
    onboarded?: boolean;
  }) => void;
  initialError?: string | null;
}

type AuthView = 'signin' | 'signup' | 'otp';

interface SavedAccountHint {
  email: string;
  name?: string;
  role?: string;
}

const LAST_ACCOUNT_KEY = 'insparx_last_account';
const EMAIL_DOMAIN_SUGGESTIONS = ['gmail.com', 'insparx.in', 'outlook.com'];

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            use_fedcm_for_prompt?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              width?: number | string;
              text?: 'signin_with' | 'signup_with' | 'continue_with';
              shape?: 'rectangular' | 'pill';
            }
          ) => void;
          prompt: () => void;
        };
      };
    };
    PasswordCredential?: new (data: {
      id: string;
      password: string;
      name?: string;
    }) => Credential;
  }
}

function generateStrongPassword(length = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;

  const pick = (pool: string) => {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return pool[arr[0] % pool.length];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  };

  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j =
      typeof crypto !== 'undefined' && crypto.getRandomValues
        ? crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1)
        : Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function saveAccountHint(hint: SavedAccountHint) {
  try {
    if (hint.email) {
      localStorage.setItem(LAST_ACCOUNT_KEY, JSON.stringify(hint));
    }
  } catch {
    // ignore storage errors
  }
}

function loadAccountHint(): SavedAccountHint | null {
  try {
    const raw = localStorage.getItem(LAST_ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedAccountHint;
    return parsed?.email ? parsed : null;
  } catch {
    return null;
  }
}

async function storeBrowserCredential(email: string, password: string, name?: string) {
  try {
    if (
      typeof window !== 'undefined' &&
      window.PasswordCredential &&
      navigator.credentials?.store
    ) {
      const cred = new window.PasswordCredential({
        id: email,
        password,
        name: name || email,
      });
      await navigator.credentials.store(cred);
    }
  } catch {
    // Browser may decline credential storage in non-HTTPS or unsupported contexts
  }
}

function normalizePhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits.slice(0, 10);
}

function isLikelyPhoneInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('@') || /[a-zA-Z]/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 12;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLogin, initialError = null }) => {
  const [view, setView] = useState<AuthView>('signin');

  // Form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [optionalPhone, setOptionalPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [suggestedPasswordCopied, setSuggestedPasswordCopied] = useState(false);

  // Mobile OTP state
  const [otpStep, setOtpStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [otpToken, setOtpToken] = useState<string | undefined>(undefined);
  const [demoOtp, setDemoOtp] = useState<string | null>(null);
  const [resendTimer, setResendTimer] = useState(0);

  // Google & Auto-detect state
  const [authConfig, setAuthConfig] = useState<{
    googleClientId: string | null;
    supabaseUrl: string | null;
    supabaseAnonKey: string | null;
  }>({
    googleClientId:
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env
        ?.VITE_GOOGLE_CLIENT_ID || null,
    supabaseUrl: null,
    supabaseAnonKey: null,
  });
  const [googleReady, setGoogleReady] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [detectedCredential, setDetectedCredential] = useState<{
    email: string;
    password: string;
    name?: string;
  } | null>(null);
  const [lastAccount, setLastAccount] = useState<SavedAccountHint | null>(() => loadAccountHint());

  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);

  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const signinPasswordRef = useRef<HTMLInputElement | null>(null);

  const looksLikePhone = useMemo(
    () => view === 'signin' && isLikelyPhoneInput(email),
    [email, view]
  );

  // Email domain suggestions ("Google suggest" helper for quick @gmail.com completion)
  const domainSuggestions = useMemo(() => {
    if (view === 'otp') return [];
    const trimmed = email.trim();
    if (!trimmed || looksLikePhone || /\s/.test(trimmed)) return [];
    const atIndex = trimmed.indexOf('@');
    if (atIndex === -1) {
      return trimmed.length >= 2 ? EMAIL_DOMAIN_SUGGESTIONS.map((d) => `${trimmed}@${d}`) : [];
    }
    const local = trimmed.slice(0, atIndex);
    const partialDomain = trimmed.slice(atIndex + 1).toLowerCase();
    if (!local || EMAIL_DOMAIN_SUGGESTIONS.includes(partialDomain)) return [];
    return EMAIL_DOMAIN_SUGGESTIONS.filter((d) => d.startsWith(partialDomain)).map(
      (d) => `${local}@${d}`
    );
  }, [email, looksLikePhone, view]);

  // Password strength calculation for Sign Up
  const passwordStrength = useMemo(() => {
    const hasLength = password.length >= 8;
    const hasLetter = /[A-Za-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSymbolOrMixed = /[^A-Za-z0-9]/.test(password) && /[A-Z]/.test(password);
    const score = [hasLength, hasLetter && hasNumber, password.length >= 12 || hasSymbolOrMixed].filter(
      Boolean
    ).length;
    const label = score <= 1 ? 'Weak' : score === 2 ? 'Good' : 'Strong';
    return { hasLength, hasLetter, hasNumber, score, label };
  }, [password]);

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setTimeout(() => setResendTimer((prev) => prev - 1), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  // Fetch public auth configuration (Google Client ID / Supabase OAuth config)
  useEffect(() => {
    let cancelled = false;
    api
      .getAuthConfig()
      .then((cfg) => {
        if (cancelled) return;
        setAuthConfig((prev) => ({
          googleClientId: cfg.googleClientId || prev.googleClientId,
          supabaseUrl: cfg.supabaseUrl || prev.supabaseUrl,
          supabaseAnonKey: cfg.supabaseAnonKey || prev.supabaseAnonKey,
        }));
      })
      .catch(() => {
        // Ignore if running in isolated unit test
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const completeLoginSuccess = useCallback(
    async (
      user: {
        name?: string;
        email?: string;
        phone?: string;
        role?: 'worker' | 'admin' | 'partner';
        onboarded?: boolean;
      } | undefined,
      credentialsUsed?: { email: string; password: string }
    ) => {
      if (user?.email) {
        saveAccountHint({ email: user.email, name: user.name, role: user.role });
      }
      if (credentialsUsed?.email && credentialsUsed?.password) {
        await storeBrowserCredential(credentialsUsed.email, credentialsUsed.password, user?.name);
      }
      onLogin(user);
    },
    [onLogin]
  );

  // Auto-detect saved browser password credential (Google Password Manager / Credential Management API)
  useEffect(() => {
    if (wasUserJustLoggedOut()) return;
    if (typeof navigator === 'undefined' || !navigator.credentials?.get) return;

    let cancelled = false;
    const detectSavedLogin = async () => {
      try {
        const cred = (await navigator.credentials.get({
          password: true,
          mediation: 'silent',
        } as CredentialRequestOptions)) as { id?: string; password?: string; name?: string } | null;

        if (!cancelled && cred?.id && cred?.password) {
          setDetectedCredential({
            email: cred.id,
            password: cred.password,
            name: cred.name,
          });
          setEmail(cred.id);
          setPassword(cred.password);
          setAutoDetecting(true);
          try {
            const res = await api.loginWithEmail({ email: cred.id, password: cred.password });
            if (!cancelled && res.success) {
              await completeLoginSuccess(res.user);
              return;
            }
          } catch {
            // Keep prefilled credentials so user can verify or edit
          } finally {
            if (!cancelled) setAutoDetecting(false);
          }
        }
      } catch {
        // Silent credential detection unavailable
      }
    };

    detectSavedLogin();
    return () => {
      cancelled = true;
    };
  }, [completeLoginSuccess]);

  // Handle Google Identity Services credential callback
  const handleGoogleCredential = useCallback(
    async (response: { credential?: string }) => {
      if (!response?.credential) return;
      setError(null);
      setGoogleLoading(true);
      try {
        const res = await api.loginWithGoogle({ credential: response.credential });
        if (res.success) {
          await completeLoginSuccess(res.user);
        } else {
          setError(res.message || 'Google sign-in failed.');
        }
      } catch (err) {
        setError((err as Error).message || 'Could not verify Google sign-in.');
      } finally {
        setGoogleLoading(false);
      }
    },
    [completeLoginSuccess]
  );

  // Load Google Identity Services (One Tap auto-suggest + Google button) when googleClientId is set
  useEffect(() => {
    const clientId = authConfig.googleClientId;
    if (!clientId || typeof window === 'undefined') return;

    let cancelled = false;
    const initGis = () => {
      if (cancelled || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleGoogleCredential,
        auto_select: !wasUserJustLoggedOut(),
        cancel_on_tap_outside: false,
        use_fedcm_for_prompt: true,
      });
      if (googleBtnRef.current) {
        googleBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'outline',
          size: 'large',
          width: googleBtnRef.current.offsetWidth || 360,
          text: 'continue_with',
          shape: 'rectangular',
        });
      }
      setGoogleReady(true);
      if (!wasUserJustLoggedOut()) {
        try {
          window.google.accounts.id.prompt();
        } catch {
          // One Tap prompt may be suppressed by browser cooldown
        }
      }
    };

    if (window.google?.accounts?.id) {
      initGis();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existingScript) {
      existingScript.addEventListener('load', initGis);
      return () => {
        cancelled = true;
        existingScript.removeEventListener('load', initGis);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGis;
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, [authConfig.googleClientId, handleGoogleCredential]);

  // WebOTP auto-detect for incoming SMS verification codes
  useEffect(() => {
    if (view !== 'otp' || otpStep !== 'otp') return;
    if (typeof navigator === 'undefined' || !('OTPCredential' in window)) return;

    const ac = new AbortController();
    navigator.credentials
      ?.get({
        otp: { transport: ['sms'] },
        signal: ac.signal,
      } as CredentialRequestOptions)
      .then((cred: unknown) => {
        const code = (cred as { code?: string } | null)?.code?.replace(/\D/g, '').slice(0, 6);
        if (code && code.length === 6) {
          setOtp(code.split(''));
        }
      })
      .catch(() => {
        // Ignore abort/unsupported errors
      });

    return () => ac.abort();
  }, [view, otpStep]);

  const switchView = (next: AuthView) => {
    setView(next);
    setError(null);
  };

  const handleContinueWithGoogle = () => {
    setError(null);
    if (authConfig.googleClientId && window.google?.accounts?.id) {
      window.google.accounts.id.prompt();
      return;
    }
    if (authConfig.supabaseUrl && authConfig.supabaseAnonKey) {
      setGoogleLoading(true);
      const redirectTo = encodeURIComponent(window.location.origin);
      window.location.href = `${authConfig.supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${redirectTo}`;
      return;
    }
    setError(
      'Google Sign-In requires GOOGLE_CLIENT_ID in environment variables (or Google OAuth enabled in Supabase).'
    );
  };

  const handleSuggestPassword = async () => {
    const generated = generateStrongPassword(14);
    setPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setError(null);
    try {
      await navigator.clipboard?.writeText(generated);
      setSuggestedPasswordCopied(true);
      setTimeout(() => setSuggestedPasswordCopied(false), 2500);
    } catch {
      // Clipboard optional
    }
  };

  const handleUseLastAccount = () => {
    if (!lastAccount) return;
    setView('signin');
    setEmail(lastAccount.email);
    setError(null);
    setTimeout(() => signinPasswordRef.current?.focus(), 50);
  };

  const triggerOtpForPhone = async (rawPhone: string) => {
    const cleanPhone = normalizePhoneInput(rawPhone);
    if (cleanPhone.length !== 10) {
      setError('Enter a valid 10-digit mobile number.');
      return;
    }
    setPhone(cleanPhone);
    setLoading(true);
    try {
      const res = await api.sendOTP(cleanPhone);
      if (res.success) {
        setOtpToken(res.otpToken);
        setDemoOtp(res.demoOtp || null);
        setView('otp');
        setOtpStep('otp');
        setOtp(['', '', '', '', '', '']);
        setResendTimer(30);
      }
    } catch (err) {
      setError((err as Error).message || 'Could not send verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Auto-detect mobile number entered in Sign-In field
    if (view === 'signin' && looksLikePhone) {
      await triggerOtpForPhone(email);
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter a valid email address or 10-digit mobile number.');
      return;
    }

    if (view === 'signup') {
      if (!name.trim()) {
        setError('Enter your full name.');
        return;
      }
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        setError('Password must be 8+ characters with at least one letter and one number.');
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
        view === 'signup'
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
        await completeLoginSuccess(res.user, { email: trimmedEmail, password });
      } else {
        setError(res.message || 'Sign in failed.');
      }
    } catch (err) {
      setError((err as Error).message || 'Could not reach authentication server.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (otpStep === 'phone') {
      await triggerOtpForPhone(phone);
      return;
    }

    const code = otp.join('');
    if (code.length !== 6) {
      setError('Enter all 6 digits of your verification code.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.verifyOTP(phone, code, otpToken);
      if (res.success) {
        await completeLoginSuccess(res.user);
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
    <div className="min-h-screen bg-background text-on-surface flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[980px] grid grid-cols-1 lg:grid-cols-12 bg-surface-container-lowest rounded-3xl overflow-hidden shadow-[0_20px_60px_rgba(8,22,51,0.08)] border border-outline-variant">
        {/* Left Brand Column (Clean & Minimal) */}
        <div className="hidden lg:flex lg:col-span-5 bg-[#081633] text-white p-10 flex-col justify-between relative overflow-hidden">
          <div className="absolute -bottom-24 -right-24 w-64 h-64 rounded-full bg-[#1a56db]/25 blur-3xl pointer-events-none" />

          <div className="relative z-10">
            <div className="flex items-center gap-2.5 mb-10">
              <div className="w-9 h-9 rounded-xl bg-[#1a56db] flex items-center justify-center">
                <Icons.Shield className="w-5 h-5 text-white" />
              </div>
              <span className="font-headline font-extrabold text-lg tracking-tight">InsparX</span>
            </div>

            <h1 className="font-headline text-3xl font-extrabold tracking-tight leading-tight">
              Shift protection, simplified.
            </h1>
            <p className="mt-3 text-slate-300 text-sm leading-relaxed">
              Automatic weather and disruption cover with instant UPI payouts for Indian delivery riders.
            </p>
          </div>

          <ul className="relative z-10 space-y-3.5 text-sm text-slate-200 my-8">
            <li className="flex items-center gap-3">
              <Icons.CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Zero-touch weather &amp; AQI triggers</span>
            </li>
            <li className="flex items-center gap-3">
              <Icons.Zap className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Instant UPI payouts under 60 seconds</span>
            </li>
            <li className="flex items-center gap-3">
              <Icons.ShieldCheck className="w-4 h-4 text-blue-300 shrink-0" />
              <span>Flexible weekly or per-shift cover</span>
            </li>
          </ul>

          <p className="relative z-10 text-xs text-slate-400">
            Built for Swiggy, Zomato, Uber &amp; Blinkit partners.
          </p>
        </div>

        {/* Right Form Column */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center">
          <div className="w-full max-w-[400px] mx-auto">
            {/* Mobile Brand */}
            <div className="flex items-center gap-2.5 mb-6 lg:hidden">
              <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
                <Icons.Shield className="w-4 h-4 text-white" />
              </div>
              <span className="font-headline font-extrabold text-lg text-on-surface">InsparX</span>
            </div>

            {/* Heading */}
            <div className="mb-6">
              <h2 className="font-headline text-2xl font-extrabold text-on-surface tracking-tight">
                {view === 'signin'
                  ? 'Welcome back'
                  : view === 'signup'
                  ? 'Create account'
                  : otpStep === 'phone'
                  ? 'Sign in with mobile'
                  : 'Enter verification code'}
              </h2>
              <p className="text-sm text-secondary mt-1">
                {view === 'signin'
                  ? 'Sign in with Google, email, or your 10-digit mobile.'
                  : view === 'signup'
                  ? 'Start automated shift protection in under a minute.'
                  : otpStep === 'phone'
                  ? 'We will send a 6-digit verification code.'
                  : `Code sent to +91 ${phone}`}
              </p>
            </div>

            {/* Auto-detected saved login status */}
            {autoDetecting && (
              <div className="mb-4 flex items-center gap-2.5 rounded-xl bg-primary/10 border border-primary/20 px-3.5 py-2.5 text-xs font-semibold text-primary">
                <Icons.Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Signing you in with detected saved account...</span>
              </div>
            )}

            {/* Quick returning user chip (when not already filled) */}
            {view === 'signin' && lastAccount && !email && !autoDetecting && (
              <button
                type="button"
                onClick={handleUseLastAccount}
                className="w-full mb-4 flex items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-low hover:border-primary/40 px-3.5 py-2.5 text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-full bg-primary/15 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                    {(lastAccount.name || lastAccount.email)[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-on-surface truncate">
                      Continue as {lastAccount.name || lastAccount.email}
                    </p>
                    <p className="text-[11px] text-secondary truncate">{lastAccount.email}</p>
                  </div>
                </div>
                <Icons.ArrowRight className="w-3.5 h-3.5 text-primary shrink-0" />
              </button>
            )}

            {/* Google Sign-In / Google Suggest */}
            {view !== 'otp' && (
              <div className="mb-5">
                {authConfig.googleClientId ? (
                  <div
                    ref={googleBtnRef}
                    className={`w-full min-h-[44px] flex items-center justify-center ${
                      googleReady ? '' : 'hidden'
                    }`}
                  />
                ) : null}

                {(!authConfig.googleClientId || !googleReady) && (
                  <button
                    type="button"
                    onClick={handleContinueWithGoogle}
                    disabled={loading || googleLoading}
                    className="w-full h-11 flex items-center justify-center gap-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low text-sm font-semibold text-on-surface transition-colors disabled:opacity-50"
                  >
                    {googleLoading ? (
                      <Icons.Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.49 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.05 21.18 7.21 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.03 14.02A7.18 7.18 0 0 1 4.65 12c0-.7.13-1.38.38-2.02V6.84H1.03A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.03 5.16l4-3.14z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.82 1.03 6.84l4 3.14C6.01 6.94 8.76 4.75 12 4.75z"
                        />
                      </svg>
                    )}
                    <span>Continue with Google</span>
                  </button>
                )}

                <div className="relative flex items-center my-5">
                  <div className="flex-grow border-t border-outline-variant" />
                  <span className="px-3 text-[11px] font-medium text-secondary uppercase tracking-wider">
                    or
                  </span>
                  <div className="flex-grow border-t border-outline-variant" />
                </div>
              </div>
            )}

            {/* SIGN IN FORM */}
            {view === 'signin' && (
              <form
                key="signin-form"
                id="insparx-signin-form"
                name="login"
                method="post"
                action="/api/auth/login"
                onSubmit={handleEmailSubmit}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="signin-email" className="block text-xs font-semibold text-on-surface-variant">
                      Email or mobile number
                    </label>
                    {looksLikePhone && (
                      <span className="text-[11px] font-semibold text-primary">
                        Mobile detected · OTP
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    {looksLikePhone ? (
                      <Icons.Phone className="w-4 h-4 text-primary absolute left-3.5 top-1/2 -translate-y-1/2" />
                    ) : (
                      <Icons.Mail className="w-4 h-4 text-outline absolute left-3.5 top-1/2 -translate-y-1/2" />
                    )}
                    <input
                      id="signin-email"
                      name="username"
                      type={looksLikePhone ? 'tel' : 'email'}
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@gmail.com or 9876543210"
                      className="w-full h-11 bg-surface-container-low border border-outline-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none rounded-xl pl-10 pr-3.5 text-sm text-on-surface transition-colors"
                    />
                  </div>

                  {/* Email domain quick-complete chips */}
                  {domainSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1" aria-label="Email suggestions">
                      {domainSuggestions.map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => {
                            setEmail(suggestion);
                            signinPasswordRef.current?.focus();
                          }}
                          className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-primary/10 text-secondary hover:text-primary border border-outline-variant transition-colors"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {!looksLikePhone && (
                  <div className="space-y-1.5">
                    <label htmlFor="signin-password" className="block text-xs font-semibold text-on-surface-variant">
                      Password
                    </label>
                    <div className="relative">
                      <Icons.Lock className="w-4 h-4 text-outline absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        ref={signinPasswordRef}
                        id="signin-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required={!looksLikePhone}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full h-11 bg-surface-container-low border border-outline-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none rounded-xl pl-10 pr-10 text-sm text-on-surface transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface p-1.5"
                      >
                        {showPassword ? <Icons.EyeOff className="w-4 h-4" /> : <Icons.Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {detectedCredential && email === detectedCredential.email && !error && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                    <Icons.CheckCircle2 className="w-3.5 h-3.5" />
                    Saved credentials auto-detected for {detectedCredential.email}
                  </p>
                )}

                {error && (
                  <div
                    role="alert"
                    className="bg-error-container border border-error/20 text-error text-xs font-semibold px-3.5 py-2.5 rounded-xl"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-primary hover:bg-primary-container text-on-primary font-headline font-bold text-sm rounded-xl shadow-sm active:scale-[0.99] transition-all disabled:opacity-50 flex justify-center items-center gap-2"
                >
                  {loading ? (
                    <>
                      <Icons.Loader2 className="w-4 h-4 animate-spin" />
                      <span>{looksLikePhone ? 'Sending OTP...' : 'Signing in...'}</span>
                    </>
                  ) : (
                    <span>{looksLikePhone ? 'Send OTP code' : 'Sign in'}</span>
                  )}
                </button>
              </form>
            )}

            {/* SIGN UP FORM */}
            {view === 'signup' && (
              <form
                key="signup-form"
                id="insparx-signup-form"
                name="signup"
                method="post"
                action="/api/auth/register"
                onSubmit={handleEmailSubmit}
                className="space-y-3.5"
              >
                <div className="space-y-1.5">
                  <label htmlFor="signup-name" className="block text-xs font-semibold text-on-surface-variant">
                    Full name
                  </label>
                  <input
                    id="signup-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Rahul Sharma"
                    className="w-full h-11 bg-surface-container-low border border-outline-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none rounded-xl px-3.5 text-sm text-on-surface transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-email" className="block text-xs font-semibold text-on-surface-variant">
                    Email address
                  </label>
                  <div className="relative">
                    <Icons.Mail className="w-4 h-4 text-outline absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="signup-email"
                      name="username"
                      type="email"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="rahul@gmail.com"
                      className="w-full h-11 bg-surface-container-low border border-outline-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none rounded-xl pl-10 pr-3.5 text-sm text-on-surface transition-colors"
                    />
                  </div>
                  {domainSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1" aria-label="Email suggestions">
                      {domainSuggestions.map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => setEmail(suggestion)}
                          className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-primary/10 text-secondary hover:text-primary border border-outline-variant transition-colors"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="signup-password" className="block text-xs font-semibold text-on-surface-variant">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={handleSuggestPassword}
                      className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
                    >
                      <Icons.Sparkles className="w-3 h-3" />
                      {suggestedPasswordCopied ? 'Suggested & copied' : 'Suggest password'}
                    </button>
                  </div>
                  <div className="relative">
                    <Icons.Lock className="w-4 h-4 text-outline absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="signup-password"
                      name="new-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="8+ chars with letter & number"
                      className="w-full h-11 bg-surface-container-low border border-outline-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none rounded-xl pl-10 pr-10 text-sm text-on-surface transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface p-1.5"
                    >
                      {showPassword ? <Icons.EyeOff className="w-4 h-4" /> : <Icons.Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {password.length > 0 && (
                    <div className="space-y-1 pt-0.5">
                      <div className="grid grid-cols-3 gap-1">
                        {[1, 2, 3].map((step) => (
                          <div
                            key={step}
                            className={`h-1 rounded-full transition-colors ${
                              passwordStrength.score >= step
                                ? passwordStrength.score === 3
                                  ? 'bg-emerald-500'
                                  : passwordStrength.score === 2
                                  ? 'bg-amber-500'
                                  : 'bg-red-500'
                                : 'bg-outline-variant'
                            }`}
                          />
                        ))}
                      </div>
                      <p className="text-[11px] text-secondary">
                        Strength: <span className="font-semibold text-on-surface">{passwordStrength.label}</span>
                        {' · '}8+ chars, letter &amp; number
                      </p>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-confirm-password"
                      className="block text-xs font-semibold text-on-surface-variant"
                    >
                      Confirm password
                    </label>
                    <input
                      id="signup-confirm-password"
                      name="confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full h-11 bg-surface-container-low border border-outline-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none rounded-xl px-3.5 text-sm text-on-surface transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="signup-phone" className="block text-xs font-semibold text-on-surface-variant">
                      Mobile (optional)
                    </label>
                    <input
                      id="signup-phone"
                      name="tel"
                      type="tel"
                      autoComplete="tel-national"
                      value={optionalPhone}
                      onChange={(e) => setOptionalPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="9876543210"
                      className="w-full h-11 bg-surface-container-low border border-outline-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none rounded-xl px-3.5 text-sm text-on-surface transition-colors"
                    />
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="bg-error-container border border-error/20 text-error text-xs font-semibold px-3.5 py-2.5 rounded-xl"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-primary hover:bg-primary-container text-on-primary font-headline font-bold text-sm rounded-xl shadow-sm active:scale-[0.99] transition-all disabled:opacity-50 flex justify-center items-center gap-2"
                >
                  {loading ? (
                    <>
                      <Icons.Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating account...</span>
                    </>
                  ) : (
                    <span>Create account</span>
                  )}
                </button>
              </form>
            )}

            {/* MOBILE OTP FORM */}
            {view === 'otp' && (
              <form key="otp-form" id="insparx-otp-form" onSubmit={handleVerifyOtp} className="space-y-4">
                {otpStep === 'phone' ? (
                  <div className="space-y-1.5">
                    <label htmlFor="otp-phone" className="block text-xs font-semibold text-on-surface-variant">
                      Mobile number
                    </label>
                    <div className="relative">
                      <span className="text-sm font-semibold text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 border-r border-outline-variant pr-2.5">
                        +91
                      </span>
                      <input
                        id="otp-phone"
                        name="phone"
                        type="tel"
                        autoComplete="tel-national"
                        required
                        className="w-full h-11 bg-surface-container-low border border-outline-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none rounded-xl pl-14 pr-3.5 text-on-surface font-headline font-bold text-base tracking-wide transition-colors"
                        placeholder="9876543210"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-on-surface-variant">
                      6-digit verification code
                    </label>
                    <div className="flex justify-between gap-2">
                      {otp.map((digit, i) => (
                        <input
                          key={i}
                          aria-label={`OTP digit ${i + 1}`}
                          autoComplete={i === 0 ? 'one-time-code' : 'off'}
                          className="w-full aspect-square max-w-[50px] bg-surface-container-low border border-outline-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none rounded-xl text-center font-headline font-bold text-lg text-primary transition-colors"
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
                      <div className="flex items-center justify-between bg-primary/10 border border-primary/20 px-3.5 py-2 rounded-xl text-xs">
                        <span className="text-on-surface">
                          Verification code: <strong className="text-primary font-bold">{demoOtp}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setOtp(demoOtp.split(''))}
                          className="text-primary font-semibold hover:underline"
                        >
                          Fill code
                        </button>
                      </div>
                    )}

                    <div className="flex justify-between items-center text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setOtpStep('phone');
                          setError(null);
                          setOtp(['', '', '', '', '', '']);
                        }}
                        className="font-semibold text-primary hover:underline"
                      >
                        Change number
                      </button>
                      {resendTimer > 0 ? (
                        <span className="text-secondary">Resend in {resendTimer}s</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => triggerOtpForPhone(phone)}
                          className="font-semibold text-primary hover:underline"
                        >
                          Resend code
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="bg-error-container border border-error/20 text-error text-xs font-semibold px-3.5 py-2.5 rounded-xl"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || (otpStep === 'phone' ? phone.length < 10 : otp.some((d) => !d))}
                  className="w-full h-11 bg-primary hover:bg-primary-container text-on-primary font-headline font-bold text-sm rounded-xl shadow-sm active:scale-[0.99] transition-all disabled:opacity-50 flex justify-center items-center gap-2"
                >
                  {loading ? (
                    <>
                      <Icons.Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <span>{otpStep === 'phone' ? 'Send verification code' : 'Verify & sign in'}</span>
                  )}
                </button>
              </form>
            )}

            {/* Simple Secondary Mode Switch Links */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs">
              {view === 'signin' ? (
                <button
                  type="button"
                  onClick={() => switchView('signup')}
                  className="font-semibold text-primary hover:underline"
                >
                  New to InsparX? Create account
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchView('signin')}
                  className="font-semibold text-primary hover:underline"
                >
                  Already have an account? Sign in
                </button>
              )}

              {view !== 'otp' ? (
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep('phone');
                    switchView('otp');
                  }}
                  className="font-medium text-secondary hover:text-on-surface"
                >
                  Use Mobile OTP
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchView('signin')}
                  className="font-medium text-secondary hover:text-on-surface"
                >
                  Use Email &amp; password
                </button>
              )}
            </div>

            {/* Public Transparency Footer */}
            <div className="mt-7 pt-4 border-t border-outline-variant flex items-center justify-between text-xs">
              <span className="text-secondary">Parametric shift protection</span>
              <Link to="/triggers" className="font-semibold text-primary hover:underline">
                Public Trigger Log →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

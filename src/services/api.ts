const TOKEN_STORAGE_KEY = 'insparx_jwt_token';
const DEVICE_FP_KEY = 'insparx_device_fp';

function getDeviceFingerprint(): string {
  try {
    let fp = localStorage.getItem(DEVICE_FP_KEY);
    if (!fp) {
      fp = `web-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
      localStorage.setItem(DEVICE_FP_KEY, fp);
    }
    return fp;
  } catch {
    return 'web-anon';
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: () => void) {
  unauthorizedHandler = handler;
}

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T = any>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    'X-Device-Fingerprint': getDeviceFingerprint(),
    ...((options.headers as Record<string, string>) || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  const isSessionEndpoint =
    url === '/api/auth/me' || url === '/api/dashboard' || url === '/api/profile';
  const isOrphanedSession =
    response.status === 404 && data?.message === 'User not found' && isSessionEndpoint;

  if (
    (response.status === 401 || isOrphanedSession) &&
    url !== '/api/auth/otp/verify' &&
    url !== '/api/auth/login' &&
    url !== '/api/auth/register'
  ) {
    setAuthToken(null);
    if (unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new Error(
      isOrphanedSession
        ? 'Your session is no longer active. Please sign in again.'
        : data.message || 'Session expired. Please log in again.'
    );
  }

  if (!response.ok) {
    throw new Error(data.message || `Request failed (${response.status})`);
  }

  return data as T;
}

export const LOGGED_OUT_FLAG_KEY = 'insparx_logged_out';

export function markUserLoggedOut(loggedOut: boolean) {
  try {
    if (loggedOut) {
      sessionStorage.setItem(LOGGED_OUT_FLAG_KEY, '1');
    } else {
      sessionStorage.removeItem(LOGGED_OUT_FLAG_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function wasUserJustLoggedOut(): boolean {
  try {
    return sessionStorage.getItem(LOGGED_OUT_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export const api = {
  async getAuthConfig() {
    return request<{
      success: boolean;
      googleClientId: string | null;
      supabaseUrl: string | null;
      supabaseAnonKey: string | null;
    }>('/api/auth/config');
  },

  async registerWithEmail(payload: { name?: string; email: string; password: string; phone?: string }) {
    const res = await request<{ success: boolean; token?: string; user?: any; message?: string }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    if (res.token) {
      setAuthToken(res.token);
      markUserLoggedOut(false);
    }
    return res;
  },

  async loginWithEmail(payload: { email: string; password: string }) {
    const res = await request<{ success: boolean; token?: string; user?: any; message?: string }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    if (res.token) {
      setAuthToken(res.token);
      markUserLoggedOut(false);
    }
    return res;
  },

  async loginWithGoogle(payload: { credential?: string; accessToken?: string }) {
    const res = await request<{ success: boolean; token?: string; user?: any; message?: string }>(
      '/api/auth/google',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    if (res.token) {
      setAuthToken(res.token);
      markUserLoggedOut(false);
    }
    return res;
  },

  async sendOTP(phone: string) {
    return request<{ success: boolean; message: string; otpToken?: string; demoOtp?: string }>(
      '/api/auth/otp/send',
      {
        method: 'POST',
        body: JSON.stringify({ phone }),
      }
    );
  },

  async verifyOTP(phone: string, otp: string, otpToken?: string) {
    const res = await request<{ success: boolean; token?: string; user?: any; message?: string }>(
      '/api/auth/otp/verify',
      {
        method: 'POST',
        body: JSON.stringify(otpToken ? { phone, otp, otpToken } : { phone, otp }),
      }
    );
    if (res.token) {
      setAuthToken(res.token);
      markUserLoggedOut(false);
    }
    return res;
  },

  async getMe() {
    return request<{ success: boolean; user: any; policy: any }>('/api/auth/me');
  },

  async getStreamToken() {
    return request<{ success: boolean; token: string; expiresInSeconds: number }>('/api/auth/stream-token', {
      method: 'POST',
    });
  },

  async getNotifications() {
    return request<{ success: boolean; notifications: any[]; unreadCount: number }>('/api/notifications');
  },

  async markNotificationsRead(ids?: string[]) {
    return request<{ success: boolean; unreadCount: number }>('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  },

  async getLiveWeather(city?: string) {
    const qs = city ? `?city=${encodeURIComponent(city)}` : '';
    return request(`/api/weather/live${qs}`);
  },

  async getWeatherTriggers() {
    return request('/api/weather/triggers');
  },

  async autoCheckClaims() {
    return request('/api/claims/auto-check', {
      method: 'POST',
    });
  },

  async getAdminOverview() {
    return request<{
      success: boolean;
      databaseMode: string;
      totalUsers: number;
      onboardedUsers: number;
      activePoliciesCount: number;
      pendingClaimsCount: number;
      reviewQueueCount: number;
      totalPaidOut: number;
      liveConnections: number;
      activeSimulations: any[];
      lastSweepResult: any;
      users: any[];
      policies: any[];
      claims: any[];
    }>('/api/admin/overview');
  },

  async getAdminAnalytics() {
    return request('/api/admin/analytics');
  },

  async getAdminAuditLogs() {
    return request<{ success: boolean; logs: any[] }>('/api/admin/audit-logs');
  },

  async simulateWeatherEvent(payload: {
    city: string;
    event: 'HEAVY_RAIN' | 'HEATWAVE' | 'SEVERE_AQI' | 'STORM' | 'CLEAR';
    minutes: number;
  }) {
    return request('/api/admin/simulate-event', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async runParametricSweep() {
    return request('/api/admin/sweep', {
      method: 'POST',
    });
  },

  async downloadClaimsCsv() {
    const token = getAuthToken();
    const res = await fetch('/api/admin/claims.csv', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.message || 'Failed to download claims CSV');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'insparx-claims.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async adminClaimDecision(claimId: string, action: 'APPROVE' | 'REJECT' | 'PAYOUT', note?: string) {
    return request<{ success: boolean; claim: any }>(`/api/admin/claims/${claimId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ action, note }),
    });
  },

  logout() {
    const token = getAuthToken();
    markUserLoggedOut(true);
    try {
      if (typeof navigator !== 'undefined' && navigator.credentials?.preventSilentAccess) {
        navigator.credentials.preventSilentAccess().catch(() => {});
      }
    } catch {
      // ignore
    }
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setAuthToken(null);
  },

  async getDashboard() {
    return request('/api/dashboard');
  },

  async getMonitoring() {
    return request('/api/monitoring');
  },

  async getPolicies() {
    return request('/api/policies');
  },

  async selectPolicy(tier: string, addons: string[], billingMode?: 'weekly' | 'hourly') {
    return request('/api/policies/select', {
      method: 'POST',
      body: JSON.stringify(billingMode ? { tier, addons, billingMode } : { tier, addons }),
    });
  },

  async pausePolicy() {
    return request('/api/policies/pause', {
      method: 'POST',
    });
  },

  async resumePolicy() {
    return request('/api/policies/resume', {
      method: 'POST',
    });
  },

  async assessRisk() {
    return request('/api/policies/assess', {
      method: 'POST',
    });
  },

  async getClaims() {
    return request('/api/claims');
  },

  async createClaim(payload: {
    title: string;
    category: 'WEATHER' | 'TRAFFIC' | 'HEALTH' | 'ACCIDENT';
    triggerSource?: 'MANUAL';
    disruptionHours: number;
    hospitalDays?: number;
    files?: File[];
  }) {
    if (payload.files && payload.files.length > 0) {
      const fd = new FormData();
      fd.append('title', payload.title);
      fd.append('category', payload.category);
      fd.append('disruptionHours', String(payload.disruptionHours));
      fd.append('triggerSource', 'MANUAL');
      if (payload.hospitalDays !== undefined) {
        fd.append('hospitalDays', String(payload.hospitalDays));
      }
      for (const file of payload.files.slice(0, 3)) {
        fd.append('photos', file);
      }
      return request('/api/claims', {
        method: 'POST',
        body: fd,
      });
    }

    const { files: _files, ...jsonPayload } = payload;
    return request('/api/claims', {
      method: 'POST',
      body: JSON.stringify(jsonPayload),
    });
  },

  async processClaim(claimId: string) {
    return request(`/api/claims/${claimId}/process`, {
      method: 'POST',
    });
  },

  async payoutClaim(claimId: string, payoutMethod = 'UPI Instant Transfer') {
    return request(`/api/claims/${claimId}/payout`, {
      method: 'POST',
      body: JSON.stringify({ payoutMethod }),
    });
  },

  async registerProfile(profile: any) {
    return request('/api/profile/register', {
      method: 'POST',
      body: JSON.stringify(profile),
    });
  },

  async autosaveProfile(profile: any) {
    return request('/api/profile/autosave', {
      method: 'POST',
      body: JSON.stringify(profile),
    });
  },

  async updateBehavioral(behavioral: any) {
    return request('/api/profile/behavioral', {
      method: 'PATCH',
      body: JSON.stringify(behavioral),
    });
  },

  async getProfile() {
    return request('/api/profile');
  },

  async updateNominee(nominee: { name: string; relation: string; phone: string }) {
    return request('/api/profile/nominee', {
      method: 'PATCH',
      body: JSON.stringify(nominee),
    });
  },

  // --- Shift Mode ---
  async getShiftStatus() {
    return request('/api/shifts/status');
  },

  async startShift(city?: string) {
    return request('/api/shifts/start', {
      method: 'POST',
      body: JSON.stringify(city ? { city } : {}),
    });
  },

  async endShift() {
    return request('/api/shifts/end', {
      method: 'POST',
    });
  },

  // --- Wallet & AutoPay ---
  async getWallet(type?: string) {
    const qs = type && type !== 'ALL' ? `?type=${encodeURIComponent(type)}` : '';
    return request(`/api/wallet${qs}`);
  },

  async updateMandate(action: 'create' | 'pause' | 'revoke', upiId?: string, maxAmount = 500) {
    return request('/api/wallet/mandate', {
      method: 'POST',
      body: JSON.stringify({ action, upiId, maxAmount }),
    });
  },

  async updateWalletSettings(deductUnpaidFromPayout: boolean) {
    return request('/api/wallet/settings', {
      method: 'PATCH',
      body: JSON.stringify({ deductUnpaidFromPayout }),
    });
  },

  async simulateWeeklyBilling() {
    return request('/api/wallet/simulate-weekly-billing', {
      method: 'POST',
    });
  },

  // --- Forecast & Web Push ---
  async getWeatherForecast() {
    return request('/api/weather/forecast');
  },

  async getVapidPublicKey() {
    return request<{ success: boolean; configured: boolean; publicKey: string | null }>(
      '/api/notifications/vapid-public-key'
    );
  },

  async subscribePush(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }) {
    return request('/api/notifications/push-subscribe', {
      method: 'POST',
      body: JSON.stringify(subscription),
    });
  },

  // --- Assistant ---
  async chatAssistant(message: string, language: 'en' | 'hi' | 'te') {
    return request('/api/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ message, language }),
    });
  },

  // --- Safe Rider Rewards ---
  async getRewardsStatus() {
    return request('/api/rewards/status');
  },

  async setLeaderboardOptIn(optIn: boolean) {
    return request('/api/rewards/opt-in', {
      method: 'POST',
      body: JSON.stringify({ optIn }),
    });
  },

  async checkSafetyWeek() {
    return request('/api/rewards/check-week', {
      method: 'POST',
    });
  },

  // --- Referrals ---
  async getReferrals() {
    return request('/api/referrals');
  },

  async applyReferralCode(referralCode: string) {
    return request('/api/referrals/apply', {
      method: 'POST',
      body: JSON.stringify({ referralCode }),
    });
  },

  // --- Admin Fraud & Trigger Rules ---
  async getAdminFraud() {
    return request('/api/admin/fraud');
  },

  async freezeUserPayouts(userId: string, frozen: boolean, reason?: string) {
    return request(`/api/admin/users/${userId}/freeze-payouts`, {
      method: 'POST',
      body: JSON.stringify({ frozen, reason }),
    });
  },

  async getTriggerRules() {
    return request('/api/admin/trigger-rules');
  },

  async publishTriggerRules(rules: any[], reason: string) {
    return request('/api/admin/trigger-rules', {
      method: 'POST',
      body: JSON.stringify({ rules, reason }),
    });
  },

  async dryRunTriggerRules(rules: any[]) {
    return request('/api/admin/trigger-rules/dry-run', {
      method: 'POST',
      body: JSON.stringify({ rules }),
    });
  },

  async runAdminWeeklyBilling() {
    return request('/api/admin/billing/run', {
      method: 'POST',
    });
  },

  // --- Public Transparency Log ---
  async getPublicTriggers() {
    return request('/api/public/triggers');
  },

  // --- Partner Portal ---
  async getPartnerOverview() {
    return request('/api/partner/overview');
  },

  async enrollPartnerCsv(csv: string) {
    return request('/api/partner/enroll-csv', {
      method: 'POST',
      body: JSON.stringify({ csv }),
    });
  },
};

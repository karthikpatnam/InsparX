// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MotionConfig } from 'motion/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminConsole } from '../src/components/AdminConsole';
import { AssistantDrawer } from '../src/components/AssistantDrawer';
import { Dashboard } from '../src/components/Dashboard';
import { Monitoring } from '../src/components/Monitoring';
import { NotificationsPage } from '../src/components/NotificationsPage';
import { Onboarding } from '../src/components/Onboarding';
import { PartnerPortal } from '../src/components/PartnerPortal';
import { Profile } from '../src/components/Profile';
import { PublicTriggers } from '../src/components/PublicTriggers';
import { Wallet } from '../src/components/Wallet';
import { I18nProvider } from '../src/context/I18nContext';
import * as NotificationContext from '../src/context/NotificationContext';
import { api } from '../src/services/api';

vi.mock('../src/components/ZoneMap', () => ({
  default: ({ city, riskTier }: { city: string; riskTier: string }) => (
    <div data-testid="mock-zone-map">
      Map: {city} ({riskTier})
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Full-Feature Frontend UI Verification', () => {
  it('Onboarding: completes 4-step wizard with accessible inputs and toggles', async () => {
    vi.spyOn(api, 'autosaveProfile').mockResolvedValue({ success: true });
    const regSpy = vi.spyOn(api, 'registerProfile').mockResolvedValue({ success: true });
    const onComplete = vi.fn();

    render(
      <MotionConfig reducedMotion="always">
        <Onboarding initialName="Asha Devi" onComplete={onComplete} />
      </MotionConfig>
    );

    expect(screen.getByLabelText(/full name/i)).toHaveValue('Asha Devi');
    fireEvent.click(screen.getByRole('button', { name: 'Female' }));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    expect(await screen.findByLabelText(/city/i)).toHaveValue('Mumbai');
    expect(screen.getByLabelText(/primary platform/i)).toHaveValue('Swiggy');
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    expect(await screen.findByLabelText(/hours \/ day/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/daily earnings/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    const locSwitch = await screen.findByRole('switch', { name: /location telemetry/i });
    expect(locSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('button', { name: /complete setup/i }));

    await waitFor(() => {
      expect(regSpy).toHaveBeenCalledTimes(1);
      expect(onComplete).toHaveBeenCalledTimes(1);
    });
  });

  it('Dashboard: renders hero, toggles Shift Mode, checks live triggers, and updates policy plan', async () => {
    const baseDashboard = {
      policyNumber: 'POL-1001',
      policyTier: 'Shield Plus',
      policyStatus: 'ACTIVE',
      billingMode: 'weekly',
      hourlyRate: 1.6,
      premium: 45,
      coverageLimit: 35000,
      coverageRemaining: 35000,
      riskScore: 'Low',
      numericRiskScore: 24,
      safetyIndex: 91,
      location: 'Andheri, Mumbai',
      city: 'Mumbai',
      platform: 'Swiggy',
      weatherAlert: 'Clear conditions across Mumbai corridor.',
      premiumReasoning: 'Safe rider discount applied.',
      addons: [],
      behavioral: {
        avgDailyTrips: 20,
        nightShiftRatio: 15,
        safetyDrivingScore: 91,
        harshBrakingEvents: 1,
        zoneRiskLevel: 'Low',
        weatherExposureHours: 6,
      },
      aiPricing: {
        recommendedPremium: 45,
        adjustmentReason: 'Low risk baseline',
        riskAnalysis: 'Consistent safe riding score.',
        coverageSuggestions: ['Consider Monsoon Surge Cover'],
        source: 'heuristic',
        updatedAt: new Date().toISOString(),
      },
      liveWeather: {
        city: 'Mumbai',
        condition: 'Clear Sky',
        temperatureC: 30,
        precipitationMmH: 0,
        windSpeedKmh: 12,
        usAqi: 68,
        humidityPct: 62,
        source: 'open-meteo',
        observedAt: new Date().toISOString(),
      },
      parametricTriggers: [
        {
          id: 'HEAVY_RAIN',
          name: 'Heavy Rain',
          observed: 0,
          threshold: 7.5,
          unit: 'mm/h',
          proximityPct: 0,
          firing: false,
          eligible: true,
          lostHours: 3,
          ineligibleReason: null,
        },
      ],
      shiftSummary: { activeShift: null, coveredHoursThisWeek: 4 },
      triggers: [],
      premiumHistory: [],
    };

    vi.spyOn(api, 'getDashboard').mockResolvedValue(baseDashboard);
    vi.spyOn(api, 'getPolicies').mockResolvedValue({
      policy: { tier: 'Shield Plus', addons: [] },
      availableTiers: [
        { tier: 'Essential', basePremium: 29, coverageLimit: 20000, description: 'Core weather cover' },
        { tier: 'Shield Plus', basePremium: 45, coverageLimit: 35000, description: 'Full parametric cover' },
      ],
      availableAddons: [{ name: 'Monsoon Surge Cover', weeklyPrice: 12 }],
    });
    vi.spyOn(api, 'getRewardsStatus').mockResolvedValue({
      streakWeeks: 4,
      discountInr: 4,
      leaderboardOptIn: false,
      badges: ['4-Week Safe Streak'],
      city: 'Mumbai',
      leaderboard: [],
    });
    vi.spyOn(api, 'getVapidPublicKey').mockResolvedValue({ success: true, configured: false, publicKey: null });
    const startShiftSpy = vi.spyOn(api, 'startShift').mockResolvedValue({ success: true });
    const autoCheckSpy = vi.spyOn(api, 'autoCheckClaims').mockResolvedValue({ createdClaims: [] });
    const selectPolicySpy = vi.spyOn(api, 'selectPolicy').mockResolvedValue({ success: true });

    render(
      <I18nProvider>
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      </I18nProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /go on shift/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /go on shift/i }));
    await waitFor(() => expect(startShiftSpy).toHaveBeenCalledWith('Mumbai'));

    fireEvent.click(screen.getByRole('button', { name: /check live triggers now/i }));
    await waitFor(() => expect(autoCheckSpy).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /configure plan/i }));
    fireEvent.click(screen.getByRole('button', { name: /save policy & recalculate/i }));
    await waitFor(() => expect(selectPolicySpy).toHaveBeenCalledWith('Shield Plus', [], 'weekly'));
  });

  it('Wallet: renders running balance, validates UPI mandate, and filters ledger entries', async () => {
    vi.spyOn(api, 'getProfile').mockResolvedValue({ name: 'Rahul Verma', upiId: '' });
    const getWalletSpy = vi.spyOn(api, 'getWallet').mockResolvedValue({
      balance: 210.5,
      unpaidPremiumBalance: 0,
      deductUnpaidFromPayout: false,
      mandate: null,
      entries: [
        {
          id: 'w1',
          type: 'PAYOUT_CREDIT',
          amount: 255,
          balanceAfter: 255,
          description: 'Heavy Rain payout',
          createdAt: new Date().toISOString(),
        },
      ],
    });
    const mandateSpy = vi.spyOn(api, 'updateMandate').mockResolvedValue({ success: true });

    render(<Wallet />);

    await waitFor(() => {
      expect(screen.getByTestId('wallet-balance')).toBeInTheDocument();
    });

    const upiInput = screen.getByLabelText(/mandate upi id/i);
    fireEvent.change(upiInput, { target: { value: 'invalid-upi' } });
    fireEvent.click(screen.getByRole('button', { name: /create mandate/i }));
    expect(mandateSpy).not.toHaveBeenCalled();

    fireEvent.change(upiInput, { target: { value: 'rahul@okaxis' } });
    fireEvent.click(screen.getByRole('button', { name: /create mandate/i }));
    await waitFor(() => expect(mandateSpy).toHaveBeenCalledWith('create', 'rahul@okaxis'));

    fireEvent.click(screen.getByRole('button', { name: 'PAYOUT CREDIT' }));
    await waitFor(() => expect(getWalletSpy).toHaveBeenCalledWith('PAYOUT_CREDIT'));
  });

  it('Profile: updates UPI preferences, pauses cover, saves nominee, and applies referral', async () => {
    vi.spyOn(api, 'getProfile').mockResolvedValue({
      name: 'Rahul Verma',
      email: 'rahul@insparx.in',
      phone: '9820012345',
      city: 'Mumbai',
      dob: '1997-06-15',
      gender: 'Male',
      platform: 'Swiggy',
      workType: 'Full-Time',
      workingHours: 8,
      dailyEarnings: 900,
      upiId: 'rahul@okaxis',
      locationPermission: true,
      notificationOptIn: true,
      behavioral: { safetyDrivingScore: 90, nightShiftRatio: 15, zoneRiskLevel: 'Low' },
    });
    vi.spyOn(api, 'getPolicies').mockResolvedValue({
      policy: { tier: 'Shield Plus', policyNumber: 'POL-9', status: 'ACTIVE', coverageLimit: 35000, dynamicPremium: 45 },
    });
    vi.spyOn(api, 'getReferrals').mockResolvedValue({
      referralCode: 'INSPX-ABC123',
      shareLink: 'https://insparx.in/?ref=INSPX-ABC123',
      referredCount: 1,
      totalBonusEarned: 50,
      referredByApplied: false,
    });
    const autosaveSpy = vi.spyOn(api, 'autosaveProfile').mockResolvedValue({ profile: { upiId: 'rahul@okaxis' } });
    const pauseSpy = vi.spyOn(api, 'pausePolicy').mockResolvedValue({
      policy: { tier: 'Shield Plus', policyNumber: 'POL-9', status: 'PAUSED', coverageLimit: 35000, dynamicPremium: 45 },
    });
    const nomineeSpy = vi.spyOn(api, 'updateNominee').mockResolvedValue({
      nominee: { name: 'Sunita Verma', relation: 'Spouse', phone: '9876543210' },
    });
    const referralSpy = vi.spyOn(api, 'applyReferralCode').mockResolvedValue({ message: 'Referral linked!' });

    render(
      <I18nProvider>
        <Profile />
      </I18nProvider>
    );

    await waitFor(() => expect(screen.getByText('Rahul Verma')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /save upi & consents/i }));
    await waitFor(() => expect(autosaveSpy).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /pause weekly cover/i }));
    await waitFor(() => expect(pauseSpy).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText(/nominee full name/i), { target: { value: 'Sunita Verma' } });
    fireEvent.change(screen.getByLabelText(/relation/i), { target: { value: 'Spouse' } });
    fireEvent.change(screen.getByLabelText(/nominee phone/i), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /save nominee details/i }));
    await waitFor(() =>
      expect(nomineeSpy).toHaveBeenCalledWith({
        name: 'Sunita Verma',
        relation: 'Spouse',
        phone: '9876543210',
      })
    );

    fireEvent.change(screen.getByLabelText(/referral code/i), { target: { value: 'INSPX-XYZ999' } });
    fireEvent.click(screen.getByRole('button', { name: /^apply$/i }));
    await waitFor(() => expect(referralSpy).toHaveBeenCalledWith('INSPX-XYZ999'));
  });

  it('Monitoring, NotificationsPage, PublicTriggers, PartnerPortal, AssistantDrawer, and AdminConsole render and execute core actions', async () => {
    // Monitoring
    vi.spyOn(api, 'getMonitoring').mockResolvedValue({
      platform: 'Swiggy',
      location: 'Andheri, Mumbai',
      city: 'Mumbai',
      riskTier: 'Low',
      numericRiskScore: 24,
      safetyIndex: 91,
      visibility: 'Clear',
      traffic: 'Moderate',
      behavioral: { safetyDrivingScore: 91, avgDailyTrips: 20 },
      liveWeather: {
        lat: 19.076,
        lon: 72.8777,
        temperatureC: 29,
        condition: 'Clear',
        precipitationMmH: 0,
        windSpeedKmh: 10,
        usAqi: 70,
        source: 'open-meteo',
      },
      triggers: [],
    });

    const { unmount: unmountMon } = render(
      <I18nProvider>
        <Monitoring />
      </I18nProvider>
    );
    await waitFor(() => expect(screen.getByTestId('mock-zone-map')).toBeInTheDocument());
    unmountMon();

    // NotificationsPage
    const markAllRead = vi.fn();
    vi.spyOn(NotificationContext, 'useNotifications').mockReturnValue({
      notifications: [
        {
          id: 'n1',
          userId: 'u1',
          type: 'WEATHER',
          title: 'Rain Alert',
          body: 'Heavy rain expected in Mumbai',
          read: false,
          createdAt: new Date().toISOString(),
        },
      ],
      unreadCount: 1,
      connected: true,
      loading: false,
      refresh: vi.fn(),
      markAllRead,
      markRead: vi.fn(),
    });
    const { unmount: unmountNotif } = render(<NotificationsPage />);
    expect(screen.getByText('Rain Alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /mark all read/i }));
    expect(markAllRead).toHaveBeenCalledTimes(1);
    unmountNotif();

    // PublicTriggers
    vi.spyOn(api, 'getPublicTriggers').mockResolvedValue({
      totalEvents: 2,
      totalWorkersPaid: 14,
      activeRuleVersion: { version: 3 },
      logs: [
        {
          id: 'log1',
          city: 'Mumbai',
          triggerName: 'Heavy Rain',
          metric: 'precipitation',
          observedValue: 12,
          threshold: 7.5,
          unit: 'mm/h',
          ruleVersion: 3,
          dataSource: 'Open-Meteo',
          firedAt: new Date().toISOString(),
          workersPaid: 14,
        },
      ],
    });
    const { unmount: unmountPub } = render(
      <MemoryRouter>
        <PublicTriggers />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText('Heavy Rain')).toBeInTheDocument());
    unmountPub();

    // PartnerPortal
    vi.spyOn(api, 'getPartnerOverview').mockResolvedValue({
      totalRiders: 3,
      activeCoverageCount: 3,
      totalCoverageLimit: 105000,
      totalPremiumPaidByPartner: 135,
      totalPayoutsDisbursed: 0,
      aggregatePaidClaimsCount: 0,
      aggregateClaimsCount: 0,
      cityBreakdown: [{ city: 'Mumbai', riders: 3, activePolicies: 3, payoutsDisbursed: 0 }],
    });
    const enrollSpy = vi.spyOn(api, 'enrollPartnerCsv').mockResolvedValue({
      enrolledCount: 3,
      totalPremiumPaid: 135,
    });
    const { unmount: unmountPartner } = render(<PartnerPortal />);
    await waitFor(() => expect(screen.getByText('Partner Fleet Coverage')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /enroll riders & pay premiums/i }));
    await waitFor(() => expect(enrollSpy).toHaveBeenCalledTimes(1));
    unmountPartner();

    // AssistantDrawer
    vi.spyOn(api, 'chatAssistant').mockResolvedValue({
      reply: 'Prepared your manual rain claim card.',
      source: 'deterministic',
      pendingClaimDraft: {
        title: 'Heavy Rain Disruption',
        category: 'WEATHER',
        disruptionHours: 3,
      },
    });
    const createClaimSpy = vi.spyOn(api, 'createClaim').mockResolvedValue({
      claim: { claimNumber: 'CLM-555' },
    });
    const { unmount: unmountAssist } = render(
      <I18nProvider>
        <AssistantDrawer />
      </I18nProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: /open insparx assistant/i }));
    fireEvent.change(screen.getByPlaceholderText(/ask about policy, wallet, weather/i), {
      target: { value: 'File a rain claim' },
    });
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));
    await waitFor(() => expect(screen.getByText('Heavy Rain Disruption')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /confirm & file claim/i }));
    await waitFor(() => expect(createClaimSpy).toHaveBeenCalledTimes(1));
    unmountAssist();

    // AdminConsole
    vi.spyOn(api, 'getAdminOverview').mockResolvedValue({
      success: true,
      databaseMode: 'supabase',
      totalUsers: 5,
      onboardedUsers: 4,
      activePoliciesCount: 4,
      reviewQueueCount: 1,
      pendingClaimsCount: 1,
      totalPaidOut: 1200,
      liveConnections: 1,
      activeSimulations: [],
      lastSweepResult: null,
      users: [],
      policies: [],
      claims: [],
    });
    vi.spyOn(api, 'getAdminAnalytics').mockResolvedValue({
      weeklyPremiumPool: 200,
      lossRatio30d: 12,
      zeroTouchShare: 80,
      dailyClaims: [],
      statusBreakdown: [],
    });
    vi.spyOn(api, 'getAdminAuditLogs').mockResolvedValue({ success: true, logs: [] });
    vi.spyOn(api, 'getAdminFraud').mockResolvedValue({ users: [] });
    vi.spyOn(api, 'getTriggerRules').mockResolvedValue({ activeVersion: { rules: [] }, versions: [] });
    const sweepSpy = vi.spyOn(api, 'runParametricSweep').mockResolvedValue({
      sweepResult: { citiesChecked: ['Mumbai'], claimsCreated: [] },
    });

    render(<AdminConsole />);
    await waitFor(() => expect(screen.getByText(/platform risk & claims control/i)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /run sweep now/i }));
    await waitFor(() => expect(sweepSpy).toHaveBeenCalledTimes(1));
  });
});

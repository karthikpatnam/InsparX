import { hashPassword } from '../middleware/auth.js';
import { dataStore } from './dataStore.js';
import { createOrRefreshPolicyForUser } from './riskEngine.js';

export async function ensureDemoAndAdminAccounts(): Promise<void> {
  const accounts = [
    {
      email: 'demo.worker@insparx.in',
      password: 'Demo@1234',
      phone: '9820012345',
      name: 'Rahul Verma',
      role: 'worker' as const,
      city: 'Mumbai',
      platform: 'Swiggy',
      workType: 'Full-Time',
      workingHours: 9,
      dailyEarnings: 950,
      tier: 'Shield Plus' as const,
      behavioral: {
        avgDailyTrips: 22,
        nightShiftRatio: 18,
        safetyDrivingScore: 91,
        harshBrakingEvents: 1,
        zoneRiskLevel: 'Low' as const,
        weatherExposureHours: 6,
      },
    },
    {
      email: 'admin@insparx.in',
      password: 'Admin@1234',
      phone: '9820099999',
      name: 'InsparX Admin',
      role: 'admin' as const,
      city: 'Mumbai',
      platform: 'Swiggy',
      workType: 'Full-Time',
      workingHours: 8,
      dailyEarnings: 1200,
      tier: 'Sanctuary Pro' as const,
      behavioral: {
        avgDailyTrips: 16,
        nightShiftRatio: 10,
        safetyDrivingScore: 95,
        harshBrakingEvents: 0,
        zoneRiskLevel: 'Low' as const,
        weatherExposureHours: 4,
      },
    },
    {
      email: 'partner@insparx.in',
      password: 'Partner@1234',
      phone: '9820088888',
      name: 'Swiggy Fleet Partner',
      role: 'partner' as const,
      city: 'Mumbai',
      platform: 'Swiggy',
      workType: 'Full-Time',
      workingHours: 8,
      dailyEarnings: 1000,
      tier: 'Shield Plus' as const,
      behavioral: {
        avgDailyTrips: 18,
        nightShiftRatio: 15,
        safetyDrivingScore: 90,
        harshBrakingEvents: 1,
        zoneRiskLevel: 'Low' as const,
        weatherExposureHours: 5,
      },
    },
  ];

  for (const acc of accounts) {
    try {
      const existing = await dataStore.findUserByEmail(acc.email);
      if (existing) continue;

      const user = await dataStore.createUser({
        email: acc.email,
        phone: acc.phone,
        name: acc.name,
        role: acc.role,
        passwordHash: hashPassword(acc.password),
        authProvider: 'email',
        dob: '1997-06-15',
        gender: 'Male',
        city: acc.city,
        platform: acc.platform,
        workType: acc.workType,
        workingHours: acc.workingHours,
        dailyEarnings: acc.dailyEarnings,
        locationPermission: true,
        notificationOptIn: true,
        onboarded: true,
        behavioral: acc.behavioral,
      });

      const { policy } = await createOrRefreshPolicyForUser(user, acc.tier, []);
      await dataStore.upsertPolicy(policy);
      await dataStore.seedClaimsIfEmpty(user.id);
      console.log(`[Seed] Ready ${acc.role} account: ${acc.email}`);
    } catch (err) {
      console.warn(`[Seed] Skipped ${acc.email}:`, (err as Error).message);
    }
  }
}

import { UserRecord } from '../models/schemas.js';
import { dataStore } from './dataStore.js';

export interface SafeRiderStatus {
  streakWeeks: number;
  qualifiesThisWeek: boolean;
  badges: string[];
  discountInr: number;
  nextMilestoneWeeks: number | null;
  leaderboardOptIn: boolean;
}

export function isQualifyingSafeWeek(user: UserRecord): boolean {
  const b = user.behavioral;
  if (!b) return false;
  return b.safetyDrivingScore >= 85 && b.harshBrakingEvents <= 2;
}

export function computeStreakBadgesAndDiscount(streakWeeks: number): {
  badges: string[];
  discountInr: number;
  nextMilestoneWeeks: number | null;
} {
  const badges: string[] = [];
  if (streakWeeks >= 4) badges.push('4-Week Safe Streak');
  if (streakWeeks >= 12) badges.push('12-Week Safe Streak');
  if (streakWeeks >= 26) badges.push('26-Week Safe Streak');

  let discountInr = 0;
  if (streakWeeks >= 26) discountInr = 5;
  else if (streakWeeks >= 12) discountInr = 3;
  else if (streakWeeks >= 4) discountInr = 1;

  const nextMilestoneWeeks =
    streakWeeks < 4 ? 4 : streakWeeks < 12 ? 12 : streakWeeks < 26 ? 26 : null;

  return { badges, discountInr, nextMilestoneWeeks };
}

export function getSafeRiderStatusForUser(user: UserRecord): SafeRiderStatus {
  const qualifiesThisWeek = isQualifyingSafeWeek(user);
  const rawWeeks = Number(user.safetyStreakWeeks ?? 0);
  const effectiveWeeks = qualifiesThisWeek && rawWeeks === 0 ? 1 : rawWeeks;
  const { badges, discountInr, nextMilestoneWeeks } = computeStreakBadgesAndDiscount(effectiveWeeks);

  return {
    streakWeeks: effectiveWeeks,
    qualifiesThisWeek,
    badges: user.safetyBadges && user.safetyBadges.length > 0 ? user.safetyBadges : badges,
    discountInr,
    nextMilestoneWeeks,
    leaderboardOptIn: Boolean(user.leaderboardOptIn),
  };
}

export async function recordWeeklySafetyCheckForUser(userId: string): Promise<SafeRiderStatus> {
  const user = await dataStore.findUserById(userId);
  if (!user) throw new Error('User not found');

  const qualifies = isQualifyingSafeWeek(user);
  const nextWeeks = qualifies ? (user.safetyStreakWeeks ?? 0) + 1 : 0;
  const { badges, discountInr, nextMilestoneWeeks } = computeStreakBadgesAndDiscount(nextWeeks);

  await dataStore.updateUser(user.id, {
    safetyStreakWeeks: nextWeeks,
    safetyBadges: badges,
  });

  return {
    streakWeeks: nextWeeks,
    qualifiesThisWeek: qualifies,
    badges,
    discountInr,
    nextMilestoneWeeks,
    leaderboardOptIn: Boolean(user.leaderboardOptIn),
  };
}

export function toInitials(name: string): string {
  const parts = (name || 'Rider')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'R.';
  if (parts.length === 1) return `${parts[0].charAt(0).toUpperCase()}.`;
  return `${parts[0].charAt(0).toUpperCase()}.${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

export async function getCityLeaderboard(city: string) {
  const allUsers = await dataStore.getAllUsers();
  const normalizedCity = (city || 'Mumbai').trim().toLowerCase();

  const optedIn = allUsers.filter(
    (u) =>
      u.role !== 'admin' &&
      u.role !== 'partner' &&
      Boolean(u.leaderboardOptIn) &&
      (u.city || 'Mumbai').trim().toLowerCase() === normalizedCity
  );

  return optedIn
    .map((u) => {
      const status = getSafeRiderStatusForUser(u);
      return {
        initials: toInitials(u.name),
        streakWeeks: status.streakWeeks,
        safetyScore: u.behavioral?.safetyDrivingScore ?? 85,
        badges: status.badges,
        isCurrentUserId: u.id,
      };
    })
    .sort((a, b) => b.streakWeeks - a.streakWeeks || b.safetyScore - a.safetyScore)
    .slice(0, 15);
}

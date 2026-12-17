import type { StoredUser } from './leaderboardStore';
import type { RarestAchievement } from './achievements';

export interface UserStatsRecord {
  username: string;
  displayName: string;
  pfpUrl: string;
  beetles: number;
  pokes: number;
  socialCredit: number;
  // Added later than the rest: absent on records not refetched since
  pageViews?: number;
  achievements?: number;
  // Absent too when the user has no achievements
  rarest?: RarestAchievement;
}

// One record per user, keyed by lowercase username.
//   at:    when the profile was last attempted (0 = never)
//   stats: the last successful fetch, kept when a later fetch fails
//   gone:  the API said the user no longer exists
export interface UserRecord {
  at: number;
  stats?: UserStatsRecord;
  gone?: boolean;
}

export type UserRecords = Record<string, UserRecord>;

// Redis hash holding every UserRecord as JSON
export const USER_RECORDS_KEY = 'user-records';

export const recordKey = (username: string) => username.toLowerCase();

// The users to refresh this run: oldest attempt first (never attempted = 0).
// Candidates are the crawled user list plus everyone already recorded, so a
// user found through a profile view keeps being refreshed too.
// Among equally stale users, the ones with the most beetles go first: they
// are at the top of the default view, where stale numbers are most visible.
export function pickStalest(usernames: string[], records: UserRecords, limit: number): string[] {
  const candidates = new Map<string, number>();
  for (const username of usernames) {
    const key = recordKey(username);
    candidates.set(key, records[key]?.at ?? 0);
  }
  for (const [key, record] of Object.entries(records)) {
    if (!candidates.has(key)) candidates.set(key, record.at);
  }

  const beetles = (key: string) => records[key]?.stats?.beetles ?? 0;

  return Array.from(candidates)
    .sort((a, b) => a[1] - b[1] || beetles(b[0]) - beetles(a[0]))
    .slice(0, limit)
    .map(([key]) => key);
}

// Users with the same score share a rank, and the next rank skips ahead
// (1, 2, 2, 4).
function rankBy(users: UserStatsRecord[], score: (user: UserStatsRecord) => number): Map<string, number> {
  const sorted = [...users].sort((a, b) => score(b) - score(a));
  const ranks = new Map<string, number>();
  let rank = 1;
  sorted.forEach((user, index) => {
    if (index > 0 && score(user) !== score(sorted[index - 1])) rank = index + 1;
    ranks.set(user.username, rank);
  });
  return ranks;
}

// Every recorded user who still exists, sorted by beetles, with all ranks.
export function buildLeaderboard(records: UserRecords): StoredUser[] {
  const users = Object.values(records)
    .filter((record): record is UserRecord & { stats: UserStatsRecord } => !record.gone && !!record.stats)
    .map(record => record.stats);

  const beetlesRanks = rankBy(users, user => user.beetles);
  const pokesRanks = rankBy(users, user => user.pokes);
  const socialCreditRanks = rankBy(users, user => user.socialCredit);
  const pageViewsRanks = rankBy(users, user => user.pageViews ?? 0);
  const achievementsRanks = rankBy(users, user => user.achievements ?? 0);

  return [...users]
    .sort((a, b) => b.beetles - a.beetles)
    .map(user => ({
      ...user,
      rank: beetlesRanks.get(user.username)!,
      pokesRank: pokesRanks.get(user.username)!,
      socialCreditRank: socialCreditRanks.get(user.username)!,
      pageViewsRank: pageViewsRanks.get(user.username)!,
      achievementsRank: achievementsRanks.get(user.username)!,
    }));
}

// First run after moving to per-user records: start from the leaderboard
// that is already stored, so the site never shrinks to one batch of users.
// at: 0 puts every seeded user at the front of the refresh order.
export function seedRecords(leaderboard: UserStatsRecord[]): UserRecords {
  const records: UserRecords = {};
  for (const user of leaderboard) {
    records[recordKey(user.username)] = {
      at: 0,
      stats: {
        username: user.username,
        displayName: user.displayName,
        pfpUrl: user.pfpUrl,
        beetles: user.beetles,
        pokes: user.pokes,
        socialCredit: user.socialCredit,
      },
    };
  }
  return records;
}

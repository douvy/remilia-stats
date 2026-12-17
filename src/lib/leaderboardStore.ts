import { getRedisClient, parseStored, type RedisClient } from './redis';
import type { LeaderboardMeta } from './health';
import { pickLeaders, type Leader } from './leaders';
import type { RarestAchievement } from './achievements';

export interface StoredUser {
  username: string;
  displayName: string;
  pfpUrl: string;
  beetles: number;
  pokes: number;
  socialCredit: number;
  pageViews?: number;
  achievements?: number;
  rarest?: RarestAchievement;
  rank: number;
  pokesRank?: number;
  socialCreditRank?: number;
  pageViewsRank?: number;
  achievementsRank?: number;
}

export interface StoredLeaderboard {
  // Sorted by beetles, highest first. Shared between requests: do not mutate.
  users: readonly StoredUser[];
  meta: LeaderboardMeta & { totalPokes?: number; activeUsers?: number };
  // Worked out once per cache load, not per request
  leaders: Leader[];
}

// The leaderboard is one ~1MB JSON value that only changes every 4 hours.
// Without this, every page view, search and profile load downloads and
// parses all of it again.
const CACHE_TTL_MS = 60000;

let cached: { value: StoredLeaderboard; expires: number } | null = null;

// `client` is only passed by tests
export async function getStoredLeaderboard(now = Date.now(), client?: RedisClient): Promise<StoredLeaderboard | null> {
  if (cached && cached.expires > now) return cached.value;

  const redis: RedisClient = client ?? await getRedisClient();
  const [leaderboardData, metaData] = await Promise.all([
    redis.get('beetles-leaderboard'),
    redis.get('beetles-leaderboard-meta'),
  ]);

  // A missing leaderboard is not cached, so the first sync shows up at once
  if (!leaderboardData) return null;

  const users = parseStored<StoredUser[]>(leaderboardData);
  const value: StoredLeaderboard = {
    users,
    meta: metaData ? parseStored<StoredLeaderboard['meta']>(metaData) : {},
    leaders: pickLeaders(users),
  };
  cached = { value, expires: now + CACHE_TTL_MS };
  return value;
}

export function resetLeaderboardCache(): void {
  cached = null;
}

// The sync runs every 30 minutes. Past 2 hours, four runs in a row have failed.
export const STALE_AFTER_HOURS = 2;

export interface LeaderboardMeta {
  lastUpdated?: string;
  totalUsers?: number;
  totalPokes?: number;
  totalSocialCredit?: number;
  topBeetles?: number;
}

export interface HealthReport {
  ok: boolean;
  problems: string[];
  lastUpdated: string | null;
  ageHours: number | null;
  totalUsers: number;
}

// A stat that is 0 for every user means the upstream API changed shape and
// the sync is storing defaults. The sync itself still "succeeds" in that
// case, so it has to be checked separately from staleness.
const STATS: Array<[keyof LeaderboardMeta, string]> = [
  ['topBeetles', 'beetles'],
  ['totalPokes', 'pokes'],
  ['totalSocialCredit', 'social credit'],
];

export function evaluateHealth(meta: LeaderboardMeta | null, now: number): HealthReport {
  if (!meta?.lastUpdated) {
    return { ok: false, problems: ['no leaderboard data'], lastUpdated: null, ageHours: null, totalUsers: 0 };
  }

  const problems: string[] = [];
  const ageHours = Math.round(((now - Date.parse(meta.lastUpdated)) / 3600000) * 10) / 10;

  if (!(ageHours <= STALE_AFTER_HOURS)) {
    problems.push(`last successful sync was ${ageHours}h ago (limit ${STALE_AFTER_HOURS}h)`);
  }
  for (const [key, label] of STATS) {
    if (!meta[key]) problems.push(`${label} is 0 for every user`);
  }

  return {
    ok: problems.length === 0,
    problems,
    lastUpdated: meta.lastUpdated,
    ageHours,
    totalUsers: meta.totalUsers ?? 0,
  };
}

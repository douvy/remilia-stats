export type LeaderStat = 'beetles' | 'pokes' | 'socialCredit' | 'pageViews' | 'achievements';

export interface Leader {
  stat: LeaderStat;
  username: string;
  displayName: string;
  pfpUrl: string;
  value: number;
  // How far ahead of second place. 0 when tied for first or alone on the board.
  lead: number;
}

interface LeaderSource {
  username: string;
  displayName: string;
  pfpUrl: string;
  beetles: number;
  pokes: number;
  socialCredit: number;
  // Missing until the user's profile has been refetched since views were added
  pageViews?: number;
  achievements?: number;
}

const STATS: LeaderStat[] = ['beetles', 'pokes', 'socialCredit', 'pageViews', 'achievements'];

// The stats added after launch. Each is missing on a user until that user's
// profile has been refetched.

const LATE_STATS = ['pageViews', 'achievements'] as const;

// Late stats fill in one user at a time as profiles are refetched. A leader
// picked from a partly filled board would be wrong, so there is none until
// this share of users has a value. Not 100%: a few profiles fail every time.
const MIN_COVERAGE = 0.95;

// The top user for each stat, in card order. One pass per stat, tracking the
// best and second-best values. On a tie the earlier user in the list wins.
export function pickLeaders(users: readonly LeaderSource[]): Leader[] {
  if (users.length === 0) return [];

  const notReady = LATE_STATS.filter((stat) => {
    const filled = users.reduce((count, user) => count + (user[stat] === undefined ? 0 : 1), 0);
    return filled < users.length * MIN_COVERAGE;
  });
  const stats = STATS.filter((stat) => !(notReady as LeaderStat[]).includes(stat));
  const valueOf = (user: LeaderSource, stat: LeaderStat) => user[stat] ?? 0;

  return stats.map((stat) => {
    let best = users[0];
    let second: number | null = null;

    for (let i = 1; i < users.length; i++) {
      const value = valueOf(users[i], stat);
      if (value > valueOf(best, stat)) {
        second = valueOf(best, stat);
        best = users[i];
      } else if (second === null || value > second) {
        second = value;
      }
    }

    return {
      stat,
      username: best.username,
      displayName: best.displayName,
      pfpUrl: best.pfpUrl,
      value: valueOf(best, stat),
      lead: second === null ? 0 : valueOf(best, stat) - second,
    };
  });
}

export type LeaderStat = 'beetles' | 'pokes' | 'socialCredit';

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
}

const STATS: LeaderStat[] = ['beetles', 'pokes', 'socialCredit'];

// The top user for each stat, in card order. One pass per stat, tracking the
// best and second-best values. On a tie the earlier user in the list wins.
export function pickLeaders(users: readonly LeaderSource[]): Leader[] {
  if (users.length === 0) return [];

  return STATS.map((stat) => {
    let best = users[0];
    let second: number | null = null;

    for (let i = 1; i < users.length; i++) {
      const value = users[i][stat];
      if (value > best[stat]) {
        second = best[stat];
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
      value: best[stat],
      lead: second === null ? 0 : best[stat] - second,
    };
  });
}

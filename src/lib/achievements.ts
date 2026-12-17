// A user's rarest achievement, as Remilia reports it: the achievement's own
// title and the share of all users who own it (0.0007 = 0.07%).
export interface RarestAchievement {
  title: string;
  share: number;
}

// Picks the achievement the fewest users own from a profile's
// `allAchievements`. Entries without a title or a usable share are skipped.
// On a tie the earlier entry wins.
export function pickRarestAchievement(achievements: unknown): RarestAchievement | undefined {
  if (!Array.isArray(achievements)) return undefined;

  let rarest: RarestAchievement | undefined;
  for (const entry of achievements) {
    if (!entry || typeof entry !== 'object') continue;
    const { title, ownershipPercentage: share } = entry as { title?: unknown; ownershipPercentage?: unknown };
    if (typeof title !== 'string' || !title) continue;
    if (typeof share !== 'number' || !(share >= 0 && share <= 1)) continue;
    if (!rarest || share < rarest.share) rarest = { title, share };
  }
  return rarest;
}

// 0.0007 -> "0.07%", 0.181 -> "18%". Two decimals only under 1%, where they matter.
export function formatShare(share: number): string {
  const percent = share * 100;
  return `${percent < 1 ? percent.toFixed(2) : Math.round(percent)}%`;
}

import { normalizePfpUrl } from './pfp';

export interface Friend {
  displayUsername: string;
  displayName: string;
  pfpUrl: string;
  cover: string | null;
}

// Every handle seen so far is [a-z0-9_] and at most 24 characters. Checked
// before a username is put into an upstream URL or a cache key.
export function isValidUsername(username: string): boolean {
  return /^[A-Za-z0-9_.-]{1,40}$/.test(username);
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

// The remilia API has sent friends in two shapes:
//   old: { displayUsername, displayName, pfpUrl }
//   new: { handle, display_name, profile_pic_url, cover }
// The components use the old field names. Returns null with no handle.
export function normalizeFriend(raw: unknown): Friend | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const friend = raw as Record<string, unknown>;

  const displayUsername = text(friend.handle) || text(friend.displayUsername);
  if (!displayUsername) return null;

  return {
    displayUsername,
    // display_name is often empty or a single space
    displayName: text(friend.display_name) || text(friend.displayName) || displayUsername,
    pfpUrl: normalizePfpUrl(text(friend.profile_pic_url) || text(friend.pfpUrl)),
    cover: text(friend.cover) || null,
  };
}

export function normalizeFriends(raw: unknown): Friend[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeFriend).filter((friend): friend is Friend => friend !== null);
}

// The leaderboard search falls back to partial matches, so a lookup for a
// user who is not on the leaderboard can return somebody else.
export function findExactUser<T extends { username: string }>(users: T[] | undefined, username: string): T | null {
  const wanted = username.toLowerCase();
  return users?.find(user => user.username.toLowerCase() === wanted) ?? null;
}

import { getRedisClient, hashSet, parseStored } from './redis';
import { fetchUpstream } from './upstream';
import { recordKey, USER_RECORDS_KEY, type UserRecord } from './rollingSync';
import { normalizePfpUrl } from './pfp';
import { parseSocialCredit } from './socialCredit';
import { pickRarestAchievement } from './achievements';
import { isValidUsername, normalizeFriends } from './profileShape';

// The upstream response is passed through to the client, so it stays loose.
export interface ProfileData {
  user?: Record<string, unknown>;
  meta?: { lastUpdated: string };
  [key: string]: unknown;
}

export type ProfileResult =
  | { ok: true; data: ProfileData }
  | { ok: false; status: number; error: string };

// Shared by the profile API route and the profile page metadata.
export async function getProfile(username: string): Promise<ProfileResult> {
  if (!isValidUsername(username)) {
    return { ok: false, status: 404, error: 'Profile not found' };
  }

  const redis = await getRedisClient();

  // Check short-term cache (2 min) to prevent duplicate API calls
  const profileCacheKey = `profile-view:${username.toLowerCase()}`;
  try {
    const cachedProfile = await redis.get(profileCacheKey);
    if (cachedProfile) {
      return { ok: true, data: parseStored<ProfileData>(cachedProfile) };
    }
  } catch (cacheError) {
    console.warn('Cache read failed, fetching fresh:', cacheError);
  }

  const response = await fetchUpstream(`https://www.remilia.net/api/profile/~${encodeURIComponent(username)}`);

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: `Failed to fetch profile for ${username}: ${response.status} ${response.statusText}`,
    };
  }

  const data = await response.json() as ProfileData;
  const user = data.user;

  if (user) {
    // Relative pfp URLs and the friend shape are fixed here, once, so the
    // cache and every client get the same thing
    user.pfpUrl = normalizePfpUrl(typeof user.pfpUrl === 'string' ? user.pfpUrl : '');
    user.friendsDisplayed = normalizeFriends(user.friendsDisplayed);

    // A viewed profile is a free refresh of that user's record, and it is
    // how users outside the crawled list get onto the leaderboard
    try {
      const name = typeof user.username === 'string' && user.username ? user.username : username;
      const record: UserRecord = {
        at: Date.now(),
        stats: {
          username: name,
          displayName: typeof user.displayName === 'string' && user.displayName ? user.displayName : name,
          pfpUrl: user.pfpUrl as string,
          beetles: Number(user.beetles) || 0,
          pokes: Number(user.pokes) || 0,
          socialCredit: parseSocialCredit(user.socialCredit),
          pageViews: Number(user.pageViews) || 0,
          achievements: Number(user.achievementsCount) || 0,
          rarest: pickRarestAchievement(user.allAchievements),
        },
      };
      await hashSet(redis, USER_RECORDS_KEY, { [recordKey(name)]: JSON.stringify(record) });
    } catch (cacheError) {
      console.warn('Failed to update user record:', cacheError);
    }
  }

  const enrichedData: ProfileData = {
    ...data,
    meta: { lastUpdated: new Date().toISOString() },
  };

  try {
    await redis.set(profileCacheKey, JSON.stringify(enrichedData), { ex: 120 });
  } catch (cacheError) {
    console.warn('Failed to cache profile view:', cacheError);
  }

  return { ok: true, data: enrichedData };
}

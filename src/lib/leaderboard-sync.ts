import { getRedisClient, parseStored, type RedisClient } from './redis';
import { normalizePfpUrl } from './pfp';
import type { RemiliaProfile } from '@/types/remilia';
import { parseSocialCredit } from './socialCredit';
import { extractFriendHandles } from './friends';
import { carryOverMissing } from './carryOver';

interface LeaderboardUser {
  username: string;
  displayName: string;
  pfpUrl: string;
  beetles: number;
  pokes: number;
  socialCredit: number;
  rank?: number;
}

interface SyncMetrics {
  totalUsers: number;
  successfulFetches: number;
  failedFetches: number;
  retryAttempts: number;
  cacheHits: number;
  startTime: number;
}

const USER_BATCH_SIZE = 50; // Conservative to avoid overwhelming API
const RATE_LIMIT_DELAY = 1500; // Generous delay between batches
const MAX_RETRIES = 3; // Handle rate limits with retries
const CONCURRENCY_LIMIT = 15; // Lower concurrency to reduce burst rate

// The user was deleted upstream. Not worth retrying.
class NotFoundError extends Error {}

async function fetchWithRetry(url: string, retries = MAX_RETRIES): Promise<unknown> {
  let lastError: Error;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'RemiliaStats/2.0',
        },
        signal: AbortSignal.timeout(20000),
      });

      if (response.status === 429) {
        const delay = Math.min(RATE_LIMIT_DELAY * attempt, 10000);
        console.warn(`Rate limited, waiting ${delay}ms (attempt ${attempt}/${retries})`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }

      if (response.status === 404) {
        throw new NotFoundError(`HTTP 404: ${response.statusText}`);
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      return await response.json();
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      lastError = error as Error;

      if (attempt === retries) break;

      const backoffDelay = Math.min(1000 * Math.pow(2, attempt - 1), 8000);
      console.warn(`Fetch failed (attempt ${attempt}/${retries}): ${lastError.message}. Retrying in ${backoffDelay}ms`);
      await new Promise(resolve => setTimeout(resolve, backoffDelay));
    }
  }

  throw lastError!;
}

async function fetchUserProfile(username: string, metrics: SyncMetrics, redis: RedisClient, gone: Set<string>): Promise<LeaderboardUser | null> {
  // Check cache first - using separate namespace to avoid conflicts with profile endpoint
  // v2: v1 entries were cached with socialCredit 0 after the API shape change
  const cacheKey = `leaderboard-stats:v2:${username}`;
  const cached = await redis.get(cacheKey);

  if (cached) {
    metrics.cacheHits++;
    return parseStored<LeaderboardUser>(cached);
  }

  // Not in cache, fetch from API
  try {
    const profile = await fetchWithRetry(`https://www.remilia.net/api/profile/~${username}`) as Partial<RemiliaProfile> | null;

    if (!profile?.user) {
      console.warn(`Invalid profile structure for: ${username}`);
      return null;
    }

    metrics.successfulFetches++;

    // Cache ONLY raw stats (no rank fields) - ranks computed fresh every sync
    const userProfile: LeaderboardUser = {
      username: profile.user.username || username,
      displayName: profile.user.displayName || username,
      pfpUrl: normalizePfpUrl(profile.user.pfpUrl),
      beetles: Number(profile.user.beetles) || 0,
      pokes: Number(profile.user.pokes) || 0,
      socialCredit: parseSocialCredit(profile.user.socialCredit),
    };

    // Cache for 5 hours (longer than 4hr sync interval)
    // This ensures next sync uses cache, data refreshes every 2 sync cycles (8hrs)
    await redis.set(cacheKey, JSON.stringify(userProfile), { ex: 18000 });

    return userProfile;
  } catch (error) {
    metrics.failedFetches++;
    if (error instanceof NotFoundError) gone.add(username);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`Failed to fetch profile for ${username}: ${errorMessage}`);
    return null;
  }
}

const FRIENDS_PAGE_SIZE = 50; // API maximum - anything larger silently falls back to 10
// 1s between pages trips the API's rate limit after ~40 pages
const FRIENDS_PAGE_DELAY = 2000;
// Shared by all seed users. The crawl and the profile fetch run in the same
// 13-minute function, and ~9,300 profiles need about 10 of those minutes.
// A full crawl (~285 pages) therefore spans several sync runs.
const CRAWL_BUDGET_MS = 180000;
const MIN_EXPECTED_USERS = 6500;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Returns null when a rate-limit wait would run past the crawl deadline.
async function fetchFriendsPage(seedUser: string, page: number, deadline: number): Promise<Response | null> {
  const maxRetries = 5;
  let retries = 0;

  while (true) {
    const response = await fetch(`https://www.remilia.net/api/profile/friends?username=${seedUser}&page=${page}&limit=${FRIENDS_PAGE_SIZE}`, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'RemiliaStats/2.0',
      },
      signal: AbortSignal.timeout(30000),
    });

    if (response.status !== 429 || retries >= maxRetries) return response;

    retries++;
    const backoff = Math.min(4000 * Math.pow(2, retries), 60000);
    if (Date.now() + backoff > deadline) return null;
    console.log(`  ⏳ Rate limited on page ${page}, waiting ${backoff / 1000}s (retry ${retries}/${maxRetries})`);
    await sleep(backoff);
  }
}

export async function getAllUsers(redis: RedisClient, crawlBudgetMs = CRAWL_BUDGET_MS): Promise<string[]> {
  // Check if we have a cached user list (valid for 24 hours)
  const cachedList = await redis.get('user-list-cache');
  if (cachedList) {
    const usernames = parseStored<string[]>(cachedList);
    console.log(`✅ Using cached user list (${usernames.length} users)`);
    return usernames;
  }

  console.log('🔄 Fetching fresh user list from API...');

  const seedUsers = ['remilia_jackson', 'xultra'];
  // v2: v1 progress was paged at a different page size
  const progressKeyFor = (seedUser: string) => `friends-progress:v2:${seedUser}`;
  const allUsernames = new Set<string>();
  const crawlDeadline = Date.now() + crawlBudgetMs;
  let allComplete = true;

  for (const seedUser of seedUsers) {
    const progressKey = progressKeyFor(seedUser);
    const seedUsernames = new Set<string>();
    let page = 1;
    let completed = false;

    // A crawl spans several sync runs. Progress is saved per seed, and a
    // finished seed stays marked done so the next run goes straight to the
    // unfinished one.
    const saveProgress = () => redis.set(progressKey, JSON.stringify({
      nextPage: page,
      done: completed,
      usernames: Array.from(seedUsernames),
      timestamp: Date.now(),
    }), { ex: 86400 });

    try {
      const savedProgress = await redis.get(progressKey);
      if (savedProgress) {
        const progress = parseStored<{ nextPage?: number; done?: boolean; usernames?: string[] }>(savedProgress);
        page = progress.nextPage || 1;
        completed = progress.done === true;
        (progress.usernames || []).forEach((u: string) => seedUsernames.add(u));
        console.log(`  📍 ${seedUser}: ${completed ? 'already complete' : `resuming from page ${page}`} (${seedUsernames.size} users saved)`);
      }

      while (!completed) {
        if (Date.now() > crawlDeadline) {
          console.log(`  ⏱️ Crawl budget used up, saving ${seedUser} at page ${page}`);
          break;
        }

        const response = await fetchFriendsPage(seedUser, page, crawlDeadline);
        if (!response) {
          console.log(`  ⏱️ Rate limited with no budget left, saving ${seedUser} at page ${page}`);
          break;
        }
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json() as { pagination?: { hasMore?: boolean } };
        const handles = extractFriendHandles(data);

        if (!handles) {
          console.error(`❌ Invalid friends API response for ${seedUser} page ${page}:`, JSON.stringify(data).slice(0, 200));
          break;
        }

        handles.forEach(handle => seedUsernames.add(handle));
        console.log(`  Page ${page}: ${handles.length} friends (${seedUsernames.size} total for ${seedUser})`);

        if (!data.pagination?.hasMore) {
          completed = true;
          break;
        }

        // A full page with no usable handles means the response shape changed.
        // Stop instead of paging forever.
        if (handles.length === 0) {
          console.error(`❌ Page ${page} for ${seedUser} had no handles - stopping crawl`);
          break;
        }

        page++;
        await sleep(FRIENDS_PAGE_DELAY);
      }
    } catch (error) {
      console.error(`Failed to fetch friends for ${seedUser}:`, error);
    }

    try {
      await saveProgress();
    } catch (error) {
      console.error(`Failed to save crawl progress for ${seedUser}:`, error);
    }

    seedUsernames.forEach(username => allUsernames.add(username));
    if (!completed) allComplete = false;
    console.log(`  ${completed ? '✅' : '⏸️'} ${seedUsernames.size} friends for ${seedUser}${completed ? ' (complete)' : ' (partial, will resume)'}`);
  }

  seedUsers.forEach(seedUser => allUsernames.add(seedUser));

  const foundUsernames = Array.from(allUsernames);
  console.log(`✅ Found ${foundUsernames.length} unique users so far`);

  if (allComplete && foundUsernames.length >= MIN_EXPECTED_USERS) {
    // Cache the user list for 24 hours + keep a permanent backup
    await redis.set('user-list-cache', JSON.stringify(foundUsernames), { ex: 86400 });
    await redis.set('user-list-backup', JSON.stringify(foundUsernames));
    for (const seedUser of seedUsers) {
      await redis.del(progressKeyFor(seedUser));
    }
    console.log('💾 Cached user list for 24 hours');
    return foundUsernames;
  }

  // Crawl is unfinished or came up short: use the last known good list,
  // plus anyone new found so far.
  console.warn(`⚠️ Crawl ${allComplete ? 'came up short' : 'not finished yet'} (${foundUsernames.length} users)`);
  const backup = await redis.get('user-list-backup');
  if (backup) {
    const backupList = parseStored<string[]>(backup);
    const merged = Array.from(new Set([...backupList, ...foundUsernames]));
    console.log(`✅ Using backup user list (${backupList.length}) + ${merged.length - backupList.length} new`);
    return merged;
  }
  throw new Error(`Failed to fetch user list: only ${foundUsernames.length} users found (expected ${MIN_EXPECTED_USERS}+) and no backup available`);
}

/**
 * CLEAN APPROACH: Fetch all users, process what we can in time limit, save complete leaderboard
 * No multi-pass, no HTTP chaining, just simple and reliable
 */
export default async function computeBeetlesLeaderboard(): Promise<LeaderboardUser[]> {
  const redis = await getRedisClient();
  const metrics: SyncMetrics = {
    totalUsers: 0,
    successfulFetches: 0,
    failedFetches: 0,
    retryAttempts: 0,
    cacheHits: 0,
    startTime: Date.now(),
  };

  try {
    console.log('🚀 Starting leaderboard sync...');

    // Get all users
    const allUsernames = await getAllUsers(redis);
    metrics.totalUsers = allUsernames.length;

    const totalBatches = Math.ceil(allUsernames.length / USER_BATCH_SIZE);
    const allFetchedUsers: LeaderboardUser[] = [];
    const goneUsers = new Set<string>();

    // Process ALL users in batches - we'll work through as many as we can
    for (let batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
      const startIndex = batchIndex * USER_BATCH_SIZE;
      const batch = allUsernames.slice(startIndex, startIndex + USER_BATCH_SIZE);

      console.log(`🔄 Processing batch ${batchIndex + 1}/${totalBatches} (${batch.length} users)`);

      const validUsers: LeaderboardUser[] = [];

      // Process batch with concurrency control
      for (let i = 0; i < batch.length; i += CONCURRENCY_LIMIT) {
        const chunk = batch.slice(i, i + CONCURRENCY_LIMIT);
        const results = await Promise.allSettled(
          chunk.map(username => fetchUserProfile(username, metrics, redis, goneUsers))
        );

        results.forEach((result, index) => {
          if (result.status === 'fulfilled' && result.value) {
            validUsers.push(result.value);
          } else if (result.status === 'rejected') {
            console.error(`Batch item failed: ${chunk[index]} - ${result.reason}`);
          }
        });
      }

      allFetchedUsers.push(...validUsers);

      const progress = Math.round(((batchIndex + 1) / totalBatches) * 100);
      const elapsedSec = ((Date.now() - metrics.startTime) / 1000).toFixed(1);

      console.log(`✅ Batch ${batchIndex + 1}/${totalBatches}: ${validUsers.length}/${batch.length} ok | ${progress}% | API: ${metrics.successfulFetches} | ${elapsedSec}s elapsed`);

      // Rate limiting between batches
      if (batchIndex < totalBatches - 1) {
        await new Promise(resolve => setTimeout(resolve, RATE_LIMIT_DELAY));
      }

      // Safety timeout check - with Fluid Compute we have 800s (13.3min)
      const elapsedMs = Date.now() - metrics.startTime;
      if (elapsedMs > 780000) { // 13 minutes (leave 20s buffer for saving to Redis)
        console.warn(`⚠️ Approaching timeout at ${(elapsedMs / 1000).toFixed(1)}s - saving ${allFetchedUsers.length} users`);
        break;
      }
    }

    // Validate we got data
    if (allFetchedUsers.length === 0) {
      throw new Error('No valid users retrieved - critical sync failure');
    }

    // CRITICAL: Only save leaderboard if we have nearly all users
    // Partial syncs create incorrect global rankings
    const completionRate = allFetchedUsers.length / metrics.totalUsers;
    if (completionRate < 0.85) { // Need at least 85% of users
      console.warn(`⚠️ Incomplete sync: ${allFetchedUsers.length}/${metrics.totalUsers} users (${(completionRate * 100).toFixed(1)}%)`);
      console.warn(`❌ NOT saving leaderboard - would create incorrect rankings`);
      console.warn(`⚠️ Sync timed out before completing. Will retry on next scheduled run.`);
      throw new Error(`INCOMPLETE_SYNC: Only ${allFetchedUsers.length}/${metrics.totalUsers} users fetched`);
    }

    console.log(`✅ Complete sync: ${allFetchedUsers.length} of ${metrics.totalUsers} users (${(completionRate * 100).toFixed(1)}%)`);
    console.log(`📊 API calls: ${metrics.successfulFetches}, Failed: ${metrics.failedFetches}`);

    // Users whose fetch failed keep their previous entry instead of vanishing
    const previousData = await redis.get('beetles-leaderboard');
    const previousUsers = previousData ? parseStored<LeaderboardUser[]>(previousData) : [];
    const allUsers = carryOverMissing({
      fetched: allFetchedUsers,
      previous: previousUsers,
      wanted: allUsernames,
      gone: goneUsers,
    });
    console.log(`♻️ Carried over ${allUsers.length - allFetchedUsers.length} users from the previous leaderboard, ${goneUsers.size} deleted upstream`);

    // Sort and rank
    const beetlesSorted = [...allUsers].sort((a, b) => b.beetles - a.beetles);
    const pokesSorted = [...allUsers].sort((a, b) => b.pokes - a.pokes);
    const socialCreditSorted = [...allUsers].sort((a, b) => b.socialCredit - a.socialCredit);

    const createRankMap = (sortedUsers: LeaderboardUser[], getScore: (user: LeaderboardUser) => number): Map<string, number> => {
      const rankMap = new Map<string, number>();
      let currentRank = 1;
      let prevScore: number | null = null;

      for (let i = 0; i < sortedUsers.length; i++) {
        const user = sortedUsers[i];
        const score = getScore(user);

        if (prevScore !== null && score !== prevScore) {
          currentRank = i + 1;
        }

        rankMap.set(user.username, currentRank);
        prevScore = score;
      }

      return rankMap;
    };

    const beetlesRankMap = createRankMap(beetlesSorted, u => u.beetles);
    const pokesRankMap = createRankMap(pokesSorted, u => u.pokes);
    const socialCreditRankMap = createRankMap(socialCreditSorted, u => u.socialCredit);

    const sortedUsers = beetlesSorted.map((user) => ({
      ...user,
      rank: beetlesRankMap.get(user.username)!,
      pokesRank: pokesRankMap.get(user.username)!,
      socialCreditRank: socialCreditRankMap.get(user.username)!,
    }));

    // Store in Redis
    const payload = JSON.stringify(sortedUsers);
    console.log(`📦 Storing ${sortedUsers.length} users (${(payload.length / 1024 / 1024).toFixed(2)}MB)`);
    // No TTL - only ever overwritten by a successful sync. Stale data beats no data.
    await redis.set('beetles-leaderboard', payload);

    // Store metadata
    const totalPokes = sortedUsers.reduce((sum, user) => sum + user.pokes, 0);
    const activeUsers = sortedUsers.filter(user => user.beetles > 0).length;
    const totalSocialCredit = sortedUsers.reduce((sum, user) => sum + user.socialCredit, 0);

    const metadata = {
      lastUpdated: new Date().toISOString(),
      totalUsers: sortedUsers.length,
      totalPokes,
      totalSocialCredit,
      activeUsers,
      topBeetles: sortedUsers[0]?.beetles || 0,
      syncMetrics: {
        ...metrics,
        totalDuration: Date.now() - metrics.startTime,
        successRate: (metrics.successfulFetches / metrics.totalUsers) * 100,
      }
    };

    await redis.set('beetles-leaderboard-meta', JSON.stringify(metadata));

    const duration = (Date.now() - metrics.startTime) / 1000;
    const successRate = (metrics.successfulFetches / metrics.totalUsers) * 100;

    console.log(`✅ Sync completed in ${duration.toFixed(1)}s`);
    console.log(`📊 Results: ${sortedUsers.length} users | ${successRate.toFixed(1)}% success rate`);

    return sortedUsers;

  } catch (error) {
    const duration = (Date.now() - metrics.startTime) / 1000;
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`❌ Sync failed after ${duration.toFixed(1)}s:`, errorMessage);
    console.error(`📊 Progress: ${metrics.successfulFetches}/${metrics.totalUsers} users processed`);
    throw error;
  }
}

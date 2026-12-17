import { hashGetAll, hashSet, parseStored, type RedisClient } from './redis';
import { normalizePfpUrl } from './pfp';
import type { RemiliaProfile } from '@/types/remilia';
import { parseSocialCredit } from './socialCredit';
import { pickRarestAchievement } from './achievements';
import { extractFriendHandles } from './friends';
import {
  buildLeaderboard,
  pickStalest,
  seedRecords,
  USER_RECORDS_KEY,
  type UserRecord,
  type UserRecords,
  type UserStatsRecord,
} from './rollingSync';

// How the sync works
//
// Two small scheduled jobs replace one long all-or-nothing job:
//   crawlUserList  - keeps the list of known usernames up to date
//   syncProfiles   - every 30 minutes, refreshes the stalest PROFILE_BATCH_SIZE
//                    users and rebuilds the leaderboard from every stored record
//
// Each user has one record in the `user-records` hash. A failed fetch keeps
// the user's last good stats, so a bad run only delays some users. More users
// means each one is refreshed a little less often, with no hard ceiling.

// 800 every 30 minutes refreshes ~9,300 users about every 6 hours, at a
// request rate Remilia's API tolerates.
const PROFILE_BATCH_SIZE = 800;
const PROFILE_BUDGET_MS = 240000; // the function is allowed 300s
const CHUNK_SIZE = 50; // profiles saved per write
const CHUNK_DELAY_MS = 1500;
const CONCURRENCY_LIMIT = 15;
const MAX_RETRIES = 3;
// When the API refuses a chunk, wait this long before the next one. After
// MAX_RATE_LIMITED_CHUNKS refused in a row, the run stops.
const RATE_LIMIT_PAUSE_MS = 20000;
const MAX_RATE_LIMITED_CHUNKS = 3;
const SEEDED_FLAG_KEY = 'user-records-seeded';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// The user was deleted upstream. Not worth retrying.
class NotFoundError extends Error {}

// Still rate limited after every retry.
class RateLimitError extends Error {}

async function fetchWithRetry(url: string, retries = MAX_RETRIES): Promise<unknown> {
  let lastError: Error = new Error('no attempts made');

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'RemiliaStats/2.0',
        },
        signal: AbortSignal.timeout(20000),
      });

      if (response.status === 404) {
        throw new NotFoundError(`HTTP 404: ${response.statusText}`);
      }
      if (response.status === 429) {
        throw new RateLimitError('HTTP 429');
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      lastError = error as Error;
      if (attempt === retries) break;

      // Covers rate limits (429) as well as transient 403s and timeouts
      await sleep(Math.min(1000 * Math.pow(2, attempt - 1), 8000));
    }
  }

  throw lastError;
}

async function fetchUserStats(username: string): Promise<UserStatsRecord> {
  const profile = await fetchWithRetry(
    `https://www.remilia.net/api/profile/~${encodeURIComponent(username)}`
  ) as Partial<RemiliaProfile> | null;

  if (!profile?.user) throw new Error('profile response has no user');

  return {
    username: profile.user.username || username,
    displayName: profile.user.displayName || username,
    pfpUrl: normalizePfpUrl(profile.user.pfpUrl),
    beetles: Number(profile.user.beetles) || 0,
    pokes: Number(profile.user.pokes) || 0,
    socialCredit: parseSocialCredit(profile.user.socialCredit),
    pageViews: Number(profile.user.pageViews) || 0,
    achievements: Number(profile.user.achievementsCount) || 0,
    rarest: pickRarestAchievement(profile.user.allAchievements),
  };
}

const FRIENDS_PAGE_SIZE = 50; // API maximum - anything larger silently falls back to 10
// 1s between pages trips the API's rate limit after ~40 pages
const FRIENDS_PAGE_DELAY = 2000;
// Shared by all seed users. A full crawl (~285 pages) is rate-limited to
// roughly 70 pages per run, so it spans several runs and resumes each time.
const CRAWL_BUDGET_MS = 180000;
const MIN_EXPECTED_USERS = 6500;

// Returns null when a rate-limit wait would run past the crawl deadline.
async function fetchFriendsPage(seedUser: string, page: number, deadline: number): Promise<Response | null> {
  const maxRetries = 5;
  let retries = 0;
  let retriedForbidden = false;

  while (true) {
    const response = await fetch(`https://www.remilia.net/api/profile/friends?username=${seedUser}&page=${page}&limit=${FRIENDS_PAGE_SIZE}`, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'RemiliaStats/2.0',
      },
      signal: AbortSignal.timeout(30000),
    });

    // From Vercel the first request of a run is often refused with a 403 and
    // the next one goes through, which stopped the first seed on page 1
    // every run. One retry after a short pause covers it.
    if (response.status === 403 && !retriedForbidden) {
      retriedForbidden = true;
      await sleep(2000);
      continue;
    }

    if (response.status !== 429 || retries >= maxRetries) return response;

    retries++;
    const backoff = Math.min(4000 * Math.pow(2, retries), 60000);
    if (Date.now() + backoff > deadline) return null;
    console.log(`  ⏳ Rate limited on page ${page}, waiting ${backoff / 1000}s (retry ${retries}/${maxRetries})`);
    await sleep(backoff);
  }
}

// Finds users by walking the friends lists of two well-connected accounts.
// Always leaves the best known list in `user-list-backup`, which is what the
// profile sync reads.
export async function crawlUserList(redis: RedisClient, crawlBudgetMs = CRAWL_BUDGET_MS): Promise<string[]> {
  // Check if we have a cached user list (valid for 24 hours)
  // Present for 24 hours after a complete crawl: nothing to do until it expires
  const cachedList = await redis.get('user-list-cache');
  if (cachedList) {
    const usernames = parseStored<string[]>(cachedList);
    console.log(`✅ User list is fresh (${usernames.length} users)`);
    return usernames;
  }

  console.log('🔄 Fetching fresh user list from API...');

  const seedUsers = ['remilia_jackson', 'xultra'];
  // v2: v1 progress was paged at a different page size
  const progressKeyFor = (seedUser: string) => `friends-progress:v2:${seedUser}`;
  const allUsernames = new Set<string>();
  const crawlDeadline = Date.now() + crawlBudgetMs;
  let allComplete = true;
  // Why each seed's crawl stopped this run, shown by /api/health
  const seeds: Record<string, { stopped: string; nextPage: number; friends: number }> = {};

  for (const seedUser of seedUsers) {
    const progressKey = progressKeyFor(seedUser);
    const seedUsernames = new Set<string>();
    let page = 1;
    let completed = false;
    let stopped = 'complete';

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
          stopped = 'time budget used up';
          break;
        }

        const response = await fetchFriendsPage(seedUser, page, crawlDeadline);
        if (!response) {
          console.log(`  ⏱️ Rate limited with no budget left, saving ${seedUser} at page ${page}`);
          stopped = 'rate limited';
          break;
        }
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json() as { pagination?: { hasMore?: boolean } };
        const handles = extractFriendHandles(data);

        if (!handles) {
          console.error(`❌ Invalid friends API response for ${seedUser} page ${page}:`, JSON.stringify(data).slice(0, 200));
          stopped = 'unrecognized response shape';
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
          stopped = 'page had no usable handles';
          break;
        }

        page++;
        await sleep(FRIENDS_PAGE_DELAY);
      }
    } catch (error) {
      console.error(`Failed to fetch friends for ${seedUser}:`, error);
      stopped = error instanceof Error ? (error.name === 'TimeoutError' ? 'timeout' : error.message) : 'unknown error';
    }

    try {
      await saveProgress();
    } catch (error) {
      console.error(`Failed to save crawl progress for ${seedUser}:`, error);
    }

    seedUsernames.forEach(username => allUsernames.add(username));
    if (!completed) allComplete = false;
    seeds[seedUser] = { stopped: completed ? 'complete' : stopped, nextPage: page, friends: seedUsernames.size };
    console.log(`  ${completed ? '✅' : '⏸️'} ${seedUsernames.size} friends for ${seedUser}${completed ? ' (complete)' : ' (partial, will resume)'}`);
  }

  seedUsers.forEach(seedUser => allUsernames.add(seedUser));

  const foundUsernames = Array.from(allUsernames);

  try {
    await redis.set('crawl-status', JSON.stringify({ at: new Date().toISOString(), complete: allComplete, seeds }));
  } catch (error) {
    console.error('Failed to record crawl status:', error);
  }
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

  // Crawl is unfinished or came up short: keep the last known good list and
  // add anyone new found so far, so new users do not wait for a full crawl.
  console.warn(`⚠️ Crawl ${allComplete ? 'came up short' : 'not finished yet'} (${foundUsernames.length} users)`);
  const backup = await redis.get('user-list-backup');
  if (backup) {
    const backupList = parseStored<string[]>(backup);
    const merged = Array.from(new Set([...backupList, ...foundUsernames]));
    if (merged.length > backupList.length) {
      await redis.set('user-list-backup', JSON.stringify(merged));
    }
    console.log(`✅ Backup user list (${backupList.length}) + ${merged.length - backupList.length} new`);
    return merged;
  }
  throw new Error(`Failed to fetch user list: only ${foundUsernames.length} users found (expected ${MIN_EXPECTED_USERS}+) and no backup available`);
}

async function loadRecords(redis: RedisClient): Promise<UserRecords> {
  const raw = await hashGetAll(redis, USER_RECORDS_KEY);
  const records: UserRecords = {};
  for (const [key, value] of Object.entries(raw)) {
    records[key] = parseStored<UserRecord>(value);
  }
  return records;
}

async function saveRecords(redis: RedisClient, records: UserRecords): Promise<void> {
  const entries = Object.entries(records);
  for (let i = 0; i < entries.length; i += 500) {
    await hashSet(
      redis,
      USER_RECORDS_KEY,
      Object.fromEntries(entries.slice(i, i + 500).map(([key, record]) => [key, JSON.stringify(record)]))
    );
  }
}

export interface SyncRunSummary {
  attempted: number;
  fetched: number;
  failed: number;
  gone: number;
  rateLimited: number;
  errors: Record<string, number>;
  trackedUsers: number;
  leaderboardUsers: number;
  durationMs: number;
}

export async function syncProfiles(
  redis: RedisClient,
  { batchSize = PROFILE_BATCH_SIZE, budgetMs = PROFILE_BUDGET_MS }: { batchSize?: number; budgetMs?: number } = {}
): Promise<SyncRunSummary> {
  const startTime = Date.now();

  const storedList = await redis.get('user-list-backup');
  const usernames = storedList ? parseStored<string[]>(storedList) : [];

  const records = await loadRecords(redis);

  // One-time move from the old single-list storage. Guarded by a flag, not by
  // "no records yet": profile views start writing records before the first run.
  if (!(await redis.get(SEEDED_FLAG_KEY))) {
    const existing = await redis.get('beetles-leaderboard');
    if (existing) {
      const seeded = seedRecords(parseStored<UserStatsRecord[]>(existing));
      for (const key of Object.keys(seeded)) {
        if (records[key]) delete seeded[key];
      }
      await saveRecords(redis, seeded);
      Object.assign(records, seeded);
      console.log(`🌱 Seeded ${Object.keys(seeded).length} user records from the stored leaderboard`);
    }
    await redis.set(SEEDED_FLAG_KEY, new Date().toISOString());
  }

  const batch = pickStalest(usernames, records, batchSize);
  if (batch.length === 0) {
    throw new Error('No users to sync: the user list and the user records are both empty');
  }

  console.log(`🚀 Refreshing ${batch.length} of ${new Set([...usernames.map(u => u.toLowerCase()), ...Object.keys(records)]).size} users`);

  const summary = { attempted: 0, fetched: 0, failed: 0, gone: 0, rateLimited: 0 };
  // Failure reason -> count, kept in the run summary so /api/health history
  // shows why fetches failed without needing the function logs
  const errors: Record<string, number> = {};
  let rateLimitedChunks = 0;

  for (let i = 0; i < batch.length; i += CHUNK_SIZE) {
    if (Date.now() - startTime > budgetMs) {
      console.warn(`⏱️ Time budget used up after ${summary.attempted} of ${batch.length} users`);
      break;
    }

    const chunk = batch.slice(i, i + CHUNK_SIZE);
    const updates: UserRecords = {};
    let rateLimited = false;

    for (let j = 0; j < chunk.length; j += CONCURRENCY_LIMIT) {
      await Promise.all(chunk.slice(j, j + CONCURRENCY_LIMIT).map(async (key) => {
        const at = Date.now();
        summary.attempted++;
        try {
          updates[key] = { at, stats: await fetchUserStats(key) };
          summary.fetched++;
        } catch (error) {
          if (error instanceof NotFoundError) {
            updates[key] = { at, gone: true };
            summary.gone++;
          } else if (error instanceof RateLimitError) {
            // Record left untouched, so the user is first in line next run
            rateLimited = true;
            summary.rateLimited++;
          } else {
            // Keep the last good stats; the user comes round again next cycle
            updates[key] = { ...records[key], at };
            summary.failed++;
            const reason = error instanceof Error ? (error.name === 'TimeoutError' ? 'timeout' : error.message) : 'unknown';
            errors[reason] = (errors[reason] ?? 0) + 1;
          }
        }
      }));
    }

    // Saved per chunk, so a run that dies midway keeps what it fetched
    await saveRecords(redis, updates);
    Object.assign(records, updates);

    // A refused chunk usually clears after a short wait, and the run has
    // minutes of budget to spare. Several in a row means the API has had
    // enough, and the rest of the batch would only be refused too.
    rateLimitedChunks = rateLimited ? rateLimitedChunks + 1 : 0;
    if (rateLimitedChunks >= MAX_RATE_LIMITED_CHUNKS) {
      console.warn(`⏸️ Rate limited ${rateLimitedChunks} chunks in a row after ${summary.attempted} of ${batch.length} users, stopping this run`);
      break;
    }

    if (i + CHUNK_SIZE < batch.length) await sleep(rateLimited ? RATE_LIMIT_PAUSE_MS : CHUNK_DELAY_MS);
  }

  // Nothing fetched means the API is down or blocking us. Leave the stored
  // leaderboard and its timestamp alone so the health check goes stale.
  if (summary.fetched === 0 && summary.gone === 0) {
    throw new Error(`Sync fetched 0 of ${summary.attempted} profiles: ${JSON.stringify({ rateLimited: summary.rateLimited, errors })}`);
  }

  const leaderboard = buildLeaderboard(records);
  if (leaderboard.length === 0) {
    throw new Error('Sync produced an empty leaderboard');
  }

  const result: SyncRunSummary = {
    ...summary,
    errors,
    trackedUsers: Object.keys(records).length,
    leaderboardUsers: leaderboard.length,
    durationMs: Date.now() - startTime,
  };

  await redis.set('beetles-leaderboard', JSON.stringify(leaderboard));
  await redis.set('beetles-leaderboard-meta', JSON.stringify({
    lastUpdated: new Date().toISOString(),
    totalUsers: leaderboard.length,
    totalPokes: leaderboard.reduce((sum, user) => sum + user.pokes, 0),
    totalSocialCredit: leaderboard.reduce((sum, user) => sum + user.socialCredit, 0),
    activeUsers: leaderboard.filter(user => user.beetles > 0).length,
    topBeetles: leaderboard[0].beetles,
    lastRun: result,
  }));

  console.log(`✅ Sync done in ${(result.durationMs / 1000).toFixed(1)}s:`, JSON.stringify(result));
  return result;
}

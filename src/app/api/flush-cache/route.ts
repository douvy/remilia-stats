import { NextRequest, NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';
import { getRedisClient } from '@/lib/redis';

export const maxDuration = 60;

// Flushing forces the next sync to re-crawl the user list and re-fetch every
// profile. The stored leaderboard and the backup user list are left alone:
// the site keeps serving the last good data until that sync replaces it.
const KEYS_TO_FLUSH = ['user-list-cache'];
const PATTERNS_TO_FLUSH = ['leaderboard-stats:*', 'profile-view:*', 'friends-progress:*'];
const KEYS_TO_REPORT = ['beetles-leaderboard', 'beetles-leaderboard-meta', 'user-list-cache', 'user-list-backup'];
const DELETE_BATCH_SIZE = 500;

function isAuthorized(request: NextRequest): boolean {
  if (process.env.NODE_ENV !== 'production') return true;
  return request.headers.get('authorization') === `Bearer ${process.env.SYNC_SECRET}`;
}

// Upstash refuses KEYS on a large database, so matching keys are paged with
// SCAN. The two client libraries spell its options and result differently.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see lib/redis.ts
async function scanKeys(redis: any, pattern: string): Promise<string[]> {
  const found = new Set<string>(); // SCAN may return a key more than once
  let cursor = '0';
  do {
    let keys: string[];
    if (redis instanceof Redis) {
      [cursor, keys] = await redis.scan(cursor, { match: pattern, count: 1000 });
    } else {
      const result = await redis.scan(Number(cursor), { MATCH: pattern, COUNT: 1000 });
      cursor = String(result.cursor);
      keys = result.keys;
    }
    keys.forEach(key => found.add(key));
  } while (cursor !== '0');
  return Array.from(found);
}

// The two client libraries take multiple keys differently
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see lib/redis.ts
async function deleteKeys(redis: any, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += DELETE_BATCH_SIZE) {
    const batch = keys.slice(i, i + DELETE_BATCH_SIZE);
    if (redis instanceof Redis) await redis.del(...batch);
    else await redis.del(batch);
  }
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const redis = await getRedisClient();
    const deleted: Record<string, number> = {};

    await deleteKeys(redis, KEYS_TO_FLUSH);
    for (const pattern of PATTERNS_TO_FLUSH) {
      const keys = await scanKeys(redis, pattern);
      await deleteKeys(redis, keys);
      deleted[pattern] = keys.length;
    }

    console.log('🧹 Cache flushed:', JSON.stringify(deleted));

    return NextResponse.json({
      success: true,
      deleted,
      timestamp: new Date().toISOString(),
      nextStep: 'Run POST /api/sync-background to rebuild the leaderboard with fresh data',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('❌ Cache flush failed:', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// Reports which keys exist, without deleting anything
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const redis = await getRedisClient();

    const keyStatus: Record<string, boolean> = {};
    for (const key of KEYS_TO_REPORT) {
      keyStatus[key] = (await redis.exists(key)) > 0;
    }

    const patternCounts: Record<string, number> = {};
    for (const pattern of PATTERNS_TO_FLUSH) {
      patternCounts[pattern] = (await scanKeys(redis, pattern)).length;
    }

    return NextResponse.json({ keyStatus, patternCounts });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('❌ Cache status check failed:', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

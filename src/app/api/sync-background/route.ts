import { NextRequest, NextResponse } from 'next/server';
import { syncProfiles } from '@/lib/leaderboard-sync';
import { getRedisClient } from '@/lib/redis';
import { isCronAuthorized } from '@/lib/cronAuth';

// Runs every 30 minutes (vercel.json) and takes about 1-2 minutes
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

async function runSync(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const redis = await getRedisClient();

  try {
    const summary = await syncProfiles(redis);
    return NextResponse.json({ success: true, ...summary, timestamp: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('❌ Sync failed:', message);

    // Recorded so /api/health can say why the leaderboard is stale
    try {
      await redis.set('sync-last-error', JSON.stringify({ message, at: new Date().toISOString() }));
    } catch (recordError) {
      console.error('Failed to record sync error:', recordError);
    }

    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return runSync(request);
}

export async function POST(request: NextRequest) {
  return runSync(request);
}

import { NextRequest, NextResponse } from 'next/server';
import { crawlUserList } from '@/lib/leaderboard-sync';
import { getRedisClient } from '@/lib/redis';
import { isCronAuthorized } from '@/lib/cronAuth';

// Runs twice an hour (vercel.json), offset from the profile sync. Most runs
// return at once: the crawl only does work when the 24-hour user list has
// expired, and then resumes over several runs until it is complete.
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

async function runCrawl(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const redis = await getRedisClient();
    const usernames = await crawlUserList(redis);
    return NextResponse.json({ success: true, users: usernames.length, timestamp: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('❌ User crawl failed:', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return runCrawl(request);
}

export async function POST(request: NextRequest) {
  return runCrawl(request);
}

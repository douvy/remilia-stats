import { NextResponse } from 'next/server';
import { getRedisClient, parseStored } from '@/lib/redis';
import { evaluateHealth, type LeaderboardMeta } from '@/lib/health';

export const dynamic = 'force-dynamic';

// 200 when the leaderboard is fresh and complete, 503 otherwise.
// .github/workflows/health.yml polls this and fails when it is not 200.
export async function GET() {
  try {
    const redis = await getRedisClient();
    const meta = parseStored<LeaderboardMeta | null>(await redis.get('beetles-leaderboard-meta'));
    const report = evaluateHealth(meta, Date.now());

    // Only relevant when it is newer than the last good sync
    const lastError = parseStored<{ message: string; at: string } | null>(await redis.get('sync-last-error'));
    const lastSyncError =
      lastError && (!report.lastUpdated || lastError.at > report.lastUpdated) ? lastError : null;

    // Informational: the last sync run and the last user crawl
    const lastRun = (meta as { lastRun?: unknown } | null)?.lastRun ?? null;
    const crawl = parseStored<unknown>(await redis.get('crawl-status'));

    return NextResponse.json(
      { ...report, lastSyncError, lastRun, crawl },
      { status: report.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Health check error:', error);
    return NextResponse.json(
      { ok: false, problems: ['health check could not read the database'] },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

import type { NextRequest } from 'next/server';

// Only Vercel Cron or the bearer token can start a sync job in production.
// Unauthenticated hits used to start overlapping runs and trip rate limits.
export function isCronAuthorized(request: NextRequest): boolean {
  if (process.env.NODE_ENV !== 'production') return true;

  const isVercelCron = request.headers.get('user-agent')?.includes('vercel-cron/1.0') ?? false;
  const isValidBearer = request.headers.get('authorization') === `Bearer ${process.env.SYNC_SECRET}`;
  return isVercelCron || isValidBearer;
}

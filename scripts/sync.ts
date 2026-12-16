import 'dotenv/config';
import { crawlUserList, syncProfiles } from '../src/lib/leaderboard-sync';
import { getRedisClient, resetRedisClient } from '../src/lib/redis';

// Runs one round of both scheduled jobs by hand. Writes to whichever
// database .env points at.
async function main() {
  try {
    resetRedisClient(); // Force fresh connection
    const redis = await getRedisClient();
    console.log('🔄 Updating the user list...');
    await crawlUserList(redis);
    console.log('🔄 Refreshing the stalest profiles...');
    await syncProfiles(redis);
    console.log('✅ Manual sync complete!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Sync failed:', error);
    process.exit(1);
  }
}

main();

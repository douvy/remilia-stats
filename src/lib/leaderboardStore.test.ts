import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { getStoredLeaderboard, resetLeaderboardCache } from './leaderboardStore';

// Counts reads so the tests can tell a cache hit from a database read
const store = new Map<string, unknown>();
let reads = 0;
const client = {
  get: async (key: string) => { reads++; return store.get(key) ?? null; },
  set: async () => null,
  del: async () => null,
};

beforeEach(() => {
  store.clear();
  reads = 0;
  resetLeaderboardCache();
});

test('reads the database once within the cache window', async () => {
  store.set('beetles-leaderboard', JSON.stringify([{ username: 'a', beetles: 1 }]));
  store.set('beetles-leaderboard-meta', { lastUpdated: 'x' });

  const first = await getStoredLeaderboard(1000, client);
  const second = await getStoredLeaderboard(30000, client);

  assert.equal(first?.users[0].username, 'a');
  assert.equal(first?.meta.lastUpdated, 'x');
  assert.equal(second, first);
  assert.equal(reads, 2); // leaderboard + meta, once
});

test('reads again after the cache window', async () => {
  store.set('beetles-leaderboard', [{ username: 'a' }]);
  await getStoredLeaderboard(1000, client);
  store.set('beetles-leaderboard', [{ username: 'b' }]);

  const later = await getStoredLeaderboard(1000 + 60001, client);
  assert.equal(later?.users[0].username, 'b');
});

test('does not cache a missing leaderboard', async () => {
  assert.equal(await getStoredLeaderboard(1000, client), null);
  store.set('beetles-leaderboard', [{ username: 'a' }]);
  assert.equal((await getStoredLeaderboard(2000, client))?.users.length, 1);
});

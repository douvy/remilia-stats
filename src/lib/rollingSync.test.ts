import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLeaderboard, pickStalest, seedRecords, type UserRecords } from './rollingSync';

const stats = (username: string, beetles: number, pokes = 0, socialCredit = 0) => ({
  username, displayName: username, pfpUrl: '', beetles, pokes, socialCredit,
});

test('picks never-attempted users first, then the oldest attempts', () => {
  const records: UserRecords = {
    old: { at: 100, stats: stats('old', 1) },
    fresh: { at: 900, stats: stats('fresh', 1) },
    older: { at: 50, stats: stats('older', 1) },
  };
  assert.deepEqual(pickStalest(['fresh', 'old', 'New', 'older'], records, 3), ['new', 'older', 'old']);
});

test('among equally stale users, picks the ones with the most beetles first', () => {
  const records: UserRecords = {
    small: { at: 0, stats: stats('small', 5) },
    big: { at: 0, stats: stats('big', 900) },
    mid: { at: 0, stats: stats('mid', 40) },
  };
  assert.deepEqual(pickStalest(['small', 'unseen', 'mid', 'big'], records, 3), ['big', 'mid', 'small']);
});

test('keeps refreshing recorded users that are not in the user list', () => {
  const records: UserRecords = { viewed: { at: 10, stats: stats('viewed', 1) } };
  assert.deepEqual(pickStalest(['a'], records, 5), ['a', 'viewed']);
});

test('failed and deleted users wait their turn instead of hogging every run', () => {
  const records: UserRecords = {
    failed: { at: 500 },
    deleted: { at: 600, gone: true },
    ok: { at: 100, stats: stats('ok', 1) },
  };
  assert.deepEqual(pickStalest(['failed', 'deleted', 'ok'], records, 1), ['ok']);
});

test('builds the leaderboard sorted by beetles with shared ranks', () => {
  const board = buildLeaderboard({
    a: { at: 1, stats: stats('a', 10, 5, 300) },
    b: { at: 1, stats: stats('b', 30, 5, 100) },
    c: { at: 1, stats: stats('c', 10, 9, 200) },
    d: { at: 1, stats: stats('d', 1, 0, 0) },
  });
  assert.deepEqual(board.map(u => [u.username, u.rank]), [['b', 1], ['a', 2], ['c', 2], ['d', 4]]);
  assert.deepEqual(board.map(u => [u.username, u.pokesRank]), [['b', 2], ['a', 2], ['c', 1], ['d', 4]]);
  assert.deepEqual(board.map(u => [u.username, u.socialCreditRank]), [['b', 3], ['a', 1], ['c', 2], ['d', 4]]);
});

test('ranks page views, counting a user with no view count as 0', () => {
  const board = buildLeaderboard({
    a: { at: 1, stats: { ...stats('a', 10), pageViews: 50 } },
    b: { at: 1, stats: { ...stats('b', 30), pageViews: 900 } },
    c: { at: 1, stats: stats('c', 20) },
  });
  assert.deepEqual(board.map(u => [u.username, u.pageViewsRank]), [['b', 1], ['c', 3], ['a', 2]]);
  assert.equal(board[1].pageViews, undefined);
});

test('ranks achievements and passes the rarest one through', () => {
  const board = buildLeaderboard({
    a: { at: 1, stats: { ...stats('a', 10), achievements: 67, rarest: { title: 'Lord Bonkler', share: 0.0012 } } },
    b: { at: 1, stats: { ...stats('b', 30), achievements: 6 } },
    c: { at: 1, stats: stats('c', 20) },
  });
  assert.deepEqual(board.map(u => [u.username, u.achievementsRank]), [['b', 2], ['c', 3], ['a', 1]]);
  assert.deepEqual(board[2].rarest, { title: 'Lord Bonkler', share: 0.0012 });
});

test('leaves out deleted users and users never fetched, keeps users whose last fetch failed', () => {
  const board = buildLeaderboard({
    gone: { at: 5, gone: true, stats: stats('gone', 99) },
    never: { at: 5 },
    kept: { at: 5, stats: stats('kept', 7) },
  });
  assert.deepEqual(board.map(u => u.username), ['kept']);
});

test('seeds records from the stored leaderboard without rank fields', () => {
  const seeded = seedRecords([{ ...stats('Alice', 3, 2, 1), rank: 9 } as ReturnType<typeof stats>]);
  assert.deepEqual(seeded, { alice: { at: 0, stats: stats('Alice', 3, 2, 1) } });
});

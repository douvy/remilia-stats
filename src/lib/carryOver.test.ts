import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carryOverMissing } from './carryOver';

const user = (username: string, beetles: number) => ({ username, beetles });

test('keeps the previous entry for a user whose fetch failed', () => {
  const result = carryOverMissing({
    fetched: [user('a', 10)],
    previous: [user('a', 5), user('xultra', 4862)],
    wanted: ['a', 'xultra'],
    gone: new Set(),
  });
  assert.deepEqual(result, [user('a', 10), user('xultra', 4862)]);
});

test('drops users the API reports as deleted', () => {
  const result = carryOverMissing({
    fetched: [user('a', 10)],
    previous: [user('a', 5), user('deleted', 3)],
    wanted: ['a', 'deleted'],
    gone: new Set(['deleted']),
  });
  assert.deepEqual(result, [user('a', 10)]);
});

test('drops users no longer in the user list', () => {
  const result = carryOverMissing({
    fetched: [user('a', 10)],
    previous: [user('left', 3)],
    wanted: ['a'],
    gone: new Set(),
  });
  assert.deepEqual(result, [user('a', 10)]);
});

test('matches usernames without regard to case', () => {
  const result = carryOverMissing({
    fetched: [user('Alice', 10)],
    previous: [user('alice', 5), user('Bob', 2)],
    wanted: ['ALICE', 'bob'],
    gone: new Set(),
  });
  assert.deepEqual(result, [user('Alice', 10), user('Bob', 2)]);
});

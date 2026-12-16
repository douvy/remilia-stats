import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFriendHandles } from './friends';

test('maps friend ids to handles through global.users', () => {
  const data = {
    friends: [{ userId: 382, mutualCount: 0 }, { userId: 2604, mutualCount: 1 }],
    global: { users: { 382: { handle: 'ftx' }, 2604: { handle: 'polygontoaster' } } },
  };
  assert.deepEqual(extractFriendHandles(data), ['ftx', 'polygontoaster']);
});

test('skips friends with no user record or a blank handle', () => {
  const data = {
    friends: [{ userId: 1 }, { userId: 2 }, { userId: 3 }],
    global: { users: { 1: { handle: 'a' }, 3: { handle: '  ' } } },
  };
  assert.deepEqual(extractFriendHandles(data), ['a']);
});

test('returns null when the response has no friends array', () => {
  assert.equal(extractFriendHandles({ error: 'nope' }), null);
  assert.equal(extractFriendHandles(null), null);
});

test('returns an empty list for an empty page', () => {
  assert.deepEqual(extractFriendHandles({ friends: [], global: { users: {} } }), []);
});

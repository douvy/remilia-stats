import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findExactUser, isValidUsername, normalizeFriend, normalizeFriends } from './profileShape';

test('normalizes the current friend shape', () => {
  const friend = normalizeFriend({
    id: 5114,
    handle: 'washi',
    display_name: 'washi',
    profile_pic_url: '/img/pfp/abc/shishi/199/300.webp',
    cover: 'Britney',
    pfpUrl: '',
  });
  assert.deepEqual(friend, {
    displayUsername: 'washi',
    displayName: 'washi',
    pfpUrl: 'https://www.remilia.net/img/pfp/abc/shishi/199/300.webp',
    cover: 'Britney',
  });
});

test('still reads the old friend shape', () => {
  const friend = normalizeFriend({ displayUsername: 'a', displayName: 'A', pfpUrl: 'https://pfp.remilia.net/x' });
  assert.deepEqual(friend, { displayUsername: 'a', displayName: 'A', pfpUrl: 'https://pfp.remilia.net/x', cover: null });
});

test('falls back to the handle when the display name is blank', () => {
  assert.equal(normalizeFriend({ handle: 'four', display_name: ' ' })?.displayName, 'four');
});

test('drops friends with no handle', () => {
  assert.equal(normalizeFriend({ display_name: 'x' }), null);
  assert.deepEqual(normalizeFriends([{ handle: 'a' }, null, {}]).map(f => f.displayUsername), ['a']);
  assert.deepEqual(normalizeFriends(undefined), []);
});

test('accepts real handles and rejects path characters', () => {
  assert.equal(isValidUsername('remilia_jackson'), true);
  assert.equal(isValidUsername('___'), true);
  assert.equal(isValidUsername('a/b'), false);
  assert.equal(isValidUsername('a?x=1'), false);
  assert.equal(isValidUsername(''), false);
  assert.equal(isValidUsername('a'.repeat(41)), false);
});

test('finds only the exact user in search results', () => {
  const users = [{ username: 'notafantasia', rank: 398 }];
  assert.equal(findExactUser(users, 'asia'), null);
  assert.equal(findExactUser(users, 'NotAFantasia')?.rank, 398);
  assert.equal(findExactUser(undefined, 'asia'), null);
});

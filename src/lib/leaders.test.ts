import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLeaders } from './leaders';

const user = (username: string, beetles: number, pokes: number, socialCredit: number) => ({
  username, displayName: username.toUpperCase(), pfpUrl: `${username}.png`, beetles, pokes, socialCredit,
});

test('picks the top user for each stat with the lead over second place', () => {
  const leaders = pickLeaders([
    user('a', 100, 5, 300),
    user('b', 70, 90, 310),
    user('c', 40, 60, 700),
  ]);
  assert.deepEqual(leaders.map(l => [l.stat, l.username, l.value, l.lead]), [
    ['beetles', 'a', 100, 30],
    ['pokes', 'b', 90, 30],
    ['socialCredit', 'c', 700, 390],
  ]);
  assert.equal(leaders[0].displayName, 'A');
  assert.equal(leaders[0].pfpUrl, 'a.png');
});

test('a tie for first has a lead of 0 and goes to the earlier user', () => {
  const [beetles] = pickLeaders([user('a', 50, 0, 0), user('b', 50, 0, 0), user('c', 10, 0, 0)]);
  assert.equal(beetles.username, 'a');
  assert.equal(beetles.lead, 0);
});

test('finds second place wherever it sits in the list', () => {
  const [beetles] = pickLeaders([user('a', 10, 0, 0), user('b', 80, 0, 0), user('c', 100, 0, 0), user('d', 95, 0, 0)]);
  assert.deepEqual([beetles.username, beetles.lead], ['c', 5]);
});

test('a single user leads with no gap, and an empty board has no leaders', () => {
  assert.deepEqual(pickLeaders([user('a', 3, 2, 1)]).map(l => l.lead), [0, 0, 0]);
  assert.deepEqual(pickLeaders([]), []);
});

test('adds a page views leader once nearly every user has a view count', () => {
  const viewed = (username: string, pageViews?: number) => ({ ...user(username, 1, 1, 1), pageViews });
  const full = Array.from({ length: 20 }, (_, i) => viewed(`u${i}`, i * 10));

  const views = pickLeaders(full).find(l => l.stat === 'pageViews');
  assert.deepEqual([views?.username, views?.value, views?.lead], ['u19', 190, 10]);

  // One user in twenty without a count (a profile that keeps failing) is fine
  const oneMissing = [...full.slice(0, 19), viewed('late')];
  assert.equal(pickLeaders(oneMissing).some(l => l.stat === 'pageViews'), true);

  // Mid-rollout, when most users have not been refetched yet, there is no card
  const mostMissing = [...full.slice(0, 5), ...Array.from({ length: 15 }, (_, i) => viewed(`m${i}`))];
  assert.equal(pickLeaders(mostMissing).some(l => l.stat === 'pageViews'), false);
});

test('adds an achievements leader under the same coverage rule', () => {
  const counted = (username: string, achievements?: number) => ({ ...user(username, 1, 1, 1), achievements });
  const full = Array.from({ length: 20 }, (_, i) => counted(`u${i}`, i));

  const top = pickLeaders(full).find(l => l.stat === 'achievements');
  assert.deepEqual([top?.username, top?.value, top?.lead], ['u19', 19, 1]);

  const mostMissing = [...full.slice(0, 5), ...Array.from({ length: 15 }, (_, i) => counted(`m${i}`))];
  assert.equal(pickLeaders(mostMissing).some(l => l.stat === 'achievements'), false);
});

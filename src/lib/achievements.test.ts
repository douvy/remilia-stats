import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatShare, pickRarestAchievement } from './achievements';

test('picks the achievement the fewest users own', () => {
  assert.deepEqual(pickRarestAchievement([
    { title: 'HELLO WORLD', ownershipPercentage: 0.7699 },
    { title: 'Lord Bonkler', ownershipPercentage: 0.0012 },
    { title: 'THE BEST POST', ownershipPercentage: 0.1811 },
  ]), { title: 'Lord Bonkler', share: 0.0012 });
});

test('skips entries without a title or a usable share, and keeps the earlier one on a tie', () => {
  assert.deepEqual(pickRarestAchievement([
    null,
    { title: 'no share' },
    { title: '', ownershipPercentage: 0.0001 },
    { title: 'out of range', ownershipPercentage: 18 },
    { title: 'first', ownershipPercentage: 0.02 },
    { title: 'second', ownershipPercentage: 0.02 },
  ]), { title: 'first', share: 0.02 });
});

test('has no rarest achievement for an empty or missing list', () => {
  assert.equal(pickRarestAchievement([]), undefined);
  assert.equal(pickRarestAchievement(undefined), undefined);
  assert.equal(pickRarestAchievement({}), undefined);
});

test('formats the share with two decimals only under 1%', () => {
  assert.equal(formatShare(0.0007), '0.07%');
  assert.equal(formatShare(0.0099), '0.99%');
  assert.equal(formatShare(0.1811), '18%');
  assert.equal(formatShare(0.7699), '77%');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSocialCredit } from './socialCredit';

test('reads the current plain-number shape', () => {
  assert.equal(parseSocialCredit(675), 675);
});

test('reads the old { score } object shape', () => {
  assert.equal(parseSocialCredit({ score: 580, components: {} }), 580);
});

test('returns 0 for missing or invalid values', () => {
  assert.equal(parseSocialCredit(undefined), 0);
  assert.equal(parseSocialCredit(null), 0);
  assert.equal(parseSocialCredit('abc'), 0);
  assert.equal(parseSocialCredit({}), 0);
});

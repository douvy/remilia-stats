import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateHealth } from './health';

const now = Date.parse('2026-12-16T20:00:00Z');
const hoursAgo = (h: number) => new Date(now - h * 3600000).toISOString();
const good = { totalUsers: 7000, totalPokes: 8000000, totalSocialCredit: 3000000, topBeetles: 13000 };

test('healthy when recent and every stat has data', () => {
  const report = evaluateHealth({ ...good, lastUpdated: hoursAgo(4.2) }, now);
  assert.equal(report.ok, true);
  assert.deepEqual(report.problems, []);
  assert.equal(report.ageHours, 4.2);
});

test('unhealthy when the last sync is older than the limit', () => {
  const report = evaluateHealth({ ...good, lastUpdated: hoursAgo(12) }, now);
  assert.equal(report.ok, false);
  assert.deepEqual(report.problems, ['last successful sync was 12h ago (limit 9h)']);
});

test('unhealthy when a stat is 0 for every user', () => {
  const report = evaluateHealth({ ...good, totalSocialCredit: 0, lastUpdated: hoursAgo(1) }, now);
  assert.equal(report.ok, false);
  assert.deepEqual(report.problems, ['social credit is 0 for every user']);
});

test('unhealthy when there is no data or no timestamp', () => {
  assert.deepEqual(evaluateHealth(null, now).problems, ['no leaderboard data']);
  assert.deepEqual(evaluateHealth({ ...good }, now).problems, ['no leaderboard data']);
});

test('unhealthy when the timestamp is unreadable', () => {
  assert.equal(evaluateHealth({ ...good, lastUpdated: 'garbage' }, now).ok, false);
});

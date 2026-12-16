import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchUpstream } from './upstream';

// Answers with each status in turn; 0 means a network error
function fakeFetch(statuses: number[]) {
  let calls = 0;
  const fetchImpl = (async () => {
    const status = statuses[calls++];
    if (status === 0) throw new Error('network down');
    return new Response(null, { status });
  }) as typeof fetch;
  return { fetchImpl, calls: () => calls };
}
const fast = { retryDelayMs: 0 };

test('retries once after a 403 and returns the second response', async () => {
  const fake = fakeFetch([403, 200]);
  const response = await fetchUpstream('https://x.test', { ...fast, fetchImpl: fake.fetchImpl });
  assert.equal(response.status, 200);
  assert.equal(fake.calls(), 2);
});

test('retries after a network error', async () => {
  const fake = fakeFetch([0, 200]);
  assert.equal((await fetchUpstream('https://x.test', { ...fast, fetchImpl: fake.fetchImpl })).status, 200);
});

test('does not retry a 404', async () => {
  const fake = fakeFetch([404, 200]);
  assert.equal((await fetchUpstream('https://x.test', { ...fast, fetchImpl: fake.fetchImpl })).status, 404);
  assert.equal(fake.calls(), 1);
});

test('gives up after the retry and returns the last response', async () => {
  const fake = fakeFetch([403, 403, 200]);
  assert.equal((await fetchUpstream('https://x.test', { ...fast, fetchImpl: fake.fetchImpl })).status, 403);
  assert.equal(fake.calls(), 2);
});

test('throws when every attempt is a network error', async () => {
  const fake = fakeFetch([0, 0]);
  await assert.rejects(fetchUpstream('https://x.test', { ...fast, fetchImpl: fake.fetchImpl }), /network down/);
});

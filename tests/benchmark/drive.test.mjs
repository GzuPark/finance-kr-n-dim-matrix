import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserFor, urlFor } from '../../tools/benchmark/drive.mjs';

const NO_THROTTLING = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };

test('a condition that names nothing gets the browser as it comes: cache on, network and CPU at full speed', () => {
  assert.deepEqual(browserFor({}), [
    ['Network.setCacheDisabled', { cacheDisabled: false }],
    ['Network.emulateNetworkConditions', NO_THROTTLING],
    ['Emulation.setCPUThrottlingRate', { rate: 1 }],
  ]);
});

test('a condition sets the cache, the network, and the CPU it names, the network in bits per second turned to bytes', () => {
  const condition = { cache: false, network: { latencyMs: 150, downloadBitsPerSecond: 1_638_400, uploadBitsPerSecond: 768_000 }, cpu: 4 };

  assert.deepEqual(browserFor(condition), [
    ['Network.setCacheDisabled', { cacheDisabled: true }],
    ['Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 204_800, uploadThroughput: 96_000 }],
    ['Emulation.setCPUThrottlingRate', { rate: 4 }],
  ]);
});

test('a page opens with the shared query and the parameters its condition adds', () => {
  assert.equal(urlFor('http://127.0.0.1:1/', '?date=2026-01-01', {}), 'http://127.0.0.1:1/?date=2026-01-01');
  assert.equal(
    urlFor('http://127.0.0.1:1/', '?date=2026-01-01', { params: { view: 'slice', axis: 'account', id: 'general' } }),
    'http://127.0.0.1:1/?date=2026-01-01&view=slice&axis=account&id=general',
  );
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadingValues } from '../../tools/benchmark/items/loading.mjs';

const resource = (name, startTime, responseEnd, transferSize = 100) => ({ name, startTime, responseEnd, transferSize });
const draw = (at, method, target = 'canvas') => ({ at, method, target, frame: null });
const marks = {
  contexts: [60],
  wasm: [],
  draws: [draw(70, 'drawArrays', 'framebuffer'), draw(75, 'drawElementsInstanced', 'framebuffer'), draw(80, 'drawArrays'), draw(120, 'drawElementsInstanced')],
};
const resources = [resource('http://127.0.0.1:1/assets/index-a.js', 30, 40)];

test('the load ends at the first instanced draw on the canvas, and the first draw of any kind is kept apart', () => {
  const values = loadingValues(marks, resources);

  assert.equal(values.blocks, 120);
  assert.equal(values.firstDraw, 70);
  assert.equal(values.context, 60);
});

test('the download ends when the last script or wasm before the blocks has arrived, not a file fetched after them', () => {
  const fetched = [
    resource('http://127.0.0.1:1/assets/index-a.js', 30, 40),
    resource('http://127.0.0.1:1/assets/matrix_wasm_bg-b.wasm', 42, 48),
    resource('http://127.0.0.1:1/assets/late-c.js', 200, 300),
    resource('http://127.0.0.1:1/favicon.ico', 100, 101),
  ];

  assert.equal(loadingValues(marks, fetched).downloaded, 48);
});

test('a load with no script or wasm in its resource timing is refused rather than given no download time', () => {
  assert.throws(() => loadingValues(marks, [resource('http://127.0.0.1:1/favicon.ico', 100, 101)]), /no script or wasm/);
});

test('the wasm is ready when its first instantiation resolves, and a page without wasm has none', () => {
  const withWasm = { ...marks, wasm: [{ method: 'instantiateStreaming', start: 41, end: 55 }] };

  assert.equal(loadingValues(withWasm, resources).wasm, 55);
  assert.equal(loadingValues(marks, resources).wasm, null);
});

test('the wasm is ready when the first instantiation that resolved did, after one that failed', () => {
  const fellBack = { ...marks, wasm: [{ method: 'instantiateStreaming', start: 41 }, { method: 'instantiate', start: 50, end: 60 }] };

  assert.equal(loadingValues(fellBack, resources).wasm, 60);
});

test('every fetched file is kept by its path with when it started and arrived and what crossed the network', () => {
  assert.deepEqual(loadingValues(marks, [resource('http://127.0.0.1:1/assets/index-a.js', 30, 40, 0)]).resources, [
    { path: '/assets/index-a.js', start: 30, end: 40, transferSize: 0 },
  ]);
});

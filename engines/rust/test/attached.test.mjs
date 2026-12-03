import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as later } from 'node:timers/promises';
import v8 from 'node:v8';
import vm from 'node:vm';

// What attaching needs from a browser, for Node: a WebGL2 context whose calls do nothing, and a `ResizeObserver` whose
// callback the test calls as the browser would when the canvas's size changes.
const gl = new Proxy(
  {},
  {
    get: (_, key) => {
      if (typeof key !== 'string') return undefined;
      if (/^[A-Z0-9_]+$/.test(key)) return 1;
      if (key === 'getShaderParameter' || key === 'getProgramParameter') return () => true;
      if (key === 'isContextLost') return () => false;
      if (key === 'getError') return () => 0;
      if (key === 'getExtension') return () => null;
      if (key === 'getParameter') return () => 16;
      if (key === 'drawingBufferWidth' || key === 'drawingBufferHeight') return 300;
      return () => ({});
    },
  },
);
const context2d = { measureText: () => ({ width: 10 }), fillText() {}, strokeText() {} };
const style = { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' };
const document = { createElement: () => ({ style, getContext: () => context2d }) };
const observed = new Map();

globalThis.ResizeObserver = class {
  constructor(callback) {
    this.callback = callback;
  }
  observe(canvas) {
    observed.set(canvas, this.callback);
  }
  disconnect() {}
};
globalThis.Window = { [Symbol.hasInstance]: (value) => value === globalThis };
globalThis.devicePixelRatio = 1;
globalThis.document = document;
globalThis.getComputedStyle = () => style;
globalThis.matchMedia = () => ({ matches: false });
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.fetch = async (url) =>
  new Response(await readFile(new URL(url)), { headers: { 'content-type': 'application/wasm' } });

v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

const { default: init, createEngine, createMatrix } = await import('@gzupark/matrix-engine-rust');
const { default: data } = await import('@gzupark/matrix-engine-rust/data');
await init();
const matrix = createMatrix(data);

const canvas = (webgl2 = true) => ({
  width: 300,
  height: 150,
  clientWidth: 800,
  clientHeight: 400,
  clientLeft: 0,
  clientTop: 0,
  style,
  ownerDocument: document,
  getContext: (kind) => (kind !== 'webgl2' ? context2d : webgl2 ? gl : null),
  addEventListener() {},
  removeEventListener() {},
  setPointerCapture() {},
});

/** Tells `on` the browser's resize of it to `width` by `height` CSS pixels. */
const resize = (on, width, height) =>
  observed.get(on)([{ contentRect: { width, height }, devicePixelContentBoxSize: [{ inlineSize: width, blockSize: height }] }]);

/**
 * Collects garbage a few times, waiting between, so the finalizers of what was collected have run. A `WeakRef` empties
 * at collection; the finalizer that frees the wasm side runs in a later task. `deref()` is not called here: it keeps
 * its target alive until the current job ends.
 */
const collect = async () => {
  for (let round = 0; round < 3; round += 1) {
    gc();
    await later(20);
  }
};

/** An engine made here and attached to `on`, which nothing outside references. */
const attachedTo = (on) => {
  const engine = createEngine(matrix, { date: '2026-01-01' });
  assert.equal(engine.attach(on).ok, true);
  return new WeakRef(engine);
};

test('an attached engine nothing references keeps sizing its canvas after garbage collection', async () => {
  const drawn = canvas();
  const weak = attachedTo(drawn);
  await collect();

  assert.notEqual(weak.deref(), undefined, 'the attached engine is still reachable after collection');
  resize(drawn, 640, 320);

  assert.deepEqual([drawn.width, drawn.height], [640, 320]);
});

test('a disposed engine nothing references is garbage-collected', async () => {
  const start = () => {
    const engine = createEngine(matrix, { date: '2026-01-01' });
    engine.attach(canvas());
    engine.dispose();
    return new WeakRef(engine);
  };
  const weak = start();

  await collect();

  assert.equal(weak.deref(), undefined);
});

test('a freed engine that was attached is garbage-collected once nothing references it', async () => {
  const start = () => {
    const engine = createEngine(matrix, { date: '2026-01-01' });
    engine.attach(canvas());
    engine.free();
    return new WeakRef(engine);
  };
  const weak = start();

  await collect();

  assert.equal(weak.deref(), undefined);
});

test('an engine attached again to a canvas without WebGL2 is garbage-collected once nothing references it', async () => {
  const start = () => {
    const engine = createEngine(matrix, { date: '2026-01-01' });
    engine.attach(canvas());
    assert.equal(engine.attach(canvas(false)).ok, false);
    return new WeakRef(engine);
  };
  const weak = start();

  await collect();

  assert.equal(weak.deref(), undefined);
});

test('an engine is made and attached where the browser has no WeakRef', (t) => {
  const { WeakRef: kept } = globalThis;
  delete globalThis.WeakRef;
  t.after(() => {
    globalThis.WeakRef = kept;
  });

  const engine = createEngine(matrix, { date: '2026-01-01' });

  assert.equal(engine.attach(canvas()).ok, true);
  engine.free();
});

test('an attached engine whose canvas left the page is garbage-collected once nothing references it', async () => {
  const drawn = canvas();
  const weak = attachedTo(drawn);
  drawn.isConnected = false;
  resize(drawn, 0, 0);

  await collect();

  assert.equal(weak.deref(), undefined);
});

test('an attached engine whose canvas came back to the page keeps sizing it after garbage collection', async () => {
  const drawn = canvas();
  const weak = attachedTo(drawn);
  drawn.isConnected = false;
  resize(drawn, 0, 0);
  drawn.isConnected = true;
  resize(drawn, 800, 400);

  await collect();

  assert.notEqual(weak.deref(), undefined, 'the attached engine is still reachable after collection');
  resize(drawn, 640, 320);
  assert.deepEqual([drawn.width, drawn.height], [640, 320]);
});

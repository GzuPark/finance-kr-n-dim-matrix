import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';

const source = await readFile(new URL('../../tools/benchmark/probe.js', import.meta.url), 'utf8');
const FRAMEBUFFER = 0x8d40;
const DRAW_FRAMEBUFFER = 0x8ca9;
const READ_FRAMEBUFFER = 0x8ca8;
/** `value` as plain data of this realm. The probe runs in its own, whose arrays strict equality tells apart. */
const plain = (value) => JSON.parse(JSON.stringify(value));

/** A page with just what the probe wraps, a clock to set, and the probe run in it before anything else. */
function page() {
  const clock = { now: 0 };
  const frames = [];
  const listeners = [];
  const observers = [];
  class WebGL2RenderingContext {
    bindFramebuffer() {}
    drawArrays() {
      return 'drawn';
    }
    drawElements() {}
    drawArraysInstanced() {}
    drawElementsInstanced() {}
  }
  Object.assign(WebGL2RenderingContext.prototype, { FRAMEBUFFER, DRAW_FRAMEBUFFER, READ_FRAMEBUFFER });
  class HTMLCanvasElement {
    getContext(kind) {
      return kind === 'webgl2' ? new WebGL2RenderingContext() : { kind };
    }
  }
  class MutationObserver {
    constructor(callback) {
      this.callback = callback;
      observers.push(this);
    }
    observe(target, options) {
      this.target = target;
      this.options = options;
    }
  }
  /** Each instantiation waits until the test resolves it. */
  const instantiations = [];
  const instantiate = (method) => (source) =>
    new Promise((resolve) => instantiations.push({ method, source, resolve }));
  const sandbox = {
    WebAssembly: { instantiateStreaming: instantiate('instantiateStreaming'), instantiate: instantiate('instantiate') },
    HTMLCanvasElement,
    WebGL2RenderingContext,
    MutationObserver,
    performance: { now: () => clock.now },
    requestAnimationFrame: (callback) => frames.push(callback),
    document: { addEventListener: (type, listener, options) => listeners.push({ type, listener, options }) },
  };
  sandbox.window = sandbox;
  createContext(sandbox);
  runInContext(source, sandbox);
  const canvas = new HTMLCanvasElement();
  return {
    clock,
    marks: sandbox.__benchmark,
    gl: () => canvas.getContext('webgl2'),
    canvas,
    window: sandbox,
    /** Lets the browser run the next animation frame at `time`. */
    runFrame(time) {
      clock.now = time;
      frames.shift()(time);
    },
    listeners,
    observers,
    instantiations,
  };
}

test('a webgl2 context taken from a canvas is marked with its time', () => {
  const { clock, marks, canvas } = page();

  clock.now = 12.5;
  canvas.getContext('webgl2');
  canvas.getContext('2d');

  assert.deepEqual(plain(marks.contexts), [12.5]);
});

test('a wrapped call still does what it did and gives back what it gave', () => {
  const { gl, canvas } = page();

  assert.equal(gl().drawArrays(), 'drawn');
  assert.deepEqual(canvas.getContext('2d'), { kind: '2d' });
});

test('a draw call is marked with its time, its method, and the canvas as where it draws', () => {
  const { clock, marks, gl } = page();
  const context = gl();

  clock.now = 3;
  context.drawArrays();
  clock.now = 4;
  context.drawElementsInstanced();

  assert.deepEqual(
    plain(marks.draws),
    [
      { at: 3, method: 'drawArrays', target: 'canvas', frame: null },
      { at: 4, method: 'drawElementsInstanced', target: 'canvas', frame: null },
    ],
  );
});

test('a draw while a framebuffer is bound goes to that framebuffer, and one after unbinding goes to the canvas', () => {
  const { marks, gl } = page();
  const context = gl();

  context.bindFramebuffer(FRAMEBUFFER, {});
  context.drawArrays();
  context.bindFramebuffer(READ_FRAMEBUFFER, null);
  context.drawArrays();
  context.bindFramebuffer(DRAW_FRAMEBUFFER, null);
  context.drawArrays();

  assert.deepEqual(
    plain(marks.draws.map((draw) => draw.target)),
    ['framebuffer', 'framebuffer', 'canvas'],
  );
});

test('each context keeps its own framebuffer', () => {
  const { marks, gl } = page();
  const [first, second] = [gl(), gl()];

  first.bindFramebuffer(FRAMEBUFFER, {});
  second.drawArrays();

  assert.deepEqual(
    plain(marks.draws.map((draw) => draw.target)),
    ['canvas'],
  );
});

test('an animation frame is marked from the start to the end of its callback, with its time and its draws', () => {
  const { clock, marks, gl, window, runFrame } = page();
  const context = gl();

  window.requestAnimationFrame(() => {
    clock.now = 102;
    context.drawArrays();
    clock.now = 105;
  });
  runFrame(100);
  context.drawArrays();

  assert.deepEqual(
    plain(marks.frames),
    [{ time: 100, start: 100, end: 105 }],
  );
  assert.deepEqual(
    plain(marks.draws.map((draw) => draw.frame)),
    [0, null],
  );
});

test('a callback that throws still ends its frame', () => {
  const { clock, marks, window, runFrame } = page();

  window.requestAnimationFrame(() => {
    clock.now = 7;
    throw new Error('engine failed');
  });

  assert.throws(() => runFrame(5), /engine failed/);
  assert.deepEqual(plain(marks.frames), [{ time: 5, start: 5, end: 7 }]);
});

test('the input events a measurement starts from are marked with their type and timeStamp, in the capture phase', () => {
  const { marks, listeners } = page();

  assert.deepEqual(listeners.map(({ type }) => type).sort(), ['change', 'click', 'input', 'pointerdown', 'pointermove', 'pointerup']);
  assert.ok(listeners.every(({ options }) => options.capture && options.passive));
  listeners.find(({ type }) => type === 'change').listener({ type: 'change', timeStamp: 42.5 });

  assert.deepEqual(
    plain(marks.inputs),
    [{ type: 'change', at: 42.5 }],
  );
});

test('the tooltip is marked when it gets shown, not while it stays shown or when it hides', () => {
  const { clock, marks, observers } = page();
  const [observer] = observers;
  const tip = { id: 'tip', classList: { contains: (name) => tip.classes.includes(name) }, classes: [] };
  const change = (classes, oldValue) => {
    tip.classes = classes;
    observer.callback([{ target: tip, attributeName: 'class', oldValue }]);
  };

  assert.equal(observer.options.attributeOldValue, true);
  clock.now = 9;
  change(['shown'], '');
  clock.now = 10;
  change(['shown', 'wide'], 'shown');
  change([], 'shown wide');
  change(['shown'], 'other');

  assert.deepEqual(plain(marks.tips), [9, 10]);
});

test('a class change on another element is not the tooltip', () => {
  const { marks, observers } = page();
  const other = { id: 'legend', classList: { contains: () => true } };

  observers[0].callback([{ target: other, attributeName: 'class', oldValue: '' }]);

  assert.deepEqual(plain(marks.tips), []);
});

test('the functions as they were before wrapping stay reachable and mark nothing', () => {
  const { marks, gl } = page();

  marks.bare.drawArrays.call(gl());

  assert.deepEqual(plain(marks.draws), []);
  assert.equal(typeof marks.bare.getContext, 'function');
});

for (const method of ['instantiateStreaming', 'instantiate']) {
  test(`WebAssembly.${method} is marked from its call until it resolves, and gives back what it resolved to`, async () => {
    const { clock, marks, window, instantiations } = page();

    clock.now = 40;
    const made = window.WebAssembly[method]('module');
    clock.now = 52.5;
    instantiations[0].resolve('instance');

    assert.equal(await made, 'instance');
    assert.equal(instantiations[0].source, 'module');
    assert.deepEqual(plain(marks.wasm), [{ method, start: 40, end: 52.5 }]);
  });
}

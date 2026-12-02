import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initSync, createEngine, createMatrix, createView } from '@gzupark/matrix-engine-rust';
import { dataset } from './support.mjs';

initSync({ module: await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust/matrix_wasm_bg.wasm'))) });

const data = await dataset('tests/contract/data');
const date = '2026-01-01';

/** A canvas whose browser has no WebGL2: `getContext` answers `null`. */
const withoutWebGl2 = () => ({ getContext: () => null });

/**
 * A canvas from another realm, such as an iframe: its WebGL2 context is not an `instanceof` this realm's
 * `WebGL2RenderingContext`, but has its methods. Every method the fake does not name makes an object.
 */
const fromAnotherRealm = (matrices = [], clears = [], arrays = [], methods = {}) => {
  const named = {
    drawArrays: (mode, first, count) => arrays.push([mode, count]),
    uniformMatrix4fv: (location, transpose, matrix) => matrices.push([...matrix]),
    clearColor: (...color) => clears.push(color),
    isContextLost: () => false,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    drawingBufferWidth: 300,
    drawingBufferHeight: 150,
    ...methods,
  };
  const context = new Proxy(named, { get: (target, name) => (name in target ? target[name] : () => ({})) });
  return { getContext: (kind) => (kind === 'webgl2' ? context : null) };
};

test('a canvas of another realm attaches', () => {
  const engine = createEngine(createMatrix(data), { date });

  assert.deepEqual(engine.attach(fromAnotherRealm()), { ok: true });
});

/**
 * A canvas whose WebGL2 context fails at one step, and what the context made that is not yet freed. `fail` names the
 * step: a `create` method that answers `null`, `shader` for the second shader not compiling, or `link`. With `nth`,
 * only the `nth` call of the `create` method fails.
 */
const failingAt = (fail, nth) => {
  const made = [];
  const freed = new Set();
  const named = {
    isContextLost: () => false,
    getShaderParameter: (shader) => !(fail === 'shader' && shader === made.filter((o) => o.kind === 'createShader')[1]),
    getProgramParameter: () => fail !== 'link',
    drawingBufferWidth: 300,
    drawingBufferHeight: 150,
  };
  const calls = {};
  const make = (kind) => () => {
    calls[kind] = (calls[kind] ?? 0) + 1;
    if (kind === fail && (nth === undefined || calls[kind] === nth)) return null;
    const object = { kind };
    made.push(object);
    return object;
  };
  const free = (object) => object && freed.add(object);
  const get = (target, name) =>
    name in target ? target[name] : name.startsWith('create') ? make(name) : name.startsWith('delete') ? free : () => ({});
  const context = new Proxy(named, { get });
  return {
    canvas: { getContext: (kind) => (kind === 'webgl2' ? context : null) },
    unfreed: () => made.filter((object) => !freed.has(object)).map((object) => object.kind),
  };
};

for (const fail of ['createProgram', 'createVertexArray', 'createBuffer', 'shader', 'link']) {
  test(`a context that fails at ${fail} is unavailable and keeps nothing the engine made`, () => {
    const engine = createEngine(createMatrix(data), { date });
    const { canvas, unfreed } = failingAt(fail);

    assert.deepEqual(engine.attach(canvas), { ok: false, reason: 'webgl_unavailable' });
    assert.deepEqual(unfreed(), []);
  });
}

// The blocks' program and buffers come first, then the lit axes' program, vertex array and buffer, then the strokes'.
for (const [fail, nth, step] of [
  ['createBuffer', 2, "a buffer of the blocks, though the lit axes are made"],
  ['createProgram', 2, "the lit axes' program"],
  ['createBuffer', 4, "the lit axes' buffer"],
  ['createProgram', 3, "the strokes' program, after the lit axes'"],
]) {
  test(`a context that fails only at ${step} is unavailable and keeps nothing the engine made`, () => {
    const engine = createEngine(createMatrix(data), { date });
    const { canvas, unfreed } = failingAt(fail, nth);

    assert.deepEqual(engine.attach(canvas), { ok: false, reason: 'webgl_unavailable' });
    assert.deepEqual(unfreed(), []);
  });
}

/**
 * Runs `run` as if Node's global were a browser window, with what `browser` adds to it, and takes it all away after.
 * The engine finds the window with `instanceof Window`.
 */
function inBrowser(browser, run) {
  const added = { Window: { [Symbol.hasInstance]: () => true }, ...browser };
  const before = Object.keys(added).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  for (const [name, value] of Object.entries(added)) {
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  }
  try {
    return run();
  } finally {
    for (const [name, descriptor] of before) {
      delete globalThis[name];
      if (descriptor !== undefined) Object.defineProperty(globalThis, name, descriptor);
    }
  }
}

test('a browser without ResizeObserver attaches and draws at the canvas attributes', () => {
  const engine = createEngine(createMatrix(data), { date });

  assert.deepEqual(
    inBrowser({ devicePixelRatio: 2 }, () => engine.attach(fromAnotherRealm())),
    { ok: true },
  );
});

/**
 * A 640 × 480 canvas the page gives no CSS size, on a screen of pixel ratio 2: its computed size follows its
 * attributes until its style sets one. Its observer tells the size as soon as it starts watching.
 */
const unstyledCanvas = (content = [640, 480]) => {
  const style = new Map();
  const listeners = new Map();
  const keyListeners = new Map();
  const matrices = [];
  const observers = [];
  /** What the observer tells of a content box of `width` × `height` CSS pixels. */
  const sized = ([width, height]) => [
    { contentRect: { width, height }, devicePixelContentBoxSize: [{ inlineSize: width * 2, blockSize: height * 2 }] },
  ];
  const canvas = {
    addEventListener: (name, listener, options) => listeners.set(name, { listener, options }),
    removeEventListener: (name, listener) => listeners.get(name)?.listener === listener && listeners.delete(name),
    width: 640,
    height: 480,
    style: {
      getPropertyValue: (name) => style.get(name) ?? '',
      setProperty: (name, value) => style.set(name, value),
      removeProperty: (name) => style.delete(name),
    },
    getContext: (kind) => fromAnotherRealm(matrices).getContext(kind),
    ownerDocument: {
      addEventListener: (name, listener, options) => keyListeners.set(name, { listener, options }),
      removeEventListener: (name, listener) => keyListeners.get(name)?.listener === listener && keyListeners.delete(name),
    },
  };
  const browser = {
    devicePixelRatio: 2,
    getComputedStyle: () => ({ getPropertyValue: (name) => style.get(name) ?? `${canvas[name]}px` }),
    ResizeObserver: class {
      constructor(told) {
        this.told = told;
        observers.push(this);
      }
      observe() {
        this.told(sized(content));
      }
      disconnect() {
        observers.splice(observers.indexOf(this), 1);
      }
    },
  };
  /** The canvas's content box becomes `size`, as when it shows, and the observers are told. */
  const resize = (size) => observers.forEach((observer) => observer.told(sized(size)));
  return { canvas, style, listeners, keyListeners, matrices, browser, resize };
};

/** Tells `listeners` that the left button of a mouse did `name` at `x`; gives the event. */
const mouse = (listeners, name, x, buttons = 1, keys = {}) => {
  const event = { pointerId: 1, pointerType: 'mouse', button: 0, buttons, clientX: x, clientY: 0, prevented: false, ...keys };
  event.preventDefault = () => (event.prevented = true);
  listeners.get(name).listener(event);
  return event;
};

const near = (a, b) => a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) < 1e-4);

test('a drag as long as the canvas is high with its padding turns a whole turn, as OrbitControls measures clientHeight', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, style, listeners, matrices, browser } = unstyledCanvas();
  style.set('padding-top', '20px');
  style.set('padding-bottom', '20px');

  const [before, half, after] = inBrowser(browser, () => {
    engine.attach(canvas);
    const before = matrices.at(-1);
    mouse(listeners, 'pointerdown', 0);
    mouse(listeners, 'pointermove', 260);
    const half = matrices.at(-1);
    mouse(listeners, 'pointermove', 520);
    return [before, half, matrices.at(-1)];
  });

  assert.ok(!near(before, half), 'half the height turns the view');
  assert.ok(near(before, after), 'the whole height comes back to the view before');
});

/** Tells `listeners` that the middle button of a mouse did `name` at `y` down the canvas; gives the event. */
const middle = (listeners, name, y, buttons = 4) => {
  const event = { pointerId: 1, pointerType: 'mouse', button: 1, buttons, clientX: 0, clientY: y, prevented: false };
  event.preventDefault = () => (event.prevented = true);
  listeners.get(name).listener(event);
  return event;
};

/** The view matrix after `act` on a newly attached canvas. */
const viewAfter = (act) => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, listeners, keyListeners, matrices, browser } = unstyledCanvas();
  return inBrowser(browser, () => {
    engine.attach(canvas);
    act(listeners, keyListeners);
    return matrices.at(-1);
  });
};

const wheelWith = (listeners, deltaY, keys) =>
  listeners.get('wheel').listener({ deltaY, deltaMode: 0, preventDefault: () => {}, ...keys });

test('a middle-button drag 100 pixels down zooms out as far as 100 pixels of wheel', () => {
  const before = viewAfter(() => {});
  const dragged = viewAfter((listeners) => {
    middle(listeners, 'pointerdown', 0);
    middle(listeners, 'pointermove', 100);
  });
  const scrolled = viewAfter((listeners) => wheel(listeners, 100));

  assert.ok(!near(dragged, before), 'the drag zooms');
  assert.ok(near(dragged, scrolled), 'as far as the wheel');
});

for (const key of ['ctrlKey', 'metaKey', 'shiftKey']) {
  test(`a left drag with ${key} held turns nothing, as OrbitControls with pan off`, () => {
    const before = viewAfter(() => {});
    const dragged = viewAfter((listeners) => {
      mouse(listeners, 'pointerdown', 0, 1, { [key]: true });
      mouse(listeners, 'pointermove', 120, 1, { [key]: true });
    });

    assert.ok(near(dragged, before));
  });
}

test('a left press with shift held after a missed release turns nothing from where the old press was', () => {
  const before = viewAfter(() => {});
  const dragged = viewAfter((listeners) => {
    mouse(listeners, 'pointerdown', 300);
    mouse(listeners, 'pointerdown', 10, 1, { shiftKey: true });
    mouse(listeners, 'pointermove', 120, 1, { shiftKey: true });
  });

  assert.ok(near(dragged, before));
});

test('the wheel during a drag zooms nothing and leaves the page to scroll, as OrbitControls', () => {
  let event;
  const pressed = viewAfter((listeners) => mouse(listeners, 'pointerdown', 0));
  const wheeled = viewAfter((listeners) => {
    mouse(listeners, 'pointerdown', 0);
    event = { deltaY: 100, deltaMode: 0, buttons: 1, prevented: false, preventDefault: () => (event.prevented = true) };
    listeners.get('wheel').listener(event);
  });

  assert.ok(near(wheeled, pressed), 'the wheel zooms nothing');
  assert.equal(event.prevented, false, 'the page may scroll');
});

test('a pinch on a trackpad, a wheel with ctrlKey, zooms as ten times its scroll, as OrbitControls', () => {
  const pinched = viewAfter((listeners) => wheelWith(listeners, 10, { ctrlKey: true }));
  const scrolled = viewAfter((listeners) => wheel(listeners, 100));

  assert.ok(near(pinched, scrolled));
});

test('a wheel with the Control key really held zooms as its scroll, as OrbitControls', () => {
  const held = viewAfter((listeners, keys) => {
    keys.get('keydown').listener({ key: 'Control', ctrlKey: true });
    wheelWith(listeners, 100, { ctrlKey: true });
  });
  const released = viewAfter((listeners, keys) => {
    keys.get('keydown').listener({ key: 'Control', ctrlKey: true });
    keys.get('keyup').listener({ key: 'Control', ctrlKey: false });
    wheelWith(listeners, 10, { ctrlKey: true });
  });
  const scrolled = viewAfter((listeners) => wheel(listeners, 100));

  assert.ok(near(held, scrolled), 'held, as its scroll');
  assert.ok(near(released, scrolled), 'let go, as a pinch again');
});

test('a mouse moving without ctrlKey after a missed keyup of Control makes a pinch count ten times again', () => {
  const missed = viewAfter((listeners, keys) => {
    keys.get('keydown').listener({ key: 'Control', ctrlKey: true });
    mouse(listeners, 'pointermove', 10, 0);
    wheelWith(listeners, 10, { ctrlKey: true });
  });
  const scrolled = viewAfter((listeners) => wheel(listeners, 100));

  assert.ok(near(missed, scrolled));
});

test('the canvas keeps the context menu from opening, as OrbitControls', () => {
  let event;
  viewAfter((listeners) => {
    event = { prevented: false, preventDefault: () => (event.prevented = true) };
    listeners.get('contextmenu')?.listener(event);
  });

  assert.equal(event.prevented, true);
});

test('a finger whose going up was missed does not keep the wheel from zooming', () => {
  const zoomed = viewAfter((listeners) => {
    listeners.get('pointerdown').listener({ pointerId: 7, pointerType: 'touch', button: 0, buttons: 1, clientX: 0, clientY: 0, preventDefault: () => {} });
    wheel(listeners, 100);
  });
  const scrolled = viewAfter((listeners) => wheel(listeners, 100));

  assert.ok(near(zoomed, scrolled));
});

test('a mouse moving with only another button held after a chord keeps turning, as OrbitControls', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, listeners, matrices, browser } = unstyledCanvas();

  const [pressed, chorded] = inBrowser(browser, () => {
    engine.attach(canvas);
    mouse(listeners, 'pointerdown', 0);
    const pressed = matrices.at(-1);
    mouse(listeners, 'pointermove', 100, 2);
    return [pressed, matrices.at(-1)];
  });

  assert.ok(!near(chorded, pressed));
});

test('a mouse moving with no button held lets go and turns nothing after', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, listeners, matrices, browser } = unstyledCanvas();

  const drawn = inBrowser(browser, () => {
    engine.attach(canvas);
    mouse(listeners, 'pointerdown', 0);
    mouse(listeners, 'pointermove', 100, 0);
    const drawn = matrices.length;
    mouse(listeners, 'pointermove', 200, 1);
    return drawn;
  });

  assert.equal(matrices.length, drawn);
});

test('pressing on the canvas keeps the page from starting a selection', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, listeners, browser } = unstyledCanvas();

  const pressed = inBrowser(browser, () => {
    engine.attach(canvas);
    return mouse(listeners, 'pointerdown', 0);
  });

  assert.equal(pressed.prevented, true);
});

test('drawing sizes an unstyled canvas at the pixel ratio and holds its size in CSS', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, style, browser } = unstyledCanvas();

  inBrowser(browser, () => engine.attach(canvas));

  assert.deepEqual([canvas.width, canvas.height], [1280, 960]);
  assert.deepEqual([style.get('width'), style.get('height')], ['640px', '480px']);
});

test('an attached canvas takes its touches and its wheel for turning and zooming the cube', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, style, listeners, browser } = unstyledCanvas();

  inBrowser(browser, () => engine.attach(canvas));

  assert.deepEqual(
    [...listeners.keys()].sort(),
    ['contextmenu', 'lostpointercapture', 'pointercancel', 'pointerdown', 'pointerleave', 'pointermove', 'pointerup', 'wheel'],
  );
  assert.equal(listeners.get('wheel').options.passive, false, 'the wheel can keep the page from scrolling');
  assert.equal(style.get('touch-action'), 'none');
});

test('disposing gives the canvas back as it was before attaching', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, style, listeners, browser } = unstyledCanvas();

  inBrowser(browser, () => {
    engine.attach(canvas);
    engine.dispose();
  });

  assert.deepEqual([canvas.width, canvas.height], [640, 480]);
  assert.deepEqual(Object.fromEntries(style), {});
  assert.deepEqual([...listeners.keys()], []);
});

test('an attached canvas hears the Control key on its page first without holding the keys up, and disposing stops it', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, keyListeners, browser } = unstyledCanvas();

  const heard = inBrowser(browser, () => {
    engine.attach(canvas);
    const heard = [...keyListeners].map(([name, { options }]) => [name, options.capture, options.passive]);
    engine.dispose();
    return heard;
  });

  assert.deepEqual(heard.sort(), [['keydown', true, true], ['keyup', true, true]]);
  assert.deepEqual([...keyListeners.keys()], []);
});

test('freeing an attached engine that has a hover listener gives the canvas back', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, listeners, browser } = unstyledCanvas();

  inBrowser(browser, () => {
    engine.attach(canvas);
    engine.subscribeHover(() => {});
    engine.free();
  });

  assert.deepEqual([...listeners.keys()], []);
});

/**
 * A browser whose frames come only when the test runs them: `frames` holds each asked-for callback by its id, and
 * `run(now)` runs the ones asked for so far at `now` milliseconds.
 */
const frameClock = () => {
  const frames = new Map();
  const cancelled = [];
  let next = 1;
  return {
    frames,
    cancelled,
    browser: {
      requestAnimationFrame: (callback) => {
        frames.set(next, callback);
        return next++;
      },
      cancelAnimationFrame: (id) => {
        cancelled.push(id);
        frames.delete(id);
      },
    },
    run(now) {
      const due = [...frames.values()];
      frames.clear();
      for (const callback of due) callback(now);
    },
  };
};

/** An engine attached to a canvas of `unstyledCanvas` in a browser of `clock`; runs `steps` there. */
function spinning(steps, content) {
  const engine = createEngine(createMatrix(data), { date });
  const canvas = unstyledCanvas(content);
  const clock = frameClock();
  inBrowser({ ...canvas.browser, ...clock.browser }, () => steps(engine, canvas, clock));
  return { engine, canvas, clock };
}

test('a still cube asks for no frames', () => {
  const { clock } = spinning((engine, { canvas }) => engine.attach(canvas));

  assert.equal(clock.frames.size, 0);
});

test('turning auto rotate on turns the cube a little more on every frame', () => {
  const drawn = [];
  spinning((engine, { canvas, matrices }, clock) => {
    engine.attach(canvas);
    engine.setAutoRotate(true);
    for (const now of [0, 16, 32]) {
      clock.run(now);
      drawn.push(matrices.at(-1));
    }
    assert.equal(clock.frames.size, 1, 'each frame asks for the next');
  });

  assert.ok(!near(drawn[1], drawn[0]), 'the second frame turns');
  assert.ok(!near(drawn[2], drawn[1]), 'the third frame turns again');
});

test('auto rotate turned on before attaching turns the cube once attached', () => {
  const { clock } = spinning((engine, { canvas }) => {
    engine.setAutoRotate(true);
    engine.attach(canvas);
  });

  assert.equal(clock.frames.size, 1);
});

test('a cube held by a pointer stops turning by itself until the pointer goes up', () => {
  const drawn = {};
  spinning((engine, { canvas, listeners, matrices }, clock) => {
    engine.attach(canvas);
    engine.setAutoRotate(true);
    clock.run(0);
    mouse(listeners, 'pointerdown', 0);
    drawn.pressed = matrices.at(-1);
    clock.run(16);
    clock.run(32);
    drawn.held = matrices.at(-1);
    mouse(listeners, 'pointerup', 0);
    clock.run(48);
    drawn.released = matrices.at(-1);
  });

  assert.ok(near(drawn.held, drawn.pressed), 'held, it stays');
  assert.ok(!near(drawn.released, drawn.held), 'let go, it turns again');
});

test('a turning cube on a canvas hidden from view stops asking for frames until it shows', () => {
  let drawnWhileHidden;
  const { clock } = spinning(
    (engine, { canvas, matrices, resize }, clock) => {
      engine.attach(canvas);
      engine.setAutoRotate(true);
      const drawn = matrices.length;
      clock.run(0);
      clock.run(16);
      drawnWhileHidden = matrices.length - drawn;
      assert.equal(clock.frames.size, 0, 'hidden, it asks for no frame');
      resize([640, 480]);
    },
    [0, 0],
  );

  assert.equal(drawnWhileHidden, 0);
  assert.equal(clock.frames.size, 1, 'shown, it asks for a frame again');
});

test('a cube looked at head on does not turn by itself', () => {
  const { clock } = spinning((engine, { canvas }, clock) => {
    engine.attach(canvas);
    engine.setView({ mode: 'front', axis: 'account', id: engine.cube.sliceable.account[0] });
    engine.setAutoRotate(true);
    // The change of view moves the cube first, from its first frame.
    clock.run(1000);
    clock.run(1450);
  });

  assert.equal(clock.frames.size, 0, 'once the view is faced, it asks for no frame');
});

test('leaving the head-on view turns the cube again', () => {
  const { clock } = spinning((engine, { canvas }) => {
    engine.attach(canvas);
    engine.setAutoRotate(true);
    engine.setView({ mode: 'front', axis: 'account', id: engine.cube.sliceable.account[0] });
    engine.back();
  });

  assert.equal(clock.frames.size, 1);
});

test('turning auto rotate off cancels the frame asked for and asks for no more', () => {
  const { clock } = spinning((engine, { canvas }, clock) => {
    engine.attach(canvas);
    engine.setAutoRotate(true);
    clock.run(0);
    engine.setAutoRotate(false);
  });

  assert.equal(clock.frames.size, 0);
  assert.equal(clock.cancelled.length, 1);
});

test('disposing a turning cube cancels its frame', () => {
  const { clock } = spinning((engine, { canvas }) => {
    engine.attach(canvas);
    engine.setAutoRotate(true);
    engine.dispose();
  });

  assert.equal(clock.frames.size, 0);
  assert.equal(clock.cancelled.length, 1);
});

/** A canvas of another realm that writes down every colour it is cleared to. */
const clearing = () => {
  const clears = [];
  return { canvas: fromAnotherRealm([], clears), clears };
};

test('attaching with no look clears to transparent, so the page behind the canvas shows through', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, clears } = clearing();

  engine.attach(canvas);

  assert.deepEqual(clears.at(-1), [0, 0, 0, 0]);
});

test('a transparent background clears to transparent in either theme', () => {
  for (const theme of ['dark', 'light']) {
    const engine = createEngine(createMatrix(data), { date });
    const { canvas, clears } = clearing();

    engine.attach(canvas, { theme, background: 'transparent' });

    assert.equal(clears.at(-1)[3], 0, theme);
  }
});

test('a filled background clears to the opaque backdrop of its theme, darker in the dark theme', () => {
  const filled = (theme) => {
    const engine = createEngine(createMatrix(data), { date });
    const { canvas, clears } = clearing();
    engine.attach(canvas, { theme, background: 'filled' });
    return clears.at(-1);
  };
  const [dark, light] = [filled('dark'), filled('light')];
  const lightness = ([r, g, b]) => r + g + b;

  assert.equal(dark[3], 1);
  assert.equal(light[3], 1);
  assert.ok(lightness(dark) < lightness(light));
});

/**
 * A canvas of another realm that writes down, in order, what it is cleared to, each draw, and each image it is given as
 * bytes, not floats: `{ width, height, pixels }` with the first row at the top of the image. It copies the bytes when
 * given them, as WebGL does, for the engine's memory under them is used again.
 */
const painting = (methods = {}) => {
  const calls = [];
  const canvas = fromAnotherRealm([], [], [], {
    clearColor: (...color) => calls.push({ clear: color }),
    drawArrays: (mode, first, count) => calls.push({ arrays: [mode, count] }),
    drawElementsInstanced: () => calls.push({ blocks: true }),
    texImage2D: (...args) => {
      const UNSIGNED_BYTE = 0x1401;
      if (args.length === 9 && args[7] === UNSIGNED_BYTE) calls.push({ image: { width: args[3], height: args[4], pixels: Uint8Array.from(args[8]) } });
    },
    ...methods,
  });
  return { canvas, calls };
};

/**
 * The colour of `image` at `[x, y]`, across and down from its top left corner as shares of its size: the mean of the
 * 4 × 4 tile of pixels there, over which the image's dither keeps its colour.
 */
const colourAt = ({ width, height, pixels }, [x, y]) => {
  const [left, top] = [Math.floor((x * width) / 4) * 4, Math.floor((y * height) / 4) * 4];
  const sum = [0, 0, 0];
  for (let row = top; row < top + 4; row += 1) {
    for (let column = left; column < left + 4; column += 1) {
      for (let channel = 0; channel < 3; channel += 1) sum[channel] += pixels[(row * width + column) * 4 + channel];
    }
  }
  return sum.map((total) => total / 16);
};

// The bytes the TypeScript engine shows at these points of a filled canvas with no blocks, read in Chromium (ego lite)
// with #198, as `tests/palette.rs` holds them.
const TYPESCRIPT_BACKDROP = {
  dark: [[[0.5, 0.02], [23, 34, 60]], [[0.02, 0.5], [15, 23, 40]], [[0.5, 0.5], [28, 41, 76]], [[0.5, 0.98], [8, 12, 21]]],
  light: [[[0.5, 0.02], [254, 254, 254]], [[0.02, 0.5], [244, 246, 249]], [[0.5, 0.5], [253, 254, 254]], [[0.5, 0.98], [234, 238, 245]]],
};

for (const theme of ['dark', 'light']) {
  test(`a filled background in the ${theme} theme paints the TypeScript engine's fade and glow over the canvas behind the blocks`, () => {
    const engine = createEngine(createMatrix(data), { date });
    const { canvas, calls } = painting();

    engine.attach(canvas, { theme, background: 'filled' });

    const images = calls.filter((call) => call.image).map(({ image }) => image);
    assert.equal(images.length, 1);
    for (const [point, expected] of TYPESCRIPT_BACKDROP[theme]) {
      // A byte of rounding apart from what Chromium read, as `tests/palette.rs` holds, and a quarter of one either way
      // for the dither.
      const got = colourAt(images[0], point);
      assert.ok(got.every((byte, index) => Math.abs(byte - expected[index]) <= 1.5), `${point}: ${got}, not ${expected}`);
    }
    const frame = calls.slice(calls.findLastIndex((call) => call.clear));
    const firstDraw = frame.find((call) => call.arrays || call.blocks);
    assert.deepEqual(firstDraw, { arrays: [5, 4] }, 'the fade is drawn before anything else');
    assert.ok(frame.some((call) => call.blocks));
  });
}

test('a transparent background paints no fade', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, calls } = painting();

  engine.attach(canvas, { theme: 'dark', background: 'transparent' });

  assert.equal(calls.filter((call) => call.image).length, 0);
});

/**
 * Checks that the last frame of `calls` was cleared to `flat`, opaque, and drew the blocks with no fade before them.
 */
const paintedFlat = (calls, flat, theme) => {
  const frame = calls.slice(calls.findLastIndex((call) => call.clear));
  const { clear } = frame[0];
  assert.deepEqual(clear.slice(0, 3).map((channel) => Math.round(channel * 255)), flat, theme);
  assert.equal(clear[3], 1, theme);
  const blocks = frame.findIndex((call) => call.blocks);
  assert.ok(blocks > 0, `${theme}: the blocks are drawn`);
  assert.ok(!frame.slice(0, blocks).some((call) => call.arrays?.[0] === 5 && call.arrays[1] === 4), `${theme}: no fade`);
};

test("a context that cannot make the fade's program fills the canvas with the TypeScript engine's flat colour", () => {
  for (const [theme, flat] of [['dark', [0x11, 0x15, 0x1c]], ['light', [0xf3, 0xf6, 0xfa]]]) {
    const engine = createEngine(createMatrix(data), { date });
    // A shader of the fade's program does not compile; it is known by the image it reads.
    const sources = new Map();
    const { canvas, calls } = painting({
      createShader: () => ({}),
      shaderSource: (shader, source) => sources.set(shader, source),
      getShaderParameter: (shader) => !sources.get(shader)?.includes('sampler2D fade'),
    });

    assert.deepEqual(engine.attach(canvas, { theme, background: 'filled' }), { ok: true });

    paintedFlat(calls, flat, theme);
  }
});

test("a context that cannot take the fade's image fills the canvas with the TypeScript engine's flat colour", () => {
  for (const [theme, flat] of [['dark', [0x11, 0x15, 0x1c]], ['light', [0xf3, 0xf6, 0xfa]]]) {
    const engine = createEngine(createMatrix(data), { date });
    const OUT_OF_MEMORY = 0x0505;
    let error = 0;
    const { canvas, calls } = painting({
      texImage2D: (...args) => {
        if (args.length === 9 && args[7] === 0x1401) error = OUT_OF_MEMORY;
      },
      getError: () => {
        const last = error;
        error = 0;
        return last;
      },
    });

    assert.deepEqual(engine.attach(canvas, { theme, background: 'filled' }), { ok: true });

    paintedFlat(calls, flat, theme);
  }
});

test('a theme or background given as null is the default, as the TypeScript engine takes it', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, clears } = clearing();

  engine.attach(canvas, { theme: null, background: null });

  assert.deepEqual(clears.at(-1), [0, 0, 0, 0]);
});

test('a look that is not an object is an invalid argument', () => {
  const engine = createEngine(createMatrix(data), { date });

  for (const given of ['dark', 1, true, ['light', 'filled'], () => ({ theme: 'light' })]) {
    assert.deepEqual(thrown(() => engine.attach(fromAnotherRealm(), given)), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'appearance', expected: 'object' }],
    });
  }
});

test('a theme or background that is not one of its names is an invalid argument', () => {
  const engine = createEngine(createMatrix(data), { date });

  assert.deepEqual(thrown(() => engine.attach(fromAnotherRealm(), { theme: 'blue', background: '#ffffff' })), {
    name: 'QueryError',
    problems: [
      { code: 'invalid_argument', key: 'theme', expected: 'Theme' },
      { code: 'invalid_argument', key: 'background', expected: 'Background' },
    ],
  });
});

test('an invalid look leaves the canvas attached before as it was', () => {
  const engine = createEngine(createMatrix(data), { date });
  const { canvas, clears } = clearing();
  engine.attach(canvas);
  const cleared = clears.length;

  assert.throws(() => engine.attach(fromAnotherRealm(), { theme: 'blue' }));
  engine.setAccounts([engine.state.accounts[0]]);

  assert.equal(clears.length, cleared + 1, 'the first canvas still draws');
});

const TRIANGLES = 4;
const LINES = 1;

/**
 * The points of the frame and the axes, two triangles a quad: twelve tubes of six sides; three bars of fourteen sides
 * over thirteen bands, six rings in each round end and one between the ends; a ball of twenty-four sides over sixteen
 * bands; and a glow of thirty-two sides over eight rings.
 */
const AXES = [
  [TRIANGLES, 12 * 6 * 6],
  [TRIANGLES, 3 * 14 * 13 * 6],
  [TRIANGLES, 24 * 16 * 6],
  [TRIANGLES, 32 * 8 * 6],
];

test('a framed cube draws the tubes of its frame, its three bars, the ball where they meet and its glow', () => {
  const engine = createEngine(createMatrix(data), { date });
  const arrays = [];

  engine.attach(fromAnotherRealm([], [], arrays));

  assert.deepEqual(arrays, AXES);
});

const TRIANGLE_STRIP = 5;

/**
 * A page whose `document` makes 2D canvases that keep what is written on them in `labels`. A text is measured as
 * wide as its font size per letter.
 */
const labelling = (labels, measure = (text, font) => [...text].length * font, strokeText = undefined) => ({
  document: {
    createElement: () => {
      const label = { width: 300, height: 150, written: [], ringed: [] };
      const context = {
        font: '',
        lineWidth: 1,
        measureText: (text) => ({ width: measure(text, Number.parseFloat(context.font.split(' ')[1])) }),
        fillText: (text) => label.written.push({ text, font: context.font }),
        strokeText: strokeText ?? ((text) => label.ringed.push({ text, width: context.lineWidth, font: context.font, filledBefore: label.written.length })),
      };
      label.getContext = (kind) => (kind === '2d' ? context : null);
      labels.push(label);
      return label;
    },
  },
});

test('a framed cube on a page draws the title of each bar, written at the pixel ratio', () => {
  const engine = createEngine(createMatrix(data), { date });
  const [arrays, labels] = [[], []];

  inBrowser({ devicePixelRatio: 2, ...labelling(labels) }, () => engine.attach(fromAnotherRealm([], [], arrays)));

  assert.deepEqual(
    labels.flatMap(({ written }) => written.map(({ text }) => text)),
    ['계좌', '상품', '항목'],
  );
  inBrowser({ devicePixelRatio: 1, ...labelling(labels) }, () => engine.attach(fromAnotherRealm()));
  const [first, , , again] = labels;
  assert.equal(first.height, again.height * 2, 'twice as many pixels at a ratio of 2');
  assert.ok(first.width > first.height, 'as wide as its text');
  assert.deepEqual(arrays, [
    ...AXES,
    [TRIANGLE_STRIP, 4],
    [TRIANGLE_STRIP, 4],
    [TRIANGLE_STRIP, 4],
  ]);
});

test('a context that cannot make the program of the titles still draws the cube, its frame and its bars', () => {
  const engine = createEngine(createMatrix(data), { date });
  const arrays = [];
  let programs = 0;
  // The blocks, the lit axes and the strokes come first.
  const canvas = fromAnotherRealm([], [], arrays, { createProgram: () => (++programs === 4 ? null : {}) });

  const attached = inBrowser({ devicePixelRatio: 1, ...labelling([]) }, () => engine.attach(canvas));

  assert.deepEqual(attached, { ok: true });
  assert.deepEqual(arrays, AXES);
});

test('titles the context cannot put in textures keep no room around the cube', () => {
  const [untitled, unwritten] = [[], []];
  createEngine(createMatrix(data), { date }).attach(fromAnotherRealm(untitled));

  inBrowser({ devicePixelRatio: 1, ...labelling([]) }, () =>
    createEngine(createMatrix(data), { date }).attach(fromAnotherRealm(unwritten, [], [], { createTexture: () => null })),
  );

  assert.ok(near(untitled.at(-1), unwritten.at(-1)), 'fitted as a cube without titles');
});

test('titles written again at a new pixel ratio are fitted again', () => {
  // Letters measured at a bigger font are relatively narrower, as hinting can make them.
  const measure = (text, font) => [...text].length * font + 12;
  const reset = (moved) => {
    const engine = createEngine(createMatrix(data), { date });
    const { canvas, matrices, browser, resize } = unstyledCanvas();
    return inBrowser({ ...browser, ...labelling([], measure), devicePixelRatio: moved ? 1 : 2 }, () => {
      engine.attach(canvas);
      globalThis.devicePixelRatio = 2;
      resize([640, 480]);
      engine.resetCamera();
      return matrices.at(-1);
    });
  };

  assert.ok(near(reset(true), reset(false)), 'as though attached at the new ratio');
});

test('a cube with no frame, as one looked at head on, draws no frame or bars', () => {
  const engine = createEngine(createMatrix(data), { date });
  const [clears, arrays] = [[], []];
  engine.attach(fromAnotherRealm([], clears, arrays));
  const before = { clears: clears.length, arrays: arrays.length };

  engine.setView({ mode: 'front', axis: 'account', id: engine.cube.sliceable.account[0] });

  assert.equal(engine.cube.frame, undefined);
  assert.equal(clears.length, before.clears + 1, 'the head-on view is drawn');
  assert.deepEqual(arrays.slice(before.arrays), [], 'with no frame or bars');
});

test('a canvas without WebGL2 is told as a value, not thrown', () => {
  const engine = createEngine(createMatrix(data), { date });

  assert.deepEqual(engine.attach(withoutWebGl2()), { ok: false, reason: 'webgl_unavailable' });
});

test('an engine that could not attach still changes its state and reads its tables', () => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => told.push(state));
  engine.attach(withoutWebGl2());

  engine.setView({ mode: 'slice', ...{ axis: 'account', id: engine.cube.sliceable.account[0] } });

  assert.equal(told.length, 1);
  assert.ok(engine.slice().combination.cells.length > 0);
});

/** The name and problems of what `run` throws, without the messages. */
function thrown(run) {
  try {
    run();
  } catch (error) {
    return { name: error.name, problems: error.problems.map(({ message, ...fields }) => fields) };
  }
  assert.fail('nothing was thrown');
}

test('a value that is not a canvas is an invalid argument', () => {
  const engine = createEngine(createMatrix(data), { date });

  for (const canvas of [undefined, null, 'canvas', 1, {}]) {
    assert.deepEqual(thrown(() => engine.attach(canvas)), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'canvas', expected: 'HTMLCanvasElement' }],
    });
  }
});

test('disposing an engine never attached, or disposing twice, does nothing', () => {
  const engine = createEngine(createMatrix(data), { date });

  engine.dispose();
  engine.attach(withoutWebGl2());
  engine.dispose();
  engine.dispose();

  assert.ok(engine.state.accounts.length > 0);
});

test('resetting the camera of an engine never attached, or attached without WebGL2, does nothing', () => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => told.push(state));

  engine.resetCamera();
  engine.attach(withoutWebGl2());
  engine.resetCamera();

  assert.deepEqual(told, []);
});

test('resetting the camera of an attached engine changes no state', () => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => told.push(state));
  engine.attach(fromAnotherRealm());

  engine.resetCamera();

  assert.deepEqual(told, []);
});

test('a disposed engine attaches again, as in the TypeScript engine', () => {
  const engine = createEngine(createMatrix(data), { date });
  engine.attach(fromAnotherRealm());
  engine.dispose();

  assert.deepEqual(engine.attach(fromAnotherRealm()), { ok: true });
  assert.doesNotThrow(() => engine.resetCamera());
});

test('what getContext throws reaches the caller as it is, not as missing WebGL2', () => {
  const engine = createEngine(createMatrix(data), { date });
  const refusal = new Error('the canvas was transferred');
  const canvas = {
    getContext: () => {
      throw refusal;
    },
  };

  assert.throws(() => engine.attach(canvas), (error) => error === refusal);
  assert.ok(engine.state.accounts.length > 0, 'the engine still works');
});

/**
 * An engine attached to a canvas of `unstyledCanvas` in a browser of `frameClock`, with what `extra`
 * adds to the browser; runs `steps` there.
 */
function moving(steps, extra = {}) {
  const engine = createEngine(createMatrix(data), { date });
  const canvas = unstyledCanvas();
  const clock = frameClock();
  inBrowser({ ...canvas.browser, ...clock.browser, ...extra }, () => {
    engine.attach(canvas.canvas);
    steps(engine, canvas, clock);
  });
  return { engine, canvas, clock };
}

/** The view a cube of the first account alone starts at, on a canvas of `unstyledCanvas`. */
function startOfOneAccount() {
  let start;
  moving((engine, { canvas, matrices }) => {
    engine.setAccounts([engine.state.accounts[0]]);
    engine.dispose();
    engine.attach(canvas);
    start = matrices.at(-1);
  });
  return start;
}

test('a change of accounts moves the cube over frames from the view before to the view after, then rests', () => {
  const drawn = {};
  const { clock } = moving((engine, { matrices }, clock) => {
    drawn.before = matrices.at(-1);
    engine.setAccounts([engine.state.accounts[0]]);
    drawn.changed = matrices.at(-1);
    assert.equal(clock.frames.size, 1, 'moving, it asks for a frame');
    clock.run(1000);
    clock.run(1225);
    drawn.half = matrices.at(-1);
    clock.run(1450);
    drawn.after = matrices.at(-1);
  });

  assert.ok(near(drawn.changed, drawn.before), 'it starts from the view before');
  assert.ok(!near(drawn.half, drawn.before) && !near(drawn.half, drawn.after), 'half way it is between');
  assert.ok(near(drawn.after, startOfOneAccount()), 'it ends at the view of the new cube');
  assert.equal(clock.frames.size, 0, 'at rest, it asks for no frame');
});

test('with reduced motion a change of accounts shows the new cube at once', () => {
  let shown;
  const { clock } = moving(
    (engine, { matrices }) => {
      engine.setAccounts([engine.state.accounts[0]]);
      shown = matrices.at(-1);
    },
    { matchMedia: (query) => ({ matches: query === '(prefers-reduced-motion: reduce)' }) },
  );

  assert.equal(clock.frames.size, 0);
  assert.ok(near(shown, startOfOneAccount()));
});

test('reduced motion asked for after attaching shows the next change at once, and moves again once it is no longer asked', () => {
  let reduced = false;
  const drawn = {};
  const { clock } = moving(
    (engine, { matrices }, clock) => {
      const all = engine.state.accounts;
      reduced = true;
      engine.setAccounts([all[0]]);
      drawn.reduced = matrices.at(-1);
      drawn.reducedFrames = clock.frames.size;
      reduced = false;
      engine.setAccounts(all);
    },
    { matchMedia: (query) => ({ matches: reduced && query === '(prefers-reduced-motion: reduce)' }) },
  );

  assert.equal(drawn.reducedFrames, 0, 'asked, it does not move');
  assert.ok(near(drawn.reduced, startOfOneAccount()), 'asked, it shows the new cube at once');
  assert.equal(clock.frames.size, 1, 'no longer asked, it moves');
});

test('a change during a movement goes on from what is shown then', () => {
  const drawn = {};
  moving((engine, { matrices }, clock) => {
    const all = engine.state.accounts;
    drawn.before = matrices.at(-1);
    engine.setAccounts([all[0]]);
    clock.run(1000);
    clock.run(1225);
    drawn.half = matrices.at(-1);
    engine.setAccounts(all);
    drawn.changed = matrices.at(-1);
    clock.run(1241);
    clock.run(1691);
    drawn.after = matrices.at(-1);
  });

  assert.ok(near(drawn.changed, drawn.half), 'nothing jumps');
  assert.ok(near(drawn.after, drawn.before), 'it ends at the view of all the accounts again');
});

test('turning by itself rests while the cube moves and goes on after', () => {
  const drawn = { turning: [], still: [] };
  for (const [name, on] of [
    ['turning', true],
    ['still', false],
  ]) {
    moving((engine, { matrices }, clock) => {
      engine.setAutoRotate(on);
      engine.setAccounts([engine.state.accounts[0]]);
      for (const now of [1000, 1225, 1450, 1550]) {
        clock.run(now);
        drawn[name].push(matrices.at(-1));
      }
      assert.equal(engine.state.autoRotate, on, 'auto rotate stays as it was set');
    });
  }

  for (const at of [0, 1, 2]) assert.ok(near(drawn.turning[at], drawn.still[at]), `frame ${at} does not turn`);
  assert.ok(!near(drawn.turning[3], drawn.turning[2]), 'after the movement it turns again');
});

test('a drag during a movement ends the movement first', () => {
  const drawn = {};
  for (const name of ['dragged', 'waited']) {
    moving((engine, { listeners, matrices }, clock) => {
      engine.setAccounts([engine.state.accounts[0]]);
      clock.run(1000);
      clock.run(name === 'dragged' ? 1225 : 1450);
      mouse(listeners, 'pointerdown', 0);
      mouse(listeners, 'pointermove', 100);
      drawn[name] = matrices.at(-1);
    });
  }

  assert.ok(near(drawn.dragged, drawn.waited));
});

test('a new size of canvas during a movement keeps it moving to the view of the new size', () => {
  const drawn = {};
  const { clock } = moving((engine, { matrices, resize }, clock) => {
    engine.setAccounts([engine.state.accounts[0]]);
    clock.run(1000);
    clock.run(1225);
    drawn.half = matrices.at(-1);
    resize([800, 480]);
    drawn.resized = matrices.at(-1);
    assert.equal(clock.frames.size, 1, 'still moving, it asks for a frame');
    clock.run(1450);
    drawn.after = matrices.at(-1);
  });
  const settled = {};
  moving((engine, { matrices, resize }, clock) => {
    engine.setAccounts([engine.state.accounts[0]]);
    clock.run(1000);
    clock.run(1450);
    resize([800, 480]);
    settled.after = matrices.at(-1);
  });

  assert.equal(clock.frames.size, 0);
  assert.ok(!near(drawn.resized, settled.after), 'the new size does not end the movement');
  assert.ok(near(drawn.after, settled.after), 'it ends where the new cube is fitted at the new size');
});

test('a movement takes its time from the first frame after the change, even one timed a little before it', () => {
  const drawn = {};
  moving((engine, { matrices }, clock) => {
    drawn.before = matrices.at(-1);
    engine.setAccounts([engine.state.accounts[0]]);
    clock.run(990);
    drawn.first = matrices.at(-1);
    clock.run(1440);
    drawn.end = matrices.at(-1);
  });

  assert.ok(near(drawn.first, drawn.before), 'the first frame shows the view before');
  assert.ok(near(drawn.end, startOfOneAccount()), 'the movement is over 450 ms after that frame');
});

/** The id of a metric asked per account in `engine`'s cube: one whose slice has cells with no product. */
function perAccountMetric(engine) {
  return engine.cube.sliceable.metric.find((id) => {
    engine.setView({ mode: 'slice', axis: 'metric', id });
    const found = engine.cube.cells.some((cell) => cell.metric === id && cell.product === undefined);
    engine.back();
    return found;
  });
}

for (const [name, axis, pick] of [
  ['the account', 'account', (engine) => engine.cube.sliceable.account[0]],
  ['the product', 'product', (engine) => engine.cube.sliceable.product[0]],
  ['the metric', 'metric', (engine) => engine.cube.sliceable.metric[0]],
  ['a metric asked per account', 'metric', perAccountMetric],
]) {
  test(`a slice along ${name} draws the cells it dims faint, apart from the solid ones`, () => {
    const engine = createEngine(createMatrix(data), { date });
    const instanced = [];
    let uploaded;
    const methods = {
      // The data is a view into the wasm memory, which the engine reuses once the call returns.
      bufferData: (target, data) => (uploaded = data.slice()),
      // Each instance is its centre, its colour and its alpha, seven floats.
      drawElementsInstanced: (mode, count, type, offset, instances) => {
        const floats = new Float32Array(uploaded.buffer, uploaded.byteOffset, uploaded.byteLength / 4);
        instanced.push({ instances, alphas: [...new Set(floats.filter((value, i) => i % 7 === 6))] });
      },
    };
    const id = pick(engine);
    assert.ok(id !== undefined, 'the cube has such a slice');
    engine.attach(fromAnotherRealm([], [], [], methods));
    instanced.length = 0;

    engine.setView({ mode: 'slice', axis, id });

    const blocks = engine.cube.cells.filter((cell) => cell.look.shape === 'block');
    const dimmed = blocks.filter((cell) => cell.dimmed).length;
    assert.ok(dimmed > 0, 'the slice dims the rest of the cube');
    assert.deepEqual(
      instanced,
      [
        { instances: blocks.length - dimmed, alphas: [1] },
        { instances: dimmed, alphas: [Math.fround(0.12)] },
      ],
      'solid blocks, then faint ones as see-through as the TypeScript engine draws them',
    );
  });
}

test('a slice draws the frame and the axes before the faint blocks, which veil them as in the TypeScript engine', () => {
  const engine = createEngine(createMatrix(data), { date });
  const drawn = [];
  const methods = {
    drawArrays: (mode, first, count) => drawn.push('axes'),
    drawElementsInstanced: () => drawn.push('blocks'),
  };
  engine.attach(fromAnotherRealm([], [], [], methods));
  drawn.length = 0;

  engine.setView({ mode: 'slice', axis: 'metric', id: engine.cube.sliceable.metric[0] });

  assert.deepEqual(drawn, ['blocks', ...AXES.map(() => 'axes'), 'blocks'], 'solid blocks, the axes, then faint blocks');
});

/** The unit direction the view of `matrix` looks along: across both the screen's right and its up. */
function lineOfSight(matrix) {
  const across = [matrix[0], matrix[4], matrix[8]];
  const up = [matrix[1], matrix[5], matrix[9]];
  const along = [
    across[1] * up[2] - across[2] * up[1],
    across[2] * up[0] - across[0] * up[2],
    across[0] * up[1] - across[1] * up[0],
  ];
  const length = Math.hypot(...along);
  return along.map((c) => c / length);
}

/** The view after a turn of the viewer, then in a metric slice, then back in the whole cube, each at rest. */
function intoASliceAndBack() {
  const drawn = {};
  moving((engine, { listeners, matrices }, clock) => {
    mouse(listeners, 'pointerdown', 0);
    mouse(listeners, 'pointermove', 120);
    mouse(listeners, 'pointerup', 120);
    drawn.turned = matrices.at(-1);
    engine.setView({ mode: 'slice', axis: 'metric', id: engine.cube.sliceable.metric[0] });
    clock.run(1000);
    clock.run(1450);
    drawn.slice = matrices.at(-1);
    engine.back();
    clock.run(1500);
    clock.run(1950);
    drawn.back = matrices.at(-1);
  });
  return drawn;
}

test('going into a slice and back keeps the direction the viewer looked from', () => {
  const drawn = intoASliceAndBack();

  const along = (matrix) => lineOfSight(matrix).reduce((sum, c, i) => sum + c * lineOfSight(drawn.turned)[i], 0);
  assert.ok(along(drawn.slice) > 0.99999, 'the slice is seen from where the viewer turned to');
  assert.ok(along(drawn.back) > 0.99999, 'and so is the whole cube again');
});

test('going into a slice fits the view to the bounds of the slice', () => {
  const drawn = intoASliceAndBack();

  assert.ok(!near(drawn.slice, drawn.turned));
});

/** Looks at the first slice on `axis` head on and lets the movement end; gives the view then. */
function faceSlice(engine, clock, matrices, axis, start = 3000) {
  engine.setView({ mode: 'front', axis, id: engine.cube.sliceable[axis][0] });
  clock.run(start);
  clock.run(start + 450);
  return matrices.at(-1);
}

/** Turns the wheel over the canvas of `listeners` by `deltaY` pixels. */
const wheel = (listeners, deltaY) => listeners.get('wheel').listener({ deltaY, deltaMode: 0, preventDefault: () => {} });

for (const axis of ['account', 'product', 'metric']) {
  test(`a head-on view along the ${axis} looks straight at the slice`, () => {
    let drawn;
    let toward;
    moving((engine, { matrices }, clock) => {
      drawn = faceSlice(engine, clock, matrices, axis);
      toward = engine.cube.focus.toward;
    });

    const along = lineOfSight(drawn).reduce((sum, c, i) => sum + c * toward[i], 0);
    assert.ok(Math.abs(along) > 0.99999, `${lineOfSight(drawn)} against ${toward}`);
  });
}

test('leaving the head-on view goes back to the view before it', () => {
  const drawn = {};
  moving((engine, { listeners, matrices }, clock) => {
    engine.setView({ mode: 'slice', axis: 'metric', id: engine.cube.sliceable.metric[0] });
    clock.run(1000);
    clock.run(1450);
    mouse(listeners, 'pointerdown', 0);
    mouse(listeners, 'pointermove', 120);
    mouse(listeners, 'pointerup', 120);
    drawn.before = matrices.at(-1);
    faceSlice(engine, clock, matrices, 'metric');
    engine.back();
    clock.run(5000);
    clock.run(5450);
    drawn.after = matrices.at(-1);
  });

  assert.ok(near(drawn.after, drawn.before));
});

test('leaving the head-on view for another view keeps the direction from before it and fits that view', () => {
  const drawn = {};
  moving((engine, { listeners, matrices }, clock) => {
    mouse(listeners, 'pointerdown', 0);
    mouse(listeners, 'pointermove', 120);
    mouse(listeners, 'pointerup', 120);
    drawn.before = matrices.at(-1);
    faceSlice(engine, clock, matrices, 'metric');
    engine.back();
    clock.run(5000);
    clock.run(5450);
    drawn.slice = matrices.at(-1);
  });
  let fitted;
  moving((engine, { listeners, matrices }, clock) => {
    mouse(listeners, 'pointerdown', 0);
    mouse(listeners, 'pointermove', 120);
    mouse(listeners, 'pointerup', 120);
    engine.setView({ mode: 'slice', axis: 'metric', id: engine.cube.sliceable.metric[0] });
    clock.run(1000);
    clock.run(1450);
    fitted = matrices.at(-1);
  });

  const along = lineOfSight(drawn.slice).reduce((sum, c, i) => sum + c * lineOfSight(drawn.before)[i], 0);
  assert.ok(along > 0.99999, 'seen from where the viewer turned to');
  assert.ok(near(drawn.slice, fitted), 'fitted to the slice as going into it from the whole cube is');
});

test('a new size of canvas in the head-on view still lets the wheel zoom out', () => {
  const drawn = {};
  moving((engine, { listeners, matrices, resize }, clock) => {
    faceSlice(engine, clock, matrices, 'account');
    resize([700, 480]);
    drawn.resized = matrices.at(-1);
    wheel(listeners, 100);
    drawn.zoomed = matrices.at(-1);
  });

  assert.ok(!near(drawn.zoomed, drawn.resized));
});

test('a locked head-on view does not turn with a drag but zooms', () => {
  const drawn = {};
  moving((engine, { listeners, matrices }, clock) => {
    drawn.faced = faceSlice(engine, clock, matrices, 'account');
    mouse(listeners, 'pointerdown', 0);
    mouse(listeners, 'pointermove', 120);
    mouse(listeners, 'pointerup', 120);
    drawn.dragged = matrices.at(-1);
    wheel(listeners, 100);
    drawn.zoomed = matrices.at(-1);
  });

  assert.ok(near(drawn.dragged, drawn.faced), 'a drag leaves it faced');
  assert.ok(!near(drawn.zoomed, drawn.faced), 'the wheel zooms');
});

test('an unlocked head-on view turns with a drag, and locking it again faces the slice again', () => {
  const drawn = {};
  moving((engine, { listeners, matrices }, clock) => {
    engine.setFrontLocked(false);
    drawn.faced = faceSlice(engine, clock, matrices, 'product');
    mouse(listeners, 'pointerdown', 0);
    mouse(listeners, 'pointermove', 120);
    mouse(listeners, 'pointerup', 120);
    drawn.dragged = matrices.at(-1);
    engine.setFrontLocked(true);
    clock.run(5000);
    clock.run(5450);
    drawn.locked = matrices.at(-1);
  });

  assert.ok(!near(drawn.dragged, drawn.faced), 'unlocked, a drag turns it');
  assert.ok(near(drawn.locked, drawn.faced), 'locked again, it faces the slice');
});

test('locking a turned head-on view again faces the slice with its texts and names whole all the way', () => {
  writing((engine, clock, drawn, matrices, resize, listeners) => {
    engine.setFrontLocked(false);
    faceSlice(engine, clock, [], 'product');
    mouse(listeners, 'pointerdown', 0);
    mouse(listeners, 'pointermove', 120);
    mouse(listeners, 'pointerup', 120);
    const texts = labelled(engine).length + engine.cube.headers.length;
    engine.setFrontLocked(true);
    clock.run(5000);
    const half = added(drawn, () => clock.run(5225));

    assert.ok(texts > 0);
    assert.equal(half.strips.length, texts, 'every text and name drawn');
    assert.deepEqual([...new Set(half.opacities.slice(0, texts))], [1], 'whole');
  });
});

test('resetting the camera in the head-on view faces the slice again', () => {
  const drawn = {};
  moving((engine, { listeners, matrices }, clock) => {
    drawn.faced = faceSlice(engine, clock, matrices, 'metric');
    wheel(listeners, 300);
    engine.resetCamera();
    drawn.reset = matrices.at(-1);
  });

  assert.ok(near(drawn.reset, drawn.faced));
});

test('a head-on view zoomed in stays zoomed in after the pixel ratio changes and the model is applied again', () => {
  const drawn = {};
  const labels = [];
  moving(
    (engine, { listeners, matrices, resize }, clock) => {
      drawn.faced = faceSlice(engine, clock, matrices, 'product');
      wheel(listeners, -300);
      globalThis.devicePixelRatio = 1.5;
      resize([640, 480]);
      drawn.zoomed = matrices.at(-1);
      engine.setAutoRotate(true);
      clock.run(6000);
      clock.run(6450);
      drawn.after = matrices.at(-1);
    },
    labelling(labels),
  );

  assert.ok(labels.length > 0, 'the names were written');
  assert.ok(!near(drawn.zoomed, drawn.faced), 'zoomed in');
  assert.ok(near(drawn.after, drawn.zoomed));
});

test('locking the head-on view again in the middle of a drag stops the drag and faces the slice again', () => {
  const drawn = {};
  moving((engine, { listeners, matrices }, clock) => {
    engine.setFrontLocked(false);
    drawn.faced = faceSlice(engine, clock, matrices, 'metric');
    mouse(listeners, 'pointerdown', 0);
    mouse(listeners, 'pointermove', 120);
    engine.setFrontLocked(true);
    mouse(listeners, 'pointermove', 240);
    clock.run(5000);
    clock.run(5450);
    drawn.locked = matrices.at(-1);
    mouse(listeners, 'pointerup', 240);
  });

  assert.ok(near(drawn.locked, drawn.faced));
});

/**
 * An engine on a canvas of `unstyledCanvas` in a browser of `frameClock` whose page writes labels; runs `steps` with
 * what the context drew: `arrays`, each frame's `inks` and `opacities` of the texts, and the `labels` written, and
 * the matrices drawn with, and how to resize the canvas. `content` sizes the canvas, and its drawing buffer at a pixel ratio of 2.
 */
function writing(steps, browser = {}, content = undefined, context = {}) {
  const engine = createEngine(createMatrix(data), { date });
  const setup = unstyledCanvas(content);
  const clock = frameClock();
  const drawn = { arrays: [], inks: [], halos: [], opacities: [], labels: [], strips: [], textures: [], lines: [], filters: [] };
  const enabled = new Set();
  let uploaded;
  const methods = {
    enable: (capability) => enabled.add(capability),
    disable: (capability) => enabled.delete(capability),
    bufferData: (target, bytes) => (uploaded = bytes.slice()),
    drawElementsInstanced: (mode, count, type, offset, instances) => {
      const floats = new Float32Array(uploaded.buffer, uploaded.byteOffset, uploaded.byteLength / 4);
      drawn.arrays.push(['instances', instances, [...floats]]);
    },
    createTexture: () => (drawn.textures.push(1), {}),
    texParameteri: (target, name, value) => drawn.filters.push([name, value]),
    texParameterf: (target, name, value) => drawn.filters.push([name, value]),
    generateMipmap: () => drawn.filters.push(['mipmap']),
    getParameter: (name) => (name === MAX_TEXTURE_MAX_ANISOTROPY ? 16 : {}),
    deleteTexture: (texture) => texture && drawn.textures.push(-1),
    drawArrays: (mode, first, count) => {
      drawn.arrays.push([mode, count]);
      if (mode === LINES) {
        const floats = new Float32Array(uploaded.buffer, uploaded.byteOffset, uploaded.byteLength / 4);
        for (let point = first; point < first + count; point += 1) {
          const [x, y, z, ...color] = floats.slice(point * 7, point * 7 + 7);
          drawn.lines.push({ at: [x, y, z], color, among: enabled.has(DEPTH_TEST) });
        }
      }
      if (mode !== TRIANGLE_STRIP) return;
      const floats = new Float32Array(uploaded.buffer, uploaded.byteOffset, uploaded.byteLength / 4);
      const corners = [0, 1, 2, 3].map((corner) => [...floats.slice(corner * 5, corner * 5 + 3)]);
      drawn.strips.push({ corners, among: enabled.has(DEPTH_TEST) && enabled.has(CULL_FACE) });
    },
    getUniformLocation: (program, name) => ({ name }),
    uniform3fv: (location, value) => {
      if (location?.name === 'ink') drawn.inks.push([...value]);
      if (location?.name === 'halo') drawn.halos.push([...value]);
    },
    uniform1f: (location, value) => location?.name === 'opacity' && drawn.opacities.push(value),
    ...(content && { drawingBufferWidth: content[0] * 2, drawingBufferHeight: content[1] * 2 }),
    ...context,
  };
  setup.canvas.getContext = (kind) => fromAnotherRealm(setup.matrices, [], drawn.arrays, methods).getContext(kind);
  inBrowser({ ...setup.browser, ...clock.browser, ...labelling(drawn.labels), ...browser }, () => {
    engine.attach(setup.canvas);
    steps(engine, clock, drawn, setup.matrices, setup.resize, setup.listeners);
  });
}

const [DEPTH_TEST, CULL_FACE] = [0x0b71, 0x0b44];
const [TEXTURE_MIN_FILTER, LINEAR_MIPMAP_LINEAR, TEXTURE_MAX_ANISOTROPY, MAX_TEXTURE_MAX_ANISOTROPY] = [0x2801, 0x2703, 0x84fe, 0x84ff];

/** What `run` adds to `drawn`'s lists. */
const added = (drawn, run) => {
  const before = Object.fromEntries(Object.entries(drawn).map(([name, list]) => [name, list.length]));
  run();
  return Object.fromEntries(Object.entries(drawn).map(([name, list]) => [name, list.slice(before[name])]));
};

const labelled = (engine) => engine.cube.cells.filter((cell) => cell.label !== undefined);

/** The texts written for the cells, each on a square canvas, and not the names of the rows and columns. */
const cellLabels = (labels) => labels.filter((label) => label.width === label.height);

test('head on, each cell text is written on 224 pixels a side whatever the pixel ratio, as the TypeScript engine writes 0.8 cells at 280 a cell', () => {
  writing((engine, clock, drawn) => {
    const { labels } = added(drawn, () => faceSlice(engine, clock, [], 'account'));

    const sides = new Set(cellLabels(labels).map(({ width }) => width));
    assert.deepEqual([...sides], [224]);
  });
});

for (const axis of ['account', 'product', 'metric']) {
  test(`head on along the ${axis}, each cell with a text has it written with its footnote numbers`, () => {
    writing((engine, clock, drawn) => {
      const { labels } = added(drawn, () => faceSlice(engine, clock, [], axis));

      const expected = labelled(engine).flatMap(({ label }) =>
        label.marks === undefined ? [label.text] : [label.text, label.marks.join(',')],
      );
      assert.ok(expected.length > 0);
      assert.deepEqual(cellLabels(labels).flatMap(({ written }) => written.map(({ text }) => text)).sort(), expected.sort());
    });
  });

  test(`head on along the ${axis}, the text on each block is ringed before it is filled, and the text on an empty cell is not`, () => {
    writing((engine, clock, drawn) => {
      const { labels } = added(drawn, () => faceSlice(engine, clock, [], axis));

      const blocks = labelled(engine).filter((cell) => cell.look.shape === 'block');
      const ringed = cellLabels(labels).filter((label) => label.ringed.length > 0);
      assert.ok(blocks.length > 0);
      assert.equal(ringed.length, blocks.length, 'one ringed text a block');
      for (const label of ringed) {
        assert.deepEqual(
          label.ringed.map(({ text }) => text),
          label.written.map(({ text }) => text),
          'every text and footnote is ringed',
        );
        assert.ok(label.ringed.every(({ width, filledBefore }) => width > 0 && filledBefore === 0), 'rings first, then fills');
      }
    });
  });

  test(`head on along the ${axis}, the rings are drawn in the TypeScript engine's light halo colour`, () => {
    writing((engine, clock, drawn) => {
      faceSlice(engine, clock, [], axis);

      assert.ok(drawn.halos.length > 0);
      for (const halo of drawn.halos) assert.ok(near(halo, [0xe8 / 255, 0xed / 255, 0xf3 / 255]), `${halo}`);
    });
  });

  test(`head on along the ${axis}, each text is drawn on its cell once the view has come in`, () => {
    writing((engine, clock, drawn) => {
      engine.setView({ mode: 'front', axis, id: engine.cube.sliceable[axis][0] });
      clock.run(3000);
      const { arrays, inks, opacities } = added(drawn, () => clock.run(3450));

      const cells = labelled(engine);
      const names = engine.cube.headers.length;
      assert.equal(arrays.filter(([mode]) => mode === TRIANGLE_STRIP).length, cells.length + names, 'then the names');
      assert.deepEqual(opacities.slice(0, cells.length), cells.map(() => 1));
      const theme = [0xe8, 0xed, 0xf3].map((c) => Math.fround(c / 255));
      const empty = cells.filter((cell) => cell.look.shape === 'empty').length;
      const onCells = inks.slice(0, cells.length);
      assert.equal(onCells.filter((ink) => near(ink, theme)).length, empty, 'the theme ink on an empty cell');
      const dark = [0x0d, 0x15, 0x20].map((c) => Math.fround(c / 255));
      assert.equal(onCells.filter((ink) => near(ink, dark)).length, cells.length - empty, 'one dark ink on every block');
    });
  });
}

test('head on, each text lies on the face of its cell among the blocks', () => {
  writing((engine, clock, drawn) => {
    engine.setView({ mode: 'front', axis: 'metric', id: engine.cube.sliceable.metric[0] });
    clock.run(3000);
    const { strips: all } = added(drawn, () => clock.run(3450));

    const strips = all.slice(0, labelled(engine).length);
    const { toward } = engine.cube.focus;
    const face = (cell) => cell.at.map((c, i) => c / 20 + toward[i] * 0.404);
    const middle = ({ corners }) => [0, 1, 2].map((i) => corners.reduce((sum, corner) => sum + corner[i], 0) / 4);
    const unmatched = labelled(engine).filter((cell) => !strips.some((strip) => near(middle(strip), face(cell))));
    assert.deepEqual(unmatched, [], 'a square on the face of every cell with a text');
    assert.ok(strips.every(({ among }) => among), 'hidden behind blocks and seen only from the front');
    const side = ({ corners: [low, right] }) => Math.hypot(...low.map((c, i) => c - right[i]));
    assert.ok(strips.every((strip) => Math.abs(side(strip) - 0.8) < 1e-4), 'as wide as the face of a block');
  });
});

test('head on, a text and its footnote numbers are each ringed a fifth of their own size', () => {
  writing((engine, clock, drawn) => {
    const { labels } = added(drawn, () => {
      engine.setView({ mode: 'front', axis: 'metric', id: 'sample_display' });
      clock.run(3000);
      clock.run(3450);
    });

    const rings = cellLabels(labels).flatMap((label) => label.ringed);
    const marked = labelled(engine).filter(({ label }) => label.marks !== undefined);
    assert.ok(marked.some(({ label }) => rings.some(({ text }) => text === label.marks.join(','))), 'a ringed footnote');
    for (const { text, width, font } of rings) {
      const size = Number.parseFloat(font.split(' ')[1]);
      assert.ok(Math.abs(width - size * 0.2) < 1e-4, `${text}: ${width} for ${size}px`);
    }
  });
});

test('head on, the footnote numbers of a cell are written after its text', () => {
  writing((engine, clock, drawn) => {
    const { labels } = added(drawn, () => {
      engine.setView({ mode: 'front', axis: 'metric', id: 'sample_display' });
      clock.run(3000);
      clock.run(3450);
    });

    const marked = labelled(engine).filter(({ label }) => label.marks !== undefined);
    assert.ok(marked.length > 0);
    const written = labels.map(({ written }) => written.map(({ text, font }) => ({ text, size: Number.parseFloat(font.split(' ')[1]) })));
    // A text may be written in two lines, so its lines are read together, spaces aside.
    const joined = (texts) => texts.join('').replaceAll(' ', '');
    for (const { label } of marked) {
      const marks = label.marks.join(',');
      const numbered = (writes) => {
        const at = writes.findIndex(({ text }) => text === marks);
        if (at < 1) return false;
        const lines = writes.slice(0, at).filter(({ size }) => size === writes[at - 1].size);
        return joined(lines.slice(-2).map(({ text }) => text)).endsWith(joined([label.text])) && writes[at].size < writes[at - 1].size;
      };
      assert.ok(written.some(numbered), `${label.text} with ${label.marks}, smaller`);
    }
  });
});

test('from one face to another, only the texts and names of the new face are drawn as they come in', () => {
  writing((engine, clock, drawn) => {
    faceSlice(engine, clock, [], 'account');
    const before = labelled(engine);
    const namesBefore = engine.cube.headers.length;
    faceSlice(engine, clock, [], 'product', 5000);
    const after = labelled(engine);
    const namesAfter = engine.cube.headers.length;
    const shared = after.filter((cell) => before.some((other) => other.account === cell.account && other.product === cell.product && other.metric === cell.metric));
    assert.ok(shared.length > 0, 'the two faces share cells');
    engine.setView({ mode: 'front', axis: 'account', id: engine.cube.sliceable.account[0] });
    clock.run(7000);
    const late = added(drawn, () => clock.run(7000 + 450 * 0.85));

    assert.equal(late.strips.length, before.length + namesBefore, 'the texts and names of the new face alone');
    assert.ok(late.opacities.slice(0, before.length + namesBefore).every((opacity) => opacity > 0 && opacity < 1), 'coming in');
    assert.ok(after.length + namesAfter > 0);
  });
});

test('a cell whose text cannot be written leaves the texts of the other cells', () => {
  const { document } = labelling([]);
  let made = 0;
  const failing = {
    createElement: () => {
      const canvas = document.createElement();
      // The three titles come first; the second cell's canvas gives no 2D context.
      return ++made === 5 ? { ...canvas, getContext: () => null } : canvas;
    },
  };
  writing(
    (engine, clock, drawn) => {
      engine.setView({ mode: 'front', axis: 'metric', id: engine.cube.sliceable.metric[0] });
      clock.run(3000);
      const { strips } = added(drawn, () => clock.run(3450));

      assert.equal(strips.length, labelled(engine).length - 1 + engine.cube.headers.length);
    },
    { document: failing },
  );
});

test('a page whose canvas cannot ring a text still writes the text on each block', () => {
  const labels = [];
  writing(
    (engine, clock) => {
      faceSlice(engine, clock, [], 'metric');

      const expected = labelled(engine).flatMap(({ label }) =>
        label.marks === undefined ? [label.text] : [label.text, label.marks.join(',')],
      );
      assert.deepEqual(cellLabels(labels).flatMap(({ written }) => written.map(({ text }) => text)).sort(), expected.sort());
    },
    labelling(labels, undefined, () => {
      throw new Error('no strokeText');
    }),
  );
});

test('going head on, the faint blocks going out veil the texts coming in', () => {
  writing((engine, clock, drawn) => {
    engine.setView({ mode: 'slice', axis: 'metric', id: engine.cube.sliceable.metric[0] });
    clock.run(1000);
    clock.run(1450);
    engine.setView({ mode: 'front', axis: 'metric', id: engine.cube.sliceable.metric[0] });
    clock.run(5000);
    const { arrays } = added(drawn, () => clock.run(5000 + 450 * 0.85));

    const faint = arrays.findLastIndex(([mode]) => mode === 'instances');
    const text = arrays.findIndex(([mode]) => mode === TRIANGLE_STRIP);
    assert.ok(text >= 0 && text < faint, 'texts, then the faint blocks over them');
  });
});

test('from one face to another, only the new face has its texts written', () => {
  writing((engine, clock, drawn) => {
    faceSlice(engine, clock, [], 'account');
    const { labels } = added(drawn, () => faceSlice(engine, clock, [], 'product', 5000));

    assert.equal(cellLabels(labels).length, labelled(engine).length);
  });
});

test('once the texts have faded out, what they were drawn from is freed', () => {
  writing((engine, clock, drawn) => {
    faceSlice(engine, clock, [], 'metric');
    engine.back();
    clock.run(5000);
    clock.run(5450);

    // The room the blocks reflect stays as long as the blocks.
    const [titles, room] = [3, 1];
    assert.equal(drawn.textures.reduce((sum, change) => sum + change, 0), titles + room);
  });
});

test('leaving the head-on view, the texts and the names go at once', () => {
  writing((engine, clock, drawn) => {
    faceSlice(engine, clock, [], 'metric');
    const texts = labelled(engine).length + engine.cube.headers.length;
    engine.back();
    clock.run(5000);
    const half = added(drawn, () => clock.run(5225));
    const over = added(drawn, () => clock.run(5450));

    const titles = 3;
    assert.ok(texts > 0);
    assert.equal(half.arrays.filter(([mode]) => mode === TRIANGLE_STRIP).length, titles, 'gone half way');
    assert.equal(over.arrays.filter(([mode]) => mode === TRIANGLE_STRIP).length, titles, 'gone once over');
  });
});

/** Where `point` is on the face of `focus`: to the viewer's right, and up. */
const onFace = (point, { toward, up }) => {
  const right = [up[1] * toward[2] - up[2] * toward[1], up[2] * toward[0] - up[0] * toward[2], up[0] * toward[1] - up[1] * toward[0]];
  const dot = (a, b) => a.reduce((sum, c, i) => sum + c * b[i], 0);
  return [dot(point, right), dot(point, up)];
};

for (const axis of ['account', 'product', 'metric']) {
  test(`head on along the ${axis}, each row and column has its name written`, () => {
    writing((engine, clock, drawn) => {
      const { labels } = added(drawn, () => faceSlice(engine, clock, [], axis));

      const written = labels.map(({ written }) => written.map(({ text }) => text).join(''));
      const names = engine.cube.headers.map(({ name }) => name);
      assert.ok(names.length > 0);
      assert.deepEqual(names.filter((name) => !written.includes(name)), []);
    });
  });

  test(`head on along the ${axis}, each name is drawn in the theme ink on its side of the cells`, () => {
    writing((engine, clock, drawn) => {
      engine.setView({ mode: 'front', axis, id: engine.cube.sliceable[axis][0] });
      clock.run(3000);
      const { strips, inks } = added(drawn, () => clock.run(3450));

      const { focus, headers } = engine.cube;
      const cells = labelled(engine).length;
      assert.equal(strips.length, cells + headers.length);
      const theme = [0xe8, 0xed, 0xf3].map((c) => Math.fround(c / 255));
      assert.ok(inks.slice(cells).every((ink) => near(ink, theme)), 'the theme ink');
      const names = strips.slice(cells);
      assert.ok(names.every(({ among }) => among), 'among the blocks');
      const [low, high] = [focus.low, focus.high].map((corner) => onFace(corner.map((c) => c / 20), focus));
      // Beside the faces of the outer blocks, 0.4 cells from their centres. A leaning name, turned about the middle of
      // its left side as the TypeScript engine turns it, reaches a little past the cells' edge but not onto a block.
      const [left, right] = [Math.min(low[0], high[0]) - 0.4, Math.max(low[0], high[0]) + 0.4];
      const [bottom, top] = [Math.min(low[1], high[1]) - 0.4, Math.max(low[1], high[1]) + 0.4];
      const side = (corners) =>
        corners.every(([x]) => x < left) ? 'left'
        : corners.every(([x]) => x > right) ? 'right'
        : corners.every(([, y]) => y > top) ? 'above'
        : corners.every(([, y]) => y < bottom) ? 'below'
        : 'over the cells';
      const way = ([x, y]) => (x < 0 ? 'left' : x > 0 ? 'right' : y > 0 ? 'above' : 'below');
      const count = (sides) => sides.reduce((counted, at) => ({ ...counted, [at]: (counted[at] ?? 0) + 1 }), {});
      assert.deepEqual(
        count(names.map(({ corners }) => side(corners.map((corner) => onFace(corner, focus))))),
        count(headers.map(({ away }) => way(onFace(away, focus)))),
        'as many names on each side as headers grow that way',
      );
    });
  });

  for (const content of [[640, 480], [1200, 400], [400, 900]]) {
    test(`head on along the ${axis}, every name is in view on a ${content.join(' × ')} canvas`, () => {
      writing(
        (engine, clock, drawn, matrices) => {
          engine.setView({ mode: 'front', axis, id: engine.cube.sliceable[axis][0] });
          clock.run(3000);
          const { strips } = added(drawn, () => clock.run(3450));
          const matrix = matrices.at(-1);

          const cells = labelled(engine).length;
          const outside = strips.slice(cells).flatMap(({ corners }) =>
            corners.filter(([x, y, z]) => {
              const clip = [0, 1, 3].map((row) => matrix[row] * x + matrix[4 + row] * y + matrix[8 + row] * z + matrix[12 + row]);
              return Math.abs(clip[0] / clip[2]) > 1 || Math.abs(clip[1] / clip[2]) > 1;
            }),
          );
          assert.deepEqual(outside, [], 'every corner on the canvas');
        },
        {},
        content,
      );
    });
  }
}

test('head on, a name is written 0.2 cells high at 280 pixels a cell, as the TypeScript engine writes it, whatever the pixel ratio', () => {
  writing((engine, clock, drawn) => {
    const { labels } = added(drawn, () => faceSlice(engine, clock, [], 'account'));

    const names = labels.filter((label) => label.width !== label.height);
    assert.ok(names.length > 0);
    for (const { written, height } of names) {
      const size = Number.parseFloat(written[0].font.split(' ')[1]);
      assert.ok(size <= 56 && size >= 42, `${written[0].text} at ${size}`);
      assert.ok(Math.abs(height - (size * 1.15 + 0.04 * 280)) <= 1, `${written[0].text} ${height} high`);
    }
  });
});

test('head on, each cell text and name is read through mipmaps at an anisotropy of 8, as the TypeScript engine reads them', () => {
  writing((engine, clock, drawn) => {
    const { labels, filters } = added(drawn, () => faceSlice(engine, clock, [], 'account'));

    const written = labels.length;
    const count = (wanted) => filters.filter((filter) => filter.length === wanted.length && filter.every((value, i) => value === wanted[i])).length;
    assert.ok(written > 0);
    assert.equal(count([TEXTURE_MIN_FILTER, LINEAR_MIPMAP_LINEAR]), written, 'mipmapped');
    assert.equal(count(['mipmap']), written, 'mipmaps made');
    assert.equal(count([TEXTURE_MAX_ANISOTROPY, 8]), written, 'anisotropy 8');
  });
});

test('head on, a context without anisotropic filtering is never asked for its most anisotropy and still gets mipmaps', () => {
  const asked = [];
  const context = {
    getExtension: (name) => (name === 'EXT_texture_filter_anisotropic' ? null : {}),
    getParameter: (name) => (asked.push(name), name === MAX_TEXTURE_MAX_ANISOTROPY ? null : {}),
  };
  writing(
    (engine, clock, drawn) => {
      const { labels, filters } = added(drawn, () => faceSlice(engine, clock, [], 'account'));

      assert.ok(labels.length > 0);
      assert.equal(filters.filter(([name]) => name === 'mipmap').length, labels.length, 'mipmaps made');
      assert.ok(!asked.includes(MAX_TEXTURE_MAX_ANISOTROPY), 'most anisotropy asked');
      assert.ok(!filters.some(([name]) => name === TEXTURE_MAX_ANISOTROPY), 'anisotropy set');
    },
    {},
    undefined,
    context,
  );
});

test('after the pixel ratio changes, no name is written again and each is drawn in the shape it was written at', () => {
  writing((engine, clock, drawn, matrices, resize) => {
    const before = added(drawn, () => faceSlice(engine, clock, [], 'product')).labels;
    const cells = labelled(engine).length;
    globalThis.devicePixelRatio = 1.5;
    const { labels, strips } = added(drawn, () => resize([640, 480]));

    const names = (list) => list.filter((label) => label.width !== label.height);
    const length = (a, b) => Math.hypot(...a.map((c, i) => c - b[i]));
    const shapes = (list) => [...list].sort((a, b) => a - b);
    const drawnShapes = strips.slice(cells).map(({ corners: [lb, rb, lt] }) => length(lb, rb) / length(lb, lt));
    const writtenShapes = names(before).map(({ width, height }) => width / height);
    assert.equal(writtenShapes.length, engine.cube.headers.length, 'every name written once');
    assert.deepEqual(names(labels), [], 'names written again');
    assert.ok(near(shapes(drawnShapes), shapes(writtenShapes)), `${shapes(drawnShapes)} against ${shapes(writtenShapes)}`);
  });
});

/** A mouse at `x`, `y` CSS pixels from the canvas's top-left with no button held, or another kind of pointer. */
const rest = (listeners, [x, y], pointerType = 'mouse') =>
  listeners.get('pointermove').listener({
    pointerId: 1,
    pointerType,
    button: -1,
    buttons: 0,
    clientX: x,
    clientY: y,
    offsetX: x,
    offsetY: y,
    preventDefault: () => {},
  });

/** The first solid block of the cube, and where its centre is on a 640 × 480 canvas seen through `matrix`. */
function overABlock(engine, matrix) {
  const cell = engine.cube.cells.find((each) => each.look.shape === 'block' && !each.dimmed);
  const [x, y, z] = cell.at.map((c) => c / 20);
  const [cx, cy, , cw] = [0, 1, 2, 3].map((row) => matrix[row] * x + matrix[4 + row] * y + matrix[8 + row] * z + matrix[12 + row]);
  return { cell, point: [Math.round(((cx / cw + 1) / 2) * 640), Math.round(((1 - cy / cw) / 2) * 480)] };
}

/** Looks at the metric slice head on and hears the hover listener; runs `steps` with what it heard. */
function hovering(steps) {
  const heard = [];
  const { engine } = moving((engine, setup, clock) => {
    const faced = faceSlice(engine, clock, setup.matrices, 'metric');
    engine.subscribeHover((hover) => heard.push(hover));
    steps(engine, setup, clock, heard, overABlock(engine, faced));
  });
  return { engine, heard };
}

test('head on, a mouse resting on a block tells the hover listeners its cell, its value and where the pointer is', () => {
  const matrix = createMatrix(data);
  let expected;
  const { heard } = hovering((engine, { listeners }, clock, heard, { cell, point }) => {
    rest(listeners, point);
    const name = (items, id) => ({ id, name: items.find((item) => item.id === id).name });
    const { accounts, products, metrics } = matrix.taxonomy;
    const { text } = createView(matrix).display({ date, account: cell.account, product: cell.product, metric: cell.metric });
    expected = {
      account: name(accounts, cell.account),
      product: name(products, cell.product),
      metric: name(metrics, cell.metric),
      text,
      x: point[0],
      y: point[1],
    };
  });

  assert.deepEqual(heard, [expected]);
});

test('moving off the blocks tells the hover listeners once that the pointer rests on none', () => {
  const { heard } = hovering((engine, { listeners }, clock, heard, { point }) => {
    rest(listeners, point);
    rest(listeners, [1, 1]);
    rest(listeners, [2, 2]);
  });

  assert.equal(heard.length, 2);
  assert.equal(heard[1], undefined);
});

test('every move over the block tells where the pointer is now', () => {
  const { heard } = hovering((engine, { listeners }, clock, heard, { point: [x, y] }) => {
    rest(listeners, [x, y]);
    rest(listeners, [x + 1, y]);
  });

  assert.deepEqual(heard.map(({ x }) => x), [heard[0].x, heard[0].x + 1]);
});

test('the pointer leaving the canvas ends the hover', () => {
  const { heard } = hovering((engine, { listeners }, clock, heard, { point }) => {
    rest(listeners, point);
    listeners.get('pointerleave').listener({ pointerId: 1, pointerType: 'mouse' });
  });

  assert.equal(heard.length, 2);
  assert.equal(heard[1], undefined);
});

test('a finger on a block does not hover', () => {
  const { heard } = hovering((engine, { listeners }, clock, heard, { point }) => rest(listeners, point, 'touch'));

  assert.deepEqual(heard, []);
});

test('a pen resting on a block hovers it, as a mouse does', () => {
  const { heard } = hovering((engine, { listeners }, clock, heard, { point }) => rest(listeners, point, 'pen'));

  assert.equal(heard.length, 1);
  assert.notEqual(heard[0], undefined);
});

test('a mouse let go over a block hovers it again', () => {
  const { heard } = hovering((engine, { listeners }, clock, heard, { point }) => {
    rest(listeners, point);
    tap(listeners, point);
  });

  assert.equal(heard.length, 3, 'hovered, ended by the press, hovered again');
  assert.equal(heard[1], undefined);
  assert.deepEqual(heard[2], heard[0]);
});

test('a mouse let go off the canvas after a drag hovers nothing', () => {
  let off;
  const { heard } = hovering((engine, { listeners, matrices }) => {
    for (let i = 0; i < 12; i += 1) wheel(listeners, -100);
    const matrix = matrices.at(-1);
    off = engine.cube.cells
      .filter((each) => each.look.shape === 'block' && !each.dimmed)
      .map((each) => {
        const [x, y, z] = each.at.map((c) => c / 20);
        const [cx, cy, , cw] = [0, 1, 2, 3].map((row) => matrix[row] * x + matrix[4 + row] * y + matrix[8 + row] * z + matrix[12 + row]);
        return [((cx / cw + 1) / 2) * 640, ((1 - cy / cw) / 2) * 480];
      })
      .find(([x, y]) => x > 0 && x < 640 && y < -10);
    tap(listeners, [320, 240], off);
  });

  assert.ok(off !== undefined, 'zoomed in, a block lies past the top edge');
  assert.deepEqual(heard, [], 'letting go off the canvas hovers nothing');
});

test('drawing again under a resting pointer that stays on the same block tells nothing', () => {
  const { heard } = hovering((engine, { listeners, resize }, clock, heard, { point }) => {
    rest(listeners, point);
    resize([640, 480]);
  });

  assert.equal(heard.length, 1);
});

for (const [what, end] of [
  ['attaching another canvas', (engine) => engine.attach(fromAnotherRealm())],
  ['disposing', (engine) => engine.dispose()],
]) {
  test(`${what} while a block is hovered tells the hover listeners the hover ended`, () => {
    const { heard } = hovering((engine, { listeners }, clock, heard, { point }) => {
      rest(listeners, point);
      end(engine);
    });

    assert.equal(heard.length, 2);
    assert.equal(heard[1], undefined);
  });
}

test('before its size is observed, a padded canvas hovers the block under the pointer, the padding left out', () => {
  let heard;
  let cell;
  moving(
    (engine, { canvas, listeners, matrices }, clock) => {
      canvas.clientWidth = 840;
      canvas.clientHeight = 480;
      engine.dispose();
      engine.attach(canvas);
      const faced = overABlock(engine, faceSlice(engine, clock, matrices, 'metric'));
      cell = faced.cell;
      engine.subscribeHover((hover) => (heard = hover));
      rest(listeners, [faced.point[0] + 100, faced.point[1]]);
    },
    {
      ResizeObserver: undefined,
      getComputedStyle: () => ({ getPropertyValue: (name) => (name.startsWith('padding-') && /left|right/.test(name) ? '100px' : '0px') }),
    },
  );

  assert.deepEqual([heard?.account.id, heard?.product?.id, heard?.metric.id], [cell.account, cell.product, cell.metric]);
});

test('a mouse moving over the canvas computes no style', () => {
  let computed = 0;
  let during;
  moving(
    (engine, { listeners, matrices }, clock) => {
      const { point } = overABlock(engine, faceSlice(engine, clock, matrices, 'metric'));
      const before = computed;
      rest(listeners, point);
      rest(listeners, [point[0] + 1, point[1]]);
      during = computed - before;
    },
    {
      getComputedStyle: () => {
        computed += 1;
        return { getPropertyValue: () => '' };
      },
    },
  );

  assert.equal(during, 0);
});

test('a hover listener stopped hears nothing more', () => {
  const heard = [];
  moving((engine, { listeners, matrices }, clock) => {
    const { point } = overABlock(engine, faceSlice(engine, clock, matrices, 'metric'));
    const stop = engine.subscribeHover((hover) => heard.push(hover));
    stop();
    rest(listeners, point);
  });

  assert.deepEqual(heard, []);
});

test('a hover listener that disposes the engine leaves the other hover listeners told, the hover then ended', () => {
  const others = [];
  hovering((engine, { listeners }, clock, heard, { point }) => {
    engine.subscribeHover(() => engine.dispose());
    engine.subscribeHover((hover) => others.push(hover));
    rest(listeners, point);
  });

  assert.equal(others.length, 2);
  assert.notEqual(others[0], undefined);
  assert.equal(others[1], undefined);
});

test('a hover listener may change the engine while it is told', () => {
  const { engine } = hovering((engine, { listeners }, clock, heard, { point }) => {
    engine.subscribeHover(() => engine.setAutoRotate(true));
    rest(listeners, point);
  });

  assert.equal(engine.state.autoRotate, true);
});

/** The ink of the dark theme, the hover outline's colour. */
const DARK_INK = [0xe8, 0xed, 0xf3].map((c) => c / 255);

/** The selected outline's colour in the dark theme. */
const DARK_SELECTED = [0xff, 0x3b, 0x3b].map((c) => c / 255);

/**
 * Half the sides of the boxes the line points `lines` outline round `at` in `color`, the smallest first. Each point
 * is a corner, as far from `at` along every axis.
 */
const halfSides = (lines, at, color) =>
  [
    ...new Set(
      lines
        .filter((point) => near(point.color, [...color, 1]))
        .map((point) => {
          const off = point.at.map((c, i) => Math.abs(c - at[i]));
          assert.ok(off.every((c) => Math.abs(c - off[0]) < 1e-5), 'a corner of a cube');
          return Math.round(off[0] * 1e4) / 1e4;
        }),
    ),
  ].sort((a, b) => a - b);

/** The line points of `lines` in `color`. */
const inColor = (lines, color) => lines.filter((point) => near(point.color, [...color, 1]));

test('a hovered block is drawn lighter and outlined by the edges of a box 1.12 blocks wide in the ink, and as before once the pointer leaves it', () => {
  writing((engine, clock, drawn, matrices, resize, listeners) => {
    const faced = faceSlice(engine, clock, matrices, 'metric');
    const { cell, point } = overABlock(engine, faced);
    const instanced = (arrays) => arrays.filter(([mode]) => mode === 'instances');
    const before = added(drawn, () => resize([640, 480]));
    const lit = added(drawn, () => rest(listeners, point));
    const after = added(drawn, () => rest(listeners, [1, 1]));

    assert.equal(instanced(lit.arrays).length, instanced(before.arrays).length, 'no more blocks drawn');
    const [, , was] = instanced(before.arrays)[0];
    const [, , now] = instanced(lit.arrays)[0];
    const changed = [];
    for (let i = 0; i < was.length; i += 7) {
      if (!near(was.slice(i, i + 7), now.slice(i, i + 7))) changed.push([was.slice(i, i + 7), now.slice(i, i + 7)]);
    }
    assert.equal(changed.length, 1, 'one block changed');
    const [[, , , ...wasColour], [, , , ...nowColour]] = changed[0];
    assert.ok([0, 1, 2].every((c) => nowColour[c] > wasColour[c]), 'lighter');
    const at = cell.at.map((c) => c / 20);
    assert.equal(inColor(lit.lines, DARK_INK).length, 12 * 2, 'the twelve edges of one box');
    assert.deepEqual(halfSides(lit.lines, at, DARK_INK), [(0.8 * 1.12) / 2].map((c) => Math.round(c * 1e4) / 1e4));
    assert.ok(lit.lines.every((point) => point.among), 'hidden behind the blocks');
    assert.deepEqual(before.lines, []);
    assert.deepEqual(after.lines, [], 'no outline once it leaves');
  });
});

/** The cell of `cell` as `select` takes it. */
const refOf = ({ account, product, metric }) => ({ account, ...(product !== undefined && { product }), metric });

/** The half sides of the selected outline's three boxes, 1.02, 1.04 and 1.06 blocks wide. */
const SELECTED_HALVES = [1.02, 1.04, 1.06].map((grow) => Math.round(((0.8 * grow) / 2) * 1e4) / 1e4);

test('a selected block is outlined by the edges of three boxes in a colour of its own, apart from the hover outline', () => {
  writing((engine, clock, drawn, matrices, resize, listeners) => {
    const faced = faceSlice(engine, clock, matrices, 'metric');
    const { cell, point } = overABlock(engine, faced);
    const instanced = (arrays) => arrays.filter(([mode]) => mode === 'instances');
    const before = added(drawn, () => resize([640, 480]));
    const selected = added(drawn, () => engine.select(refOf(cell)));
    const both = added(drawn, () => rest(listeners, point));

    const at = cell.at.map((c) => c / 20);
    assert.equal(instanced(selected.arrays).length, instanced(before.arrays).length, 'no more blocks drawn');
    assert.equal(inColor(selected.lines, DARK_SELECTED).length, 3 * 12 * 2, 'the twelve edges of three boxes');
    assert.deepEqual(halfSides(selected.lines, at, DARK_SELECTED), SELECTED_HALVES);
    assert.ok(selected.lines.every((point) => point.among), 'hidden behind the blocks');
    assert.equal(inColor(both.lines, DARK_SELECTED).length, 3 * 12 * 2, 'still outlined');
    assert.equal(inColor(both.lines, DARK_INK).length, 12 * 2, 'the hover outline as well');
  });
});

test('a selected block is outlined over the faint blocks, as the TypeScript engine orders them', () => {
  writing((engine, clock, drawn, matrices, resize) => {
    const { cell } = overABlock(engine, faceSlice(engine, clock, matrices, 'metric'));
    engine.setView({ mode: 'slice', axis: 'metric', id: engine.cube.sliceable.metric[0] });
    clock.run(8000);
    clock.run(8450);
    engine.select(refOf(cell));
    const { arrays, lines } = added(drawn, () => resize([640, 480]));
    const faint = arrays.findLastIndex(([mode]) => mode === 'instances');
    const solid = arrays.findIndex(([mode]) => mode === 'instances');

    assert.ok(faint > solid, 'the slice has faint blocks');
    assert.equal(inColor(lines, DARK_SELECTED).length, 3 * 12 * 2);
    assert.ok(arrays.findIndex(([mode]) => mode === LINES) > faint, 'the selected outline after the faint blocks');
  });
});

test('a selected cell with no block is outlined by the same three boxes where it is', () => {
  writing((engine, clock, drawn, matrices, resize) => {
    faceSlice(engine, clock, matrices, 'metric');
    const cell = engine.cube.cells.find((each) => each.look.shape === 'empty' && !each.dimmed);
    const triangles = (arrays) => arrays.filter(([mode]) => mode === TRIANGLES).reduce((sum, [, count]) => sum + count, 0);
    const before = added(drawn, () => resize([640, 480]));
    const selected = added(drawn, () => engine.select(refOf(cell)));

    assert.equal(triangles(selected.arrays), triangles(before.arrays), 'no bands');
    assert.equal(inColor(selected.lines, DARK_SELECTED).length, 3 * 12 * 2);
    assert.deepEqual(halfSides(selected.lines, cell.at.map((c) => c / 20), DARK_SELECTED), SELECTED_HALVES);
  });
});

/** A pointer of `pointerType` goes down at `from` and up at `to`, in CSS pixels from the canvas's top left. */
const tap = (listeners, from, to = from, pointerType = 'mouse', keys = {}) => {
  const event = ([x, y], buttons) => ({
    ...keys,
    pointerId: 1,
    pointerType,
    isPrimary: true,
    button: 0,
    buttons,
    clientX: x,
    clientY: y,
    offsetX: x,
    offsetY: y,
    preventDefault: () => {},
  });
  listeners.get('pointerdown').listener(event(from, 1));
  if (to !== from) listeners.get('pointermove').listener(event(to, 1));
  listeners.get('pointerup').listener(event(to, 0));
};

/** Looks at the metric slice head on and runs `steps` with the first solid block and where it is. */
function tapping(steps) {
  const { engine } = moving((engine, setup, clock) => {
    steps(engine, setup, overABlock(engine, faceSlice(engine, clock, setup.matrices, 'metric')));
  });
  return engine;
}

test('a tap on a block selects its cell and tells the listeners', () => {
  const told = [];
  let picked;
  const engine = tapping((engine, { listeners }, { cell, point }) => {
    picked = refOf(cell);
    engine.subscribe((state) => told.push(state.selection));
    tap(listeners, point);
  });

  assert.deepEqual(engine.state.selection, picked);
  assert.deepEqual(told, [picked]);
});

test('a tap on a block with shift held still selects its cell', () => {
  let picked;
  const engine = tapping((engine, { listeners }, { cell, point }) => {
    picked = refOf(cell);
    tap(listeners, point, point, 'mouse', { shiftKey: true });
  });

  assert.deepEqual(engine.state.selection, picked);
});

test('a finger tapping a block selects its cell', () => {
  let picked;
  const engine = tapping((engine, { listeners }, { cell, point }) => {
    picked = refOf(cell);
    tap(listeners, point, point, 'touch');
  });

  assert.deepEqual(engine.state.selection, picked);
});

test('a tap where no block is clears the selection', () => {
  const engine = tapping((engine, { listeners }, { cell }) => {
    engine.select(refOf(cell));
    tap(listeners, [1, 1]);
  });

  assert.equal(engine.state.selection, undefined);
});

test('a drag that ends on a block selects nothing', () => {
  const engine = tapping((engine, { listeners }, { point: [x, y] }) => {
    tap(listeners, [x - 40, y], [x, y]);
  });

  assert.equal(engine.state.selection, undefined);
});

test('a tap on a faint block leaves the selection as it was', () => {
  let picked;
  const { engine } = moving((engine, { listeners, matrices }, clock) => {
    const { cell } = overABlock(engine, faceSlice(engine, clock, matrices, 'metric'));
    picked = refOf(cell);
    engine.setView({ mode: 'slice', axis: 'metric', id: engine.cube.sliceable.metric[0] });
    clock.run(8000);
    clock.run(8450);
    engine.select(picked);
    const matrix = matrices.at(-1);
    const seen = engine.cube.cells
      .filter((each) => each.look.shape === 'block')
      .map((each) => {
        const [x, y, z] = each.at.map((c) => c / 20);
        const [cx, cy, , cw] = [0, 1, 2, 3].map((row) => matrix[row] * x + matrix[4 + row] * y + matrix[8 + row] * z + matrix[12 + row]);
        return { each, w: cw, point: [Math.round(((cx / cw + 1) / 2) * 640), Math.round(((1 - cy / cw) / 2) * 480)] };
      })
      .sort((a, b) => a.w - b.w);
    const nearest = seen[0];
    assert.ok(nearest.each.dimmed, 'the block nearest the camera is faint');
    tap(listeners, nearest.point);
  });

  assert.deepEqual(engine.state.selection, picked);
});

test('a press the wheel zooms during is not a tap', () => {
  let picked;
  const engine = tapping((engine, { listeners }, { cell, point: [x, y] }) => {
    picked = refOf(cell);
    engine.select(picked);
    // With shift held the press drags nothing, so the wheel still zooms.
    const event = (buttons) => ({ pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons, shiftKey: true, clientX: x, clientY: y, offsetX: x, offsetY: y, preventDefault: () => {} });
    listeners.get('pointerdown').listener(event(1));
    wheel(listeners, 600);
    listeners.get('pointerup').listener(event(0));
  });

  assert.deepEqual(engine.state.selection, picked);
});

test('a press the cubes start moving under before it is let go is not a tap', () => {
  let picked;
  const engine = tapping((engine, { listeners }, { cell, point: [x, y] }) => {
    picked = refOf(cell);
    engine.select(picked);
    const event = (buttons) => ({ pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons, clientX: x, clientY: y, offsetX: x, offsetY: y, preventDefault: () => {} });
    listeners.get('pointerdown').listener(event(1));
    engine.setView({ mode: 'full' });
    listeners.get('pointerup').listener(event(0));
  });

  assert.deepEqual(engine.state.selection, picked);
});

test('a tap in the padding, outside the drawn content, leaves the selection as it was', () => {
  let picked;
  const { engine } = moving(
    (engine, { listeners, matrices }, clock) => {
      const { cell, point } = overABlock(engine, faceSlice(engine, clock, matrices, 'metric'));
      picked = refOf(cell);
      engine.select(picked);
      tap(listeners, [50, point[1]]);
    },
    { getComputedStyle: () => ({ getPropertyValue: (name) => (/padding-(left|right)/.test(name) ? '100px' : '0px') }) },
  );

  assert.deepEqual(engine.state.selection, picked);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initSync, createEngine, createMatrix } from '@gzupark/matrix-engine-rust';
import { dataset } from './support.mjs';

initSync({ module: await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust/matrix_wasm_bg.wasm'))) });

const data = await dataset('data');
const date = '2026-01-01';

test('an engine keeps the date it was made with', () => {
  assert.equal(createEngine(createMatrix(data), { date }).state.date, date);
});

test('an engine puts in the default accounts of the query', () => {
  const engine = createEngine(createMatrix(data), { date });

  assert.deepEqual(engine.state.accounts, createEngine(createMatrix(data), { date }).cube.accounts);
  assert.ok(engine.state.accounts.length > 0);
});

const taxonomyAccounts = data.taxonomy.accounts.map((account) => account.id);

/** The name and problems of what `run` throws. */
function thrown(run) {
  try {
    run();
  } catch (error) {
    return { name: error.name, problems: error.problems.map(({ message, ...fields }) => fields) };
  }
  assert.fail('nothing was thrown');
}

test('putting in accounts keeps them in taxonomy order once each', () => {
  const engine = createEngine(createMatrix(data), { date });
  const [first, second] = taxonomyAccounts;

  engine.setAccounts([second, first, second]);

  assert.deepEqual(engine.state.accounts, [first, second]);
});

test('an account the taxonomy lacks is a QueryError and changes nothing', () => {
  const engine = createEngine(createMatrix(data), { date });
  const before = engine.state;

  assert.deepEqual(thrown(() => engine.setAccounts(['nowhere'])), {
    name: 'QueryError',
    problems: [{ code: 'unknown_id', kind: 'account', id: 'nowhere' }],
  });
  assert.deepEqual(engine.state, before);
});

test('accounts that are not a list of strings are an invalid argument', () => {
  const engine = createEngine(createMatrix(data), { date });

  for (const given of ['general', [1], undefined, null]) {
    assert.deepEqual(thrown(() => engine.setAccounts(given)), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'accounts', expected: 'string[]' }],
    });
  }
});

test('an engine cannot be made for a date that is not a day or options of the wrong shape', () => {
  const matrix = createMatrix(data);

  assert.deepEqual(thrown(() => createEngine(matrix, { date: '2026-02-30' })).problems, [{ code: 'invalid_date', key: 'date', date: '2026-02-30' }]);
  assert.deepEqual(thrown(() => createEngine(matrix, { date: 20260101 })).problems, [{ code: 'invalid_argument', key: 'date', expected: 'string' }]);
  assert.deepEqual(thrown(() => createEngine(matrix)).problems, [{ code: 'invalid_argument', key: 'options', expected: 'object' }]);
});

test('the state is a new object on every read', () => {
  const engine = createEngine(createMatrix(data), { date });
  const read = engine.state;

  read.accounts.length = 0;

  assert.notEqual(engine.state, read);
  assert.ok(engine.state.accounts.length > 0);
});

test('a listener is told the new state after a change', () => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => told.push(state.accounts));

  engine.setAccounts([taxonomyAccounts[0]]);

  assert.deepEqual(told, [[taxonomyAccounts[0]]]);
});

test('putting in the same accounts or failing tells no listener', () => {
  const engine = createEngine(createMatrix(data), { date });
  let told = 0;
  engine.subscribe(() => {
    told += 1;
  });

  engine.setAccounts(engine.state.accounts);
  assert.throws(() => engine.setAccounts(['nowhere']));

  assert.equal(told, 0);
});

test('a stopped listener is told nothing, and stopping twice does nothing more', () => {
  const engine = createEngine(createMatrix(data), { date });
  let told = 0;
  const stop = engine.subscribe(() => {
    told += 1;
  });

  stop();
  stop();
  engine.setAccounts([taxonomyAccounts[0]]);

  assert.equal(told, 0);
});

test('a listener that throws is reported and leaves the state and the other listeners alone', (context) => {
  const engine = createEngine(createMatrix(data), { date });
  const reported = [];
  const before = Object.getOwnPropertyDescriptor(globalThis, 'reportError');
  globalThis.reportError = (error) => reported.push(error.message);
  context.after(() => (before ? Object.defineProperty(globalThis, 'reportError', before) : delete globalThis.reportError));
  const told = [];
  engine.subscribe(() => {
    throw new Error('listener failed');
  });
  engine.subscribe((state) => told.push(state.accounts));

  engine.setAccounts([taxonomyAccounts[0]]);

  assert.deepEqual(reported, ['listener failed']);
  assert.deepEqual(told, [[taxonomyAccounts[0]]]);
  assert.deepEqual(engine.state.accounts, [taxonomyAccounts[0]]);
});

test('a listener may change the engine again', () => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => {
    told.push(state.accounts);
    if (state.accounts.length === 1) engine.setAccounts(taxonomyAccounts.slice(0, 2));
  });

  engine.setAccounts([taxonomyAccounts[0]]);

  assert.deepEqual(told, [[taxonomyAccounts[0]], taxonomyAccounts.slice(0, 2)]);
  assert.deepEqual(engine.state.accounts, taxonomyAccounts.slice(0, 2));
});

test('a listener that is not a function is an invalid argument', () => {
  const engine = createEngine(createMatrix(data), { date });

  assert.deepEqual(thrown(() => engine.subscribe('later')), {
    name: 'QueryError',
    problems: [{ code: 'invalid_argument', key: 'listener', expected: 'function' }],
  });
});

const disposed = { name: 'QueryError', problems: [{ code: 'disposed' }] };

test('a new engine does not rotate by itself', () => {
  const engine = createEngine(createMatrix(data), { date });

  assert.equal(engine.state.autoRotate, false);
});

test('turning auto rotate on keeps it in the state and tells a listener once', () => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => told.push(state.autoRotate));

  engine.setAutoRotate(true);
  engine.setAutoRotate(true);

  assert.equal(engine.state.autoRotate, true);
  assert.deepEqual(told, [true]);
});

test('auto rotate that is not a boolean is an invalid argument', () => {
  const engine = createEngine(createMatrix(data), { date });

  for (const given of ['yes', 1, undefined, null]) {
    assert.deepEqual(thrown(() => engine.setAutoRotate(given)), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'on', expected: 'boolean' }],
    });
  }
});

test('a new engine locks turning the head-on view', () => {
  const engine = createEngine(createMatrix(data), { date });

  assert.equal(engine.state.frontLocked, true);
});

test('unlocking the head-on view keeps it in the state and tells a listener once', () => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => told.push(state.frontLocked));

  engine.setFrontLocked(false);
  engine.setFrontLocked(false);

  assert.equal(engine.state.frontLocked, false);
  assert.deepEqual(told, [false]);
});

test('a lock that is not a boolean is an invalid argument', () => {
  const engine = createEngine(createMatrix(data), { date });

  for (const given of ['yes', 1, undefined, null]) {
    assert.deepEqual(thrown(() => engine.setFrontLocked(given)), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'on', expected: 'boolean' }],
    });
  }
});

test('every call on a disposed engine is a QueryError', () => {
  const engine = createEngine(createMatrix(data), { date });

  engine.dispose();

  assert.deepEqual(thrown(() => engine.state), disposed);
  assert.deepEqual(thrown(() => engine.setAccounts([taxonomyAccounts[0]])), disposed);
  assert.deepEqual(thrown(() => engine.setFrontLocked(false)), disposed);
  assert.deepEqual(thrown(() => engine.subscribe(() => {})), disposed);
  assert.deepEqual(thrown(() => engine.setAutoRotate(true)), disposed);
});

test('disposing again does nothing more', () => {
  const engine = createEngine(createMatrix(data), { date });

  engine.dispose();

  assert.doesNotThrow(() => engine.dispose());
});

test('a listener that disposes the engine leaves the later listeners untold', () => {
  const engine = createEngine(createMatrix(data), { date });
  let later = 0;
  engine.subscribe(() => engine.dispose());
  engine.subscribe(() => {
    later += 1;
  });

  engine.setAccounts([taxonomyAccounts[0]]);

  assert.equal(later, 0);
});

test('the cube shows the accounts of the state', () => {
  const engine = createEngine(createMatrix(data), { date });

  assert.deepEqual(engine.cube.accounts, engine.state.accounts);
});

test('every cell of the cube has its coordinates, place, and look', () => {
  const { cube } = createEngine(createMatrix(data), { date });

  assert.ok(cube.cells.length > 0);
  for (const cell of cube.cells) {
    assert.ok(cube.accounts.includes(cell.account));
    assert.equal(typeof cell.metric, 'string');
    assert.ok(cell.at.length === 3 && cell.at.every(Number.isInteger));
    assert.ok(cell.look.shape === 'empty' || (cell.look.shape === 'block' && typeof cell.look.tone === 'string'));
    assert.equal(cell.dimmed, false);
  }
});

test('the cube lists what can be sliced, per axis', () => {
  const { cube } = createEngine(createMatrix(data), { date });

  assert.deepEqual(Object.keys(cube.sliceable), ['account', 'product', 'metric']);
});

test('a framed cube has the three axes', () => {
  const { cube } = createEngine(createMatrix(data), { date });

  assert.ok(cube.frame);
  assert.deepEqual(cube.axes, ['account', 'product', 'metric']);
});

test('the cube follows a change of accounts', () => {
  const engine = createEngine(createMatrix(data), { date });

  engine.setAccounts([taxonomyAccounts[0]]);

  assert.deepEqual(engine.cube.accounts, [taxonomyAccounts[0]]);
  assert.ok(engine.cube.cells.every((cell) => cell.account === taxonomyAccounts[0]));
});

test('reading the cube of a disposed engine is a QueryError', () => {
  const engine = createEngine(createMatrix(data), { date });

  engine.dispose();

  assert.deepEqual(thrown(() => engine.cube), disposed);
});

test('building the cube runs no inherited setter', (context) => {
  const engine = createEngine(createMatrix(data), { date });
  let called = false;
  Object.defineProperty(Object.prototype, 'sliceable', {
    configurable: true,
    set() {
      called = true;
      engine.setAccounts([taxonomyAccounts[0]]);
    },
  });
  context.after(() => delete Object.prototype.sliceable);

  const cube = engine.cube;
  delete Object.prototype.sliceable;

  assert.equal(called, false);
  assert.ok(Object.hasOwn(cube, 'sliceable'));
});

test('each listener is told with a state of its own', () => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => state.accounts.push('changed by a listener'));
  engine.subscribe((state) => told.push(state.accounts));

  engine.setAccounts([taxonomyAccounts[0]]);

  assert.deepEqual(told, [[taxonomyAccounts[0]]]);
});

test('changes made by a listener are told after the change being told, in order', () => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => {
    if (state.accounts.length === 1) engine.setAccounts(taxonomyAccounts.slice(0, 2));
  });
  engine.subscribe((state) => told.push(state.accounts));

  engine.setAccounts([taxonomyAccounts[0]]);

  assert.deepEqual(told, [[taxonomyAccounts[0]], taxonomyAccounts.slice(0, 2)]);
});

test('stopping a listener of a disposed engine does nothing', () => {
  const engine = createEngine(createMatrix(data), { date });
  const stop = engine.subscribe(() => {});

  engine.dispose();

  assert.doesNotThrow(stop);
});

test('a listener added or stopped while listeners are told counts from the next change', () => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  let stopB;
  engine.subscribe(() => {
    told.push('A');
    if (stopB) {
      stopB();
      stopB = undefined;
      engine.subscribe(() => told.push('C'));
    }
  });
  stopB = engine.subscribe(() => told.push('B'));

  engine.setAccounts([taxonomyAccounts[0]]);
  told.push('|');
  engine.setAccounts(taxonomyAccounts.slice(0, 2));

  assert.deepEqual(told, ['A', 'B', '|', 'A', 'C']);
});

test('a listener that throws where there is no reportError goes to console.error', (context) => {
  const engine = createEngine(createMatrix(data), { date });
  assert.equal(globalThis.reportError, undefined);
  const logged = [];
  context.mock.method(console, 'error', (error) => logged.push(error.message));
  engine.subscribe(() => {
    throw new Error('listener failed');
  });

  engine.setAccounts([taxonomyAccounts[0]]);

  assert.deepEqual(logged, ['listener failed']);
});

/** Defines an inherited `code` setter that runs `call` once while an error is built, and gives what that call threw. */
function callOnErrorCode(context, call) {
  let read = false;
  let caught;
  Object.defineProperty(Object.prototype, 'code', {
    configurable: true,
    set() {
      if (read) return;
      read = true;
      try {
        call();
      } catch (error) {
        caught = error;
      }
    },
  });
  context.after(() => delete Object.prototype.code);
  return () => ({ read, caught: caught && caught.name });
}

test('building the error of a failed change runs no inherited setter', (context) => {
  const engine = createEngine(createMatrix(data), { date });
  const reading = callOnErrorCode(context, () => engine.state);

  const error = thrown(() => engine.setAccounts(['nowhere']));
  delete Object.prototype.code;

  assert.deepEqual(reading(), { read: false, caught: undefined });
  assert.equal(error.problems[0].code, 'unknown_id');
});

test('building the error of a call on a disposed engine runs no inherited setter', (context) => {
  const engine = createEngine(createMatrix(data), { date });
  engine.dispose();
  const reading = callOnErrorCode(context, () => engine.setAccounts([taxonomyAccounts[0]]));

  const error = thrown(() => engine.state);
  delete Object.prototype.code;

  assert.deepEqual(reading(), { read: false, caught: undefined });
  assert.equal(error.problems[0].code, 'disposed');
});

test('building a listener\'s state runs no inherited setter', (context) => {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => told.push(state.accounts));
  let called = false;
  Object.defineProperty(Object.prototype, 'date', {
    configurable: true,
    set() {
      called = true;
      throw new Error('setter failed');
    },
  });
  context.after(() => delete Object.prototype.date);

  engine.setAccounts([taxonomyAccounts[0]]);
  delete Object.prototype.date;

  assert.equal(called, false);
  assert.deepEqual(told, [[taxonomyAccounts[0]]]);
});

test('a disposed engine says so before it reads the arguments of a call', () => {
  const engine = createEngine(createMatrix(data), { date });

  engine.dispose();

  assert.deepEqual(thrown(() => engine.setAccounts('general')), disposed);
  assert.deepEqual(thrown(() => engine.setView({ mode: 'side' })), disposed);
  assert.deepEqual(thrown(() => engine.select({ account: 1 })), disposed);
  assert.deepEqual(thrown(() => engine.slice({ situation: 'nope' })), disposed);
  assert.deepEqual(thrown(() => engine.subscribe('not a function')), disposed);
});

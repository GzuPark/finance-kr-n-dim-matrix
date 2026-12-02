import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initSync, createEngine, createMatrix } from '@gzupark/matrix-engine-rust';
import { dataset } from './support.mjs';

initSync({ module: await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust/matrix_wasm_bg.wasm'))) });

const data = await dataset('data');
/** The fixed data, with a metric whose values depend on the situation. */
const contract = await dataset('tests/contract/data');
const date = '2026-01-01';

/** An engine of the repository's data and the states it told, in order. */
function watched() {
  const engine = createEngine(createMatrix(data), { date });
  const told = [];
  engine.subscribe((state) => told.push(state));
  return { engine, told };
}

/** The name and problems of what `run` throws, without the messages. */
function thrown(run) {
  try {
    run();
  } catch (error) {
    return { name: error.name, problems: error.problems.map(({ message, ...fields }) => fields) };
  }
  assert.fail('nothing was thrown');
}

/** The first account of the cube, as a slice. */
function firstAccount(engine) {
  return { axis: 'account', id: engine.cube.sliceable.account[0] };
}

test('a new engine looks at the whole cube', () => {
  const { engine } = watched();

  assert.deepEqual(engine.state.view, { mode: 'full' });
});

test('looking at a slice keeps it in the state and tells it once', () => {
  const { engine, told } = watched();
  const view = { mode: 'slice', ...firstAccount(engine) };

  engine.setView(view);

  assert.deepEqual(engine.state.view, view);
  assert.deepEqual(
    told.map((state) => state.view),
    [view],
  );
});

test('looking at a slice pulls it out of the cube', () => {
  const { engine } = watched();

  engine.setView({ mode: 'slice', ...firstAccount(engine) });

  assert.ok(engine.cube.cells.some((cell) => cell.dimmed));
});

test('looking at a slice head on shows its front', () => {
  const { engine } = watched();

  engine.setView({ mode: 'front', ...firstAccount(engine) });

  assert.notEqual(engine.cube.focus, undefined);
});

test('looking again at the same view tells nothing', () => {
  const { engine, told } = watched();
  const view = { mode: 'front', ...firstAccount(engine) };
  engine.setView(view);

  engine.setView({ ...view });

  assert.equal(told.length, 1);
});

test('a slice the cube lacks is a QueryError and changes nothing', () => {
  const { engine, told } = watched();
  const before = engine.state;

  assert.deepEqual(
    thrown(() => engine.setView({ mode: 'slice', axis: 'metric', id: 'nowhere' })),
    {
      name: 'QueryError',
      problems: [{ code: 'not_in_cube', axis: 'metric', id: 'nowhere' }],
    },
  );
  assert.deepEqual(engine.state, before);
  assert.equal(told.length, 0);
});

test('a view of the wrong shape is an invalid argument', () => {
  const { engine } = watched();

  for (const given of [
    undefined,
    'full',
    { mode: 'side' },
    { mode: 'slice', axis: 'row', id: 'x' },
    { mode: 'front', axis: 'account' },
    { mode: 'full', axis: 'account', id: 'x' },
    { mode: 'full', id: 'x' },
  ]) {
    assert.deepEqual(thrown(() => engine.setView(given)), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'view', expected: 'CubeView' }],
    });
  }
});

test('going back steps from the front to its slice and then to the whole cube', () => {
  const { engine, told } = watched();
  const slice = firstAccount(engine);
  engine.setView({ mode: 'front', ...slice });

  engine.back();
  engine.back();

  assert.deepEqual(
    told.map((state) => state.view),
    [{ mode: 'front', ...slice }, { mode: 'slice', ...slice }, { mode: 'full' }],
  );
});

test('going back from the whole cube tells nothing', () => {
  const { engine, told } = watched();

  engine.back();

  assert.equal(told.length, 0);
});

test('taking out the account of the slice looks at the whole cube in one change', () => {
  const { engine, told } = watched();
  const slice = firstAccount(engine);
  engine.setView({ mode: 'slice', ...slice });

  engine.setAccounts(engine.state.accounts.filter((account) => account !== slice.id));

  assert.equal(told.length, 2);
  assert.deepEqual(told[1].view, { mode: 'full' });
  assert.ok(!told[1].accounts.includes(slice.id));
});

test('the whole cube has no slice values', () => {
  const { engine } = watched();

  assert.equal(engine.slice(), undefined);
});

test('a slice gives the values of its tables', () => {
  const { engine } = watched();
  const slice = firstAccount(engine);
  engine.setView({ mode: 'front', ...slice });

  const values = engine.slice();

  assert.equal(values.axis, slice.axis);
  assert.equal(values.id, slice.id);
  assert.ok(values.combination.cells.length > 0);
  assert.ok(Array.isArray(values.footnotes));
});

test('the slice values are read in the chosen situation', () => {
  const engine = createEngine(createMatrix(contract), { date });
  engine.setView({ mode: 'slice', axis: 'metric', id: 'sample_situation' });

  const chosen = engine.slice({ situation: 'pension_over_threshold_separate' });

  assert.notDeepEqual(chosen, engine.slice());
});

test('a situation a screen cannot offer is an invalid argument', () => {
  const { engine } = watched();
  engine.setView({ mode: 'slice', ...firstAccount(engine) });

  for (const situation of ['non_annuity_withdrawal', 1]) {
    assert.deepEqual(thrown(() => engine.slice({ situation })), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'situation', expected: 'SelectableSituation' }],
    });
  }
});

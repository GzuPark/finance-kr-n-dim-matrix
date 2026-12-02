import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initSync, createEngine, createMatrix } from '@gzupark/matrix-engine-rust';
import { dataset } from './support.mjs';

initSync({ module: await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust/matrix_wasm_bg.wasm'))) });

const data = await dataset('tests/contract/data');
const date = '2026-01-01';

/** An engine of the fixed data and the states it told, in order. */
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

/** The coordinates of a cell of the model. */
const refOf = ({ account, product, metric }) => ({ account, ...(product !== undefined && { product }), metric });

/** The coordinates of the cells the model marks selected. */
const selected = (engine) => engine.cube.cells.filter((cell) => cell.selected).map(refOf);

test('a new engine has no selection', () => {
  const { engine } = watched();

  assert.equal(engine.state.selection, undefined);
  assert.deepEqual(selected(engine), []);
});

test('selecting a cell keeps it in the state, marks it, and tells it once', () => {
  const { engine, told } = watched();
  const cell = refOf(engine.cube.cells[0]);

  engine.select(cell);

  assert.deepEqual(engine.state.selection, cell);
  assert.deepEqual(selected(engine), [cell]);
  assert.deepEqual(
    told.map((state) => state.selection),
    [cell],
  );
});

test('selecting the same cell again tells nothing', () => {
  const { engine, told } = watched();
  const cell = refOf(engine.cube.cells[0]);
  engine.select(cell);

  engine.select({ ...cell });

  assert.equal(told.length, 1);
});

test('selecting undefined clears the selection', () => {
  const { engine, told } = watched();
  engine.select(refOf(engine.cube.cells[0]));

  engine.select(undefined);

  assert.equal(engine.state.selection, undefined);
  assert.deepEqual(selected(engine), []);
  assert.equal(told.length, 2);
});

test('selecting null clears the selection too', () => {
  const { engine, told } = watched();
  engine.select(refOf(engine.cube.cells[0]));

  engine.select(null);

  assert.equal(engine.state.selection, undefined);
  assert.equal(told.length, 2);
});

test('a cell that cannot be selected is a QueryError and changes nothing', () => {
  const { engine, told } = watched();
  const before = engine.state;

  assert.deepEqual(thrown(() => engine.select({ account: 'general', metric: 'nowhere' })), {
    name: 'QueryError',
    problems: [{ code: 'not_selectable', account: 'general', metric: 'nowhere' }],
  });
  assert.deepEqual(engine.state, before);
  assert.equal(told.length, 0);
});

test('a cell of the wrong shape is an invalid argument', () => {
  const { engine } = watched();

  for (const given of ['general', { account: 'general' }, { account: 'general', product: 1, metric: 'm' }]) {
    assert.deepEqual(thrown(() => engine.select(given)), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'cell', expected: 'CellRef' }],
    });
  }
});

test('taking out the account of the selection clears it in one change', () => {
  const { engine, told } = watched();
  const cell = refOf(engine.cube.cells[0]);
  engine.select(cell);

  engine.setAccounts(engine.state.accounts.filter((account) => account !== cell.account));

  assert.equal(told.length, 2);
  assert.equal(told[1].selection, undefined);
  assert.ok(!told[1].accounts.includes(cell.account));
});

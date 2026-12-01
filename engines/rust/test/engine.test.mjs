import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initSync, Engine, Matrix } from '@gzupark/matrix-engine-rust';
import { dataset } from './support.mjs';

initSync({ module: await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust/matrix_wasm_bg.wasm'))) });

const data = await dataset('data');
const date = '2026-01-01';

test('an engine keeps the date it was made with and puts in the default accounts', () => {
  const engine = new Engine(new Matrix(data), { date });

  assert.equal(engine.state.date, date);
  assert.ok(Array.isArray(engine.state.accounts) && engine.state.accounts.length > 0);
});

const taxonomyAccounts = JSON.parse(data.taxonomy).accounts.map((account) => account.id);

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
  const engine = new Engine(new Matrix(data), { date });
  const [first, second] = taxonomyAccounts;

  engine.setAccounts([second, first, second]);

  assert.deepEqual(engine.state.accounts, [first, second]);
});

test('an account the taxonomy lacks is a QueryError and changes nothing', () => {
  const engine = new Engine(new Matrix(data), { date });
  const before = engine.state;

  assert.deepEqual(thrown(() => engine.setAccounts(['nowhere'])), {
    name: 'QueryError',
    problems: [{ code: 'unknown_id', kind: 'account', id: 'nowhere' }],
  });
  assert.deepEqual(engine.state, before);
});

test('accounts that are not a list of strings are an invalid argument', () => {
  const engine = new Engine(new Matrix(data), { date });

  for (const given of ['general', [1], undefined, null]) {
    assert.deepEqual(thrown(() => engine.setAccounts(given)), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'accounts', expected: 'string[]' }],
    });
  }
});

test('an engine cannot be made for a date that is not a day or options of the wrong shape', () => {
  const matrix = new Matrix(data);

  assert.deepEqual(thrown(() => new Engine(matrix, { date: '2026-02-30' })).problems, [{ code: 'invalid_date', key: 'date', date: '2026-02-30' }]);
  assert.deepEqual(thrown(() => new Engine(matrix, { date: 20260101 })).problems, [{ code: 'invalid_argument', key: 'date', expected: 'string' }]);
  assert.deepEqual(thrown(() => new Engine(matrix)).problems, [{ code: 'invalid_argument', key: 'options', expected: 'object' }]);
});

test('the state is a new object on every read', () => {
  const engine = new Engine(new Matrix(data), { date });
  const read = engine.state;

  read.accounts.length = 0;

  assert.notEqual(engine.state, read);
  assert.ok(engine.state.accounts.length > 0);
});

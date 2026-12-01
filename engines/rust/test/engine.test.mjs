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

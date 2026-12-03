import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dirty, itemNames, options, powerSource, resultIn } from '../../tools/benchmark/cli.mjs';

test('the result is the line after the marker on the browser console, among the lines around it', () => {
  const console = ['[ego-browser] connected', 'BENCHMARK [{"engine":"rust","values":{"ms":1}}]', '[ego-browser:notice] done', ''].join('\n');

  assert.deepEqual(resultIn(console), [{ engine: 'rust', values: { ms: 1 } }]);
});

test('a console without the result says so', () => {
  assert.throws(() => resultIn('Error: page crashed\n'), /no result/);
});

test('the items are the modules in the items folder', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'benchmark-items-'));
  for (const name of ['overhead.mjs', 'loading.mjs', 'notes.txt']) await writeFile(join(dir, name), '');

  assert.deepEqual(await itemNames(dir), ['loading', 'overhead']);
});

test('the command takes one known item and a trial count only when told one', () => {
  assert.deepEqual(options(['overhead'], ['overhead']), { name: 'overhead', trials: undefined });
  assert.deepEqual(options(['overhead', '--trials', '3'], ['overhead']), { name: 'overhead', trials: 3 });
});

test('an unknown item or a trial count that is not a whole number of at least one is refused', () => {
  assert.throws(() => options(['loading'], ['overhead']), /overhead/);
  assert.throws(() => options([], ['overhead']), /overhead/);
  for (const trials of ['0', '2.5', 'many']) assert.throws(() => options(['overhead', '--trials', trials], ['overhead']), /--trials/);
});

test('raw data an earlier run left uncommitted does not make the tree dirty', () => {
  assert.equal(dirty('?? docs/benchmark/raw/overhead-2026-12-03.json\n'), false);
  assert.equal(dirty(''), false);
});

test('a change to the code or to committed raw data makes the tree dirty', () => {
  assert.equal(dirty(' M tools/benchmark/run.mjs\n'), true);
  assert.equal(dirty('?? tools/benchmark/items/loading.mjs\n'), true);
  assert.equal(dirty(' M docs/benchmark/raw/overhead-2026-12-03.json\n'), true);
  assert.equal(dirty(' D docs/benchmark/raw/overhead-2026-12-03.json\n'), true);
});

test('the power source is the one pmset names', () => {
  assert.equal(powerSource("Now drawing from 'AC Power'\n -InternalBattery-0 100%; charged"), 'AC Power');
  assert.equal(powerSource("Now drawing from 'UPS Power'\n"), 'UPS Power');
  assert.equal(powerSource("Now drawing from 'Battery Power'\n"), 'Battery Power');
});

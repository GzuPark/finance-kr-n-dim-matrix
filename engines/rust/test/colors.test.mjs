import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initSync, colors } from '@gzupark/matrix-engine-rust';
import * as query from '@gzupark/matrix-engine-rust/query';

initSync({ module: await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust/matrix_wasm_bg.wasm'))) });

test('colors gives a hex colour for every tone and the selected outline', () => {
  const { tones, selected } = colors('light');

  assert.deepEqual(Object.keys(tones).sort(), ['allowed', 'deferred', 'exempt', 'pending', 'value']);
  for (const colour of [...Object.values(tones), selected]) assert.match(colour, /^#[0-9a-f]{6}$/);
});

test('colors without a theme is the dark theme', () => {
  assert.deepEqual(colors(), colors('dark'));
  assert.deepEqual(colors(null), colors('dark'));
});

test('a theme that is not one of its names is an invalid argument', () => {
  assert.deepEqual(thrown(() => colors('blue')), {
    name: 'QueryError',
    problems: [{ code: 'invalid_argument', key: 'theme', expected: 'Theme' }],
  });
});

test('the query entry has no colors', () => {
  assert.equal(query.colors, undefined);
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

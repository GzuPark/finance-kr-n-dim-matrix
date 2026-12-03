import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { BLOCKS, bootstrapDiff, fillResults, median, quantile, rawIn } from '../../tools/benchmark/results.mjs';

test('the median of an odd count is the middle value, and of an even count the mean of the two middle values', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test('a quartile lies between the sorted values around its position', () => {
  assert.equal(quantile([4, 1, 3, 2], 0.25), 1.75);
  assert.equal(quantile([4, 1, 3, 2], 0.75), 3.25);
});

const around = (centre) => Array.from({ length: 20 }, (_, i) => centre + (i % 5) - 2);

test('the difference of two medians carries a bootstrap interval that holds a clear shift and leaves out zero', () => {
  const { diff, low, high } = bootstrapDiff(around(10), around(20));

  assert.equal(diff, 10);
  assert.ok(low > 0 && low <= 10 && high >= 10, `[${low}, ${high}]`);
});

test('the bootstrap interval of two samples alike holds zero', () => {
  const { low, high } = bootstrapDiff(around(10), around(10));

  assert.ok(low <= 0 && high >= 0, `[${low}, ${high}]`);
});

test('the bootstrap interval is the same every time, so the results document can be checked', () => {
  assert.deepEqual(bootstrapDiff(around(10), around(12)), bootstrapDiff(around(10), around(12)));
});

const run = (engine, condition, values, trial = 1) => ({ engine, trial, condition, values });

test('a marked block is filled from the raw files it names, and the text around it is kept', () => {
  const raws = {
    'dev-a.json': { env: {}, conditions: {}, runs: [] },
  };
  const blocks = { names: (files) => ({ head: ['파일'], rows: files.map(({ file }) => [file]) }) };
  const doc = '머리\n\n<!-- results:names dev-a.json -->\n옛 표\n<!-- /results -->\n\n꼬리\n';

  assert.equal(fillResults(doc, (file) => raws[file], blocks), '머리\n\n<!-- results:names dev-a.json -->\n| 파일 |\n|---|\n| dev-a.json |\n<!-- /results -->\n\n꼬리\n');
});

test('a block that names no known table is refused', () => {
  assert.throws(() => fillResults('<!-- results:nothing a.json -->\n<!-- /results -->\n', () => ({}), {}), /nothing/);
});

test('a block that is never closed is refused', () => {
  assert.throws(() => fillResults('<!-- results:names a.json -->\n표\n', () => ({}), { names: () => ({ head: [], rows: [] }) }), /closed/);
});

test('the time beyond the movement starts at the handler for TypeScript and at the first frame for Rust', () => {
  const raw = {
    env: {},
    conditions: { slice: {} },
    runs: [
      run('typescript', 'slice', { start: 0, inHandler: 10, firstFrame: 30, firstFrameTime: -3, end: 458, tip: null }),
      run('rust', 'slice', { start: 0, inHandler: 3, firstFrame: 7, firstFrameTime: 5, end: 457, tip: null }),
    ],
  };

  const { rows } = BLOCKS.beyondMotion([{ file: 'interaction-a.json', raw }]);

  assert.deepEqual(rows, [['단면 고르기', 'interaction-a.json', '8.0 [8.0–8.0]', '2.0 [2.0–2.0]']]);
});

test('every table in RESULTS.md is the one its raw files give', async () => {
  const doc = await readFile(new URL('../../docs/benchmark/RESULTS.md', import.meta.url), 'utf8');
  const raws = await rawIn(new URL('../../docs/benchmark/raw/', import.meta.url));

  assert.equal(fillResults(doc, raws), doc);
});

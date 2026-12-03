import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { BLOCKS, bootstrapDiff, fillResults, median, quantile, rawIn } from '../../tools/benchmark/results.mjs';

test('the median of an odd count is the middle value', () => {
  assert.equal(median([3, 1, 2]), 2);
});

test('the median of an even count is the mean of the two middle values', () => {
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test('a quartile lies between the sorted values around its position', () => {
  assert.equal(quantile([4, 1, 3, 2], 0.25), 1.75);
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

const both = (condition, typescript, rust) => ({
  env: {},
  conditions: { [condition]: {} },
  runs: [
    ...typescript.map((values, i) => run('typescript', condition, values, i + 1)),
    ...rust.map((values, i) => run('rust', condition, values, i + 1)),
  ],
});
const loaded = (wasm, blocks = 100) => ({ downloaded: 1, wasm, context: 2, firstDraw: 3, blocks, resources: [] });

test('a loading value missing in some trials but not all is refused rather than counted as zero', () => {
  const raw = both('cold', [loaded(null), loaded(null)], [loaded(10), loaded(null)]);

  assert.throws(() => BLOCKS.loading([{ file: 'loading-a.json', raw }]), /wasm/);
});

const moved = (firstFrameTime) => ({ start: 0, inHandler: 3, firstFrame: 7, firstFrameTime, end: 457, tip: null });

test('a Rust run without its first frame time is refused rather than measured from the event', () => {
  const raw = both('slice', [moved(-3)], [moved(null)]);

  assert.throws(() => BLOCKS.beyondMotion([{ file: 'interaction-a.json', raw }]), /firstFrameTime/);
});

test('a raw file whose engines ran different trials is refused rather than paired out of step', () => {
  const frame = { median: 1, p95: 2, durations: [1], intervals: [null], draws: [8] };
  const raw = both('full', [frame], [frame, frame]);

  assert.throws(() => BLOCKS.renderDiff([{ file: 'render-a.json', raw }]), /trial/);
});

test('a marker the tool cannot read is refused rather than left unchecked', () => {
  const blocks = { names: () => ({ head: [], rows: [] }) };

  assert.throws(() => fillResults('<!-- results:names  a.json -->\n<!-- /results -->\n', () => ({}), blocks), /marker/);
  assert.throws(() => fillResults('<!-- results:names a.json -->\r\n<!-- /results -->\r\n', () => ({}), blocks), /marker/);
});

test('a block that is not closed before the next one opens is refused', () => {
  const blocks = { names: () => ({ head: [], rows: [] }) };
  const doc = '<!-- results:names a.json -->\n표\n<!-- results:names b.json -->\n표\n<!-- /results -->\n';

  assert.throws(() => fillResults(doc, () => ({}), blocks), /closed/);
});

test('a difference that rounds to zero is written without a sign', () => {
  const raw = both('cold', Array.from({ length: 5 }, () => loaded(null, 10)), Array.from({ length: 5 }, () => loaded(null, 9.96)));

  const [row] = BLOCKS.loadingDiff([{ file: 'loading-a.json', raw }]).rows;

  assert.equal(row.at(-1), '0.0 [0.0, 0.0]');
});

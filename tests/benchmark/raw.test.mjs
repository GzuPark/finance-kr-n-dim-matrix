import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BROWSER_ENV, pagesSeen, runOrder, writeRaw } from '../../tools/benchmark/raw.mjs';

const env = {
  commit: 'abc1234',
  tree: 'def5678',
  userAgent: 'Mozilla/5.0 Chrome/158.0.0.0',
  browser: 'Chrome/158.0.0.0',
  node: 'v26.14.0',
  device: 'Mac17,6',
  viewport: [1280, 800],
  dpr: 2,
  power: 'AC',
  crossOriginIsolated: true,
  trials: 1,
  measuredAt: '2026-12-03T10:00:00.000Z',
};
const raw = {
  env,
  conditions: { default: {} },
  runs: [
    { engine: 'typescript', trial: 1, condition: 'default', values: { ms: 1 } },
    { engine: 'rust', trial: 1, condition: 'default', values: { ms: 2 } },
  ],
};
const scratch = () => mkdtemp(join(tmpdir(), 'benchmark-raw-'));

test('the engines take turns within every trial of every condition', () => {
  assert.deepEqual(runOrder(['cold', 'warm'], ['typescript', 'rust'], 2), [
    { condition: 'cold', trial: 1, engine: 'typescript' },
    { condition: 'cold', trial: 1, engine: 'rust' },
    { condition: 'cold', trial: 2, engine: 'typescript' },
    { condition: 'cold', trial: 2, engine: 'rust' },
    { condition: 'warm', trial: 1, engine: 'typescript' },
    { condition: 'warm', trial: 1, engine: 'rust' },
    { condition: 'warm', trial: 2, engine: 'typescript' },
    { condition: 'warm', trial: 2, engine: 'rust' },
  ]);
});

test('raw data goes to a file named after the item and the day it was measured', async () => {
  const dir = await scratch();

  const written = await writeRaw(dir, 'loading', raw, BROWSER_ENV);

  assert.equal(written, join(dir, 'loading-2026-12-03.json'));
  assert.deepEqual(JSON.parse(await readFile(written, 'utf8')), raw);
});

test('measuring again on the same day leaves the earlier file and writes a new one', async () => {
  const dir = await scratch();

  await writeRaw(dir, 'loading', raw, BROWSER_ENV);
  await writeRaw(dir, 'loading', raw, BROWSER_ENV);
  await writeRaw(dir, 'loading', raw, BROWSER_ENV);

  assert.deepEqual((await readdir(dir)).sort(), ['loading-2026-12-03-2.json', 'loading-2026-12-03-3.json', 'loading-2026-12-03.json']);
});

test('raw data without an environment field is not written', async () => {
  const dir = await scratch();
  const { power, ...rest } = env;

  await assert.rejects(writeRaw(dir, 'loading', { ...raw, env: rest }, BROWSER_ENV), /env\.power/);
  assert.deepEqual(await readdir(dir), []);
});

test('a run without its engine, trial, condition, or values is not written', async () => {
  const dir = await scratch();
  const { values, ...rest } = raw.runs[0];

  await assert.rejects(writeRaw(dir, 'loading', { ...raw, runs: [rest] }, BROWSER_ENV), /runs\[0\]\.values/);
});

test('a run in a condition the raw data does not list is not written', async () => {
  const dir = await scratch();

  await assert.rejects(writeRaw(dir, 'loading', { ...raw, conditions: { warm: {} } }, BROWSER_ENV), /runs\[0\]\.condition/);
});

const window = { viewport: [1280, 800], dpr: 2 };
const seen = (engine, fields = {}, condition = 'default') => ({
  engine,
  condition,
  page: { userAgent: 'Mozilla/5.0 Chrome/158.0.0.0', browser: 'Chromium 158.0.7000.1', viewport: [1280, 800], dpr: 2, canvas: [2560, 1600], crossOriginIsolated: true, ...fields },
});

test('pages that agree give the browser, window, canvas, and isolation once for the head of the raw data', () => {
  assert.deepEqual(pagesSeen([seen('typescript'), seen('rust')], window), {
    userAgent: 'Mozilla/5.0 Chrome/158.0.0.0',
    browser: 'Chromium 158.0.7000.1',
    viewport: [1280, 800],
    dpr: 2,
    canvas: { default: [2560, 1600] },
    crossOriginIsolated: true,
  });
});

test('each condition may draw on a canvas of its own size, as long as both engines draw on the same one', () => {
  const runs = [seen('typescript'), seen('rust'), seen('typescript', { canvas: [1630, 1328] }, 'slice'), seen('rust', { canvas: [1630, 1328] }, 'slice')];

  assert.deepEqual(pagesSeen(runs, window).canvas, { default: [2560, 1600], slice: [1630, 1328] });
});

test('engines that drew on canvases of different sizes are not compared, and the error names the condition', () => {
  assert.throws(() => pagesSeen([seen('typescript'), seen('rust', { canvas: [1280, 800] })], window), /canvas in default/);
});

test('a page that was not isolated across origins is not measured', () => {
  assert.throws(() => pagesSeen([seen('typescript', { crossOriginIsolated: false }), seen('rust')], window), /crossOriginIsolated/);
});

test('a page whose window is not the one set is not measured', () => {
  assert.throws(() => pagesSeen([seen('typescript'), seen('rust', { dpr: 1 })], window), /dpr/);
  assert.throws(() => pagesSeen([seen('typescript', { viewport: [1650, 954] }), seen('rust')], window), /viewport/);
});

test('raw data of files, not pages, needs only the environment fields it names', async () => {
  const dir = await scratch();
  const fileEnv = { commit: 'abc1234', node: 'v26.14.0', trials: 1, measuredAt: '2026-12-03T10:00:00.000Z' };

  const written = await writeRaw(dir, 'size', { ...raw, env: fileEnv }, Object.keys(fileEnv));

  assert.equal(written, join(dir, 'size-2026-12-03.json'));
  await assert.rejects(writeRaw(dir, 'size', { ...raw, env: { node: 'v26.14.0' } }, Object.keys(fileEnv)), /env\.commit/);
});

test('the browser environment names the tree that was measured', () => {
  assert.ok(BROWSER_ENV.includes('tree'));
});

test('a list of numbers takes one line of the file, so hundreds of frame times stay readable and small', async () => {
  const dir = await scratch();
  const frames = { ...raw, runs: [{ ...raw.runs[0], values: { durations: [0.5, 1.25, null], draws: [21, 21, 22], nested: [[1, 2]] } }] };

  const text = await readFile(await writeRaw(dir, 'render', frames, BROWSER_ENV), 'utf8');

  assert.match(text, /"durations": \[0\.5, 1\.25, null\]/);
  assert.match(text, /"draws": \[21, 21, 22\]/);
  assert.match(text, /"nested": \[\n\s+\[1, 2\]\n\s+\]/);
  assert.deepEqual(JSON.parse(text), frames);
});

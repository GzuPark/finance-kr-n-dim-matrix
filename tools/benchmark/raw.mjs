// Raw data, in the shape docs/benchmark/METHOD.md "원자료" gives.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** What METHOD.md "환경" asks the head of every raw file to say. */
export const BROWSER_ENV = ['commit', 'tree', 'userAgent', 'browser', 'node', 'device', 'viewport', 'dpr', 'power', 'crossOriginIsolated', 'trials', 'measuredAt'];
const RUN = ['engine', 'trial', 'condition', 'values'];

/** Every run to make, the engines taking turns within each trial. METHOD.md "반복과 통계". */
export const runOrder = (conditions, engines, trials) =>
  conditions.flatMap((condition) =>
    Array.from({ length: trials }, (_, index) => engines.map((engine) => ({ condition, trial: index + 1, engine }))).flat(),
  );

const NUMBER = String.raw`(?:-?\d[\d.eE+-]*|null)`;
// JSON.stringify breaks a line only between values, never inside a string, so a list that starts with a line break
// and holds only numbers is a list of the data.
const NUMBERS = new RegExp(String.raw`\[\n\s*(${NUMBER}(?:,\n\s*${NUMBER})*)\n\s*\]`, 'g');

/** `raw` as indented JSON, with each list of numbers on one line. */
const format = (raw) => JSON.stringify(raw, null, 2).replace(NUMBERS, (_, items) => `[${items.split(/,\n\s*/).join(', ')}]`);

const problems = ({ env, conditions, runs }, required) => [
  ...required.filter((key) => env?.[key] === undefined).map((key) => `env.${key}`),
  ...runs.flatMap((run, index) => [
    ...RUN.filter((key) => run[key] === undefined).map((key) => `runs[${index}].${key}`),
    ...(run.condition !== undefined && !Object.hasOwn(conditions, run.condition) ? [`runs[${index}].condition`] : []),
  ]),
];

/**
 * Writes `raw` to `<item>-<day>.json` in `dir`, the day the one it was measured on. A file already there stays, and
 * the new one takes the next free `-2`, `-3`, …: raw data is never edited, only measured again. `env` names the
 * environment fields the item must give; a page item gives `BROWSER_ENV`.
 */
export async function writeRaw(dir, item, raw, env) {
  const missing = problems(raw, env);
  if (missing.length > 0) throw new Error(`raw data lacks ${missing.join(', ')}`);
  await mkdir(dir, { recursive: true });
  const base = `${item}-${raw.env.measuredAt.slice(0, 10)}`;
  for (let copy = 1; ; copy += 1) {
    const path = join(dir, copy === 1 ? `${base}.json` : `${base}-${copy}.json`);
    try {
      await writeFile(path, `${format(raw)}\n`, { flag: 'wx' });
      return path;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

/**
 * What every page of `runs` showed, once, after checking what METHOD.md "측정 대상" and "재는 코드" ask: the window
 * and pixel ratio that were set, isolation across origins, and the same canvas size for both engines in each condition.
 */
export function pagesSeen(runs, { viewport, dpr }) {
  const same = (key, of = runs, where = '') => {
    const values = new Set(of.map((run) => JSON.stringify(run.page[key])));
    if (values.size !== 1) throw new Error(`the pages differ in ${key}${where}: ${[...values].join(', ')}`);
    return of[0].page[key];
  };
  const seen = Object.fromEntries(['userAgent', 'browser', 'viewport', 'dpr', 'crossOriginIsolated'].map((key) => [key, same(key)]));
  // A view can give the canvas less room, so the size has to agree only between the runs of one condition.
  seen.canvas = Object.fromEntries(Map.groupBy(runs, (run) => run.condition).entries().map(([condition, held]) => [condition, same('canvas', held, ` in ${condition}`)]));
  if (JSON.stringify(seen.viewport) !== JSON.stringify(viewport)) throw new Error(`the pages had the viewport ${seen.viewport}, not ${viewport}`);
  if (seen.dpr !== dpr) throw new Error(`the pages had the dpr ${seen.dpr}, not ${dpr}`);
  if (seen.crossOriginIsolated !== true) throw new Error('the pages were not crossOriginIsolated');
  return seen;
}

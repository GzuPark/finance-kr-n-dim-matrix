// What `pnpm benchmark` reads from its arguments, from git, from pmset, and from the browser console.
import { readdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';

export const MARKER = 'BENCHMARK ';
const RAW = 'docs/benchmark/raw/';

/** The result on the console of `ego-browser nodejs`: the line after `MARKER`, as JSON. */
export function resultIn(console) {
  const line = console.split('\n').find((text) => text.startsWith(MARKER));
  if (!line) throw new Error('the browser console has no result');
  return JSON.parse(line.slice(MARKER.length));
}

/** The items to measure: the modules in `dir`, by name. */
export const itemNames = async (dir) =>
  (await readdir(dir))
    .filter((name) => name.endsWith('.mjs'))
    .map((name) => name.slice(0, -'.mjs'.length))
    .sort();

/** The item and the trial count `args` ask for, the count `undefined` when they name none. */
export function options(args, items) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { trials: { type: 'string' } } });
  const [name] = positionals;
  if (!items.includes(name)) throw new Error(`name one item to measure: ${items.join(', ')}`);
  if (values.trials === undefined) return { name, trials: undefined };
  const trials = Number(values.trials);
  if (!/^\d+$/.test(values.trials) || trials < 1) throw new Error('--trials takes a whole number of at least 1');
  return { name, trials };
}

/**
 * Whether `git status --porcelain` shows a change to what is measured. A new raw file an earlier run left is not one;
 * a change to a committed raw file is.
 */
export const dirty = (status) =>
  status
    .split('\n')
    .filter(Boolean)
    .some((line) => !(line.startsWith('?? ') && line.slice(3).startsWith(RAW)));

/** The power source `pmset -g batt` names, such as `AC Power`. */
export const powerSource = (pmset) => pmset.match(/drawing from '([^']+)'/)?.[1] ?? 'unknown';

// `pnpm benchmark <item> [--trials N]`: builds both check pages, serves them, measures them in ego lite, and writes
// the raw data to docs/benchmark/raw/. METHOD.md "결정".
import { execFileSync, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { buildPages } from './build.mjs';
import { serve } from './serve.mjs';
import { pagesSeen, runOrder, writeRaw } from './raw.mjs';

const ITEMS = ['overhead'];
const ENGINES = ['typescript', 'rust'];
const WINDOW = { viewport: [1280, 800], dpr: 2 };
const QUERY = '?date=2026-01-01';
const root = new URL('../../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));
const sh = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim();

const { positionals, values: options } = parseArgs({ allowPositionals: true, options: { trials: { type: 'string', default: '20' } } });
const [name] = positionals;
if (!ITEMS.includes(name)) throw new Error(`name one item to measure: ${ITEMS.join(', ')}`);
const trials = Number(options.trials);
if (!Number.isInteger(trials) || trials < 1) throw new Error('--trials takes a whole number of at least 1');

const item = new URL(`items/${name}.mjs`, import.meta.url);
const { conditions } = await import(item);
const order = runOrder(Object.keys(conditions), ENGINES, trials);

const MARKER = 'BENCHMARK ';

/** The script `ego-browser nodejs` runs. It prints the result as one line after `MARKER`. */
const script = (config) => `
const { drive } = await import(${JSON.stringify(new URL('drive.mjs', import.meta.url).href)});
const runs = await drive(taskSpace, ${JSON.stringify(config)});
console.log(${JSON.stringify(MARKER)} + JSON.stringify(runs));
`;

/** Runs the script in ego lite. Its console goes to stderr; every line but the result is passed on. */
const inBrowser = (config) =>
  new Promise((resolve, reject) => {
    const child = spawn('ego-browser', ['nodejs'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    const take = (chunk) => (out += chunk);
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('error', reject);
    child.on('close', (code) => {
      const lines = out.split('\n');
      const result = lines.find((line) => line.startsWith(MARKER));
      process.stderr.write(lines.filter((line) => line !== result).join('\n'));
      if (code !== 0 || !result) reject(new Error(`ego-browser exited with ${code} and no result`));
      else resolve(JSON.parse(result.slice(MARKER.length)));
    });
    child.stdin.end(script(config));
  });

// Raw data written by an earlier run is not a change to what is measured.
const dirty = sh('git', '-C', path('./'), 'status', '--porcelain', '--', '.', ':!docs/benchmark/raw') !== '';
const env = {
  commit: `${sh('git', '-C', path('./'), 'rev-parse', '--short', 'HEAD')}${dirty ? '-dirty' : ''}`,
  node: process.version,
  device: `${sh('sysctl', '-n', 'hw.model')}, ${sh('sysctl', '-n', 'machdep.cpu.brand_string')}, ${Number(sh('sysctl', '-n', 'hw.memsize')) / 2 ** 30}GB`,
  power: /'AC Power'/.test(sh('pmset', '-g', 'batt')) ? 'AC' : 'battery',
};

const built = buildPages(path('target/benchmark'));
const servers = Object.fromEntries(await Promise.all(ENGINES.map(async (engine) => [engine, await serve(built[engine])])));
try {
  const measuredAt = new Date().toISOString();
  const runs = await inBrowser({
    space: `benchmark ${name} ${measuredAt}`,
    pages: Object.fromEntries(ENGINES.map((engine) => [engine, servers[engine].url])),
    query: QUERY,
    probe: await readFile(new URL('probe.js', import.meta.url), 'utf8'),
    item: item.href,
    order,
    ...WINDOW,
  });
  const seen = pagesSeen(runs, WINDOW);
  const raw = {
    env: { ...env, ...seen, query: QUERY, trials, measuredAt },
    conditions,
    runs: runs.map(({ page, ...run }) => run),
  };
  console.log(await writeRaw(path('docs/benchmark/raw'), name, raw));
} finally {
  await Promise.all(Object.values(servers).map((server) => server.close()));
}

// `pnpm benchmark <item> [--trials N]`: builds both check pages, serves them, measures them in ego lite, and writes
// the raw data to docs/benchmark/raw/. METHOD.md "결정".
import { execFileSync, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildPages } from './build.mjs';
import { serve } from './serve.mjs';
import { BROWSER_ENV, pagesSeen, runOrder, writeRaw } from './raw.mjs';
import { MARKER, dirty, itemNames, options, powerSource, resultIn } from './cli.mjs';

const ENGINES = ['typescript', 'rust'];
const WINDOW = { viewport: [1280, 800], dpr: 2 };
const QUERY = '?date=2026-01-01';
const root = new URL('../../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));
const sh = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim();

const { name, trials } = options(process.argv.slice(2), await itemNames(new URL('items/', import.meta.url)));

const item = new URL(`items/${name}.mjs`, import.meta.url);
const { conditions, measureBuilds, environment, env: envKeys } = await import(item);
if (measureBuilds && trials !== undefined) throw new Error(`${name} measures builds, which give the same sizes each time, so it takes no --trials`);
if (measureBuilds && !envKeys) throw new Error(`${name} measures builds, so it names the env it writes`);

/** The script `ego-browser nodejs` runs. It prints the result as one line after `MARKER`. */
const script = (config) => `
const { drive } = await import(${JSON.stringify(new URL('drive.mjs', import.meta.url).href)});
const runs = await drive(taskSpace, ${JSON.stringify(config)});
console.log(${JSON.stringify(MARKER)} + JSON.stringify(runs));
`;

/** Runs the script in ego lite. Its console comes on stderr, which is passed on but for the result. */
const inBrowser = (config) =>
  new Promise((resolve, reject) => {
    const child = spawn('ego-browser', ['nodejs'], { stdio: ['pipe', 'inherit', 'pipe'] });
    let console = '';
    child.stderr.on('data', (chunk) => (console += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      process.stderr.write(console.split('\n').filter((line) => !line.startsWith(MARKER)).join('\n'));
      if (code !== 0) reject(new Error(`ego-browser exited with ${code}`));
      else {
        try {
          resolve(resultIn(console));
        } catch (error) {
          reject(error);
        }
      }
    });
    child.stdin.end(script(config));
  });

const marked = dirty(execFileSync('git', ['-C', path('./'), 'status', '--porcelain'], { encoding: 'utf8' })) ? '-dirty' : '';
const env = {
  commit: `${sh('git', '-C', path('./'), 'rev-parse', '--short', 'HEAD')}${marked}`,
  // The tree outlives a rebase merge, which gives the commit a new hash.
  tree: `${sh('git', '-C', path('./'), 'rev-parse', '--short', 'HEAD^{tree}')}${marked}`,
  node: process.version,
  device: `${sh('sysctl', '-n', 'hw.model')}, ${sh('sysctl', '-n', 'machdep.cpu.brand_string')}, ${Number(sh('sysctl', '-n', 'hw.memsize')) / 2 ** 30}GB`,
  power: powerSource(sh('pmset', '-g', 'batt')),
};

if (measureBuilds) {
  const measuredAt = new Date().toISOString();
  const runs = await measureBuilds(path('target/benchmark'));
  const raw = { env: { ...env, ...environment(), trials: 1, measuredAt }, conditions, runs };
  console.log(await writeRaw(path('docs/benchmark/raw'), name, raw, envKeys));
} else {
  const built = buildPages(path('target/benchmark'));
  const count = trials ?? 20;
  const order = runOrder(Object.keys(conditions), ENGINES, count);
  const servers = {};
  try {
    for (const engine of ENGINES) servers[engine] = await serve(built[engine]);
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
      env: { ...env, ...seen, query: QUERY, trials: count, measuredAt },
      conditions,
      runs: runs.map(({ page, ...run }) => run),
    };
    console.log(await writeRaw(path('docs/benchmark/raw'), name, raw, BROWSER_ENV));
  } finally {
    await Promise.all(Object.values(servers).map((server) => server.close()));
  }
}

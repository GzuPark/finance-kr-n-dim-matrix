// What building each engine took, counted from the repository, its tests, and its issues. METHOD.md "개발 경험".
import { execFileSync, spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const conditions = {
  default: { counted: '코드 줄, 테스트, 의존, 빌드와 테스트 시간, 이슈와 PR' },
};

export const env = ['commit', 'tree', 'node', 'pnpm', 'rustc', 'cargo', 'device', 'power', 'trials', 'measuredAt'];

const root = new URL('../../../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));
const sh = (command, args, cwd = './') => execFileSync(command, args, { cwd: path(cwd), encoding: 'utf8', maxBuffer: 1 << 28 }).trim();

export const environment = () => ({ pnpm: sh('pnpm', ['--version']), rustc: sh('rustc', ['--version']), cargo: sh('cargo', ['--version']) });

/** The lines of `text` that hold anything but white space. */
export const countLines = (text) => text.split('\n').filter((line) => line.trim() !== '').length;

/** A Rust file's lines, those from its `#[cfg(test)]` module to its end being test. */
export function rustLines(text) {
  const at = text.search(/^#\[cfg\(test\)\]/m);
  return at === -1 ? { source: countLines(text), test: 0 } : { source: countLines(text.slice(0, at)), test: countLines(text.slice(at)) };
}

/** The tests the output of a test command reports: node --test's count and each cargo test binary's result. */
export function testCount(output) {
  const node = [...output.matchAll(/^ℹ tests (\d+)$/gm)].map(([, count]) => Number(count));
  const cargo = [...output.matchAll(/^test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored;/gm)].map(([, ...counts]) =>
    counts.reduce((sum, count) => sum + Number(count), 0),
  );
  if (node.length + cargo.length === 0) throw new Error('the output has no test count');
  return [...node, ...cargo].reduce((sum, count) => sum + count, 0);
}

/** The crates the workspace `members` name directly, not by path, and how many the lockfile pulls in from outside. */
export function cargoDependencies(members, lock) {
  const direct = new Set();
  for (const toml of members) {
    let section = '';
    for (const line of toml.split('\n')) {
      const header = line.match(/^\[(.+)\]\s*$/);
      if (header) section = header[1];
      else if (/(^|\.)(dev-|build-)?dependencies$/.test(section)) {
        const entry = line.match(/^([\w-]+)\s*=\s*(.*)$/);
        if (entry && !/\bpath\s*=/.test(entry[2])) direct.add(entry[1]);
      }
    }
  }
  const total = lock.split('[[package]]').filter((block) => /^source = /m.test(block)).length;
  return { direct: [...direct].sort(), total };
}

/** The packages `pnpm list --json --depth Infinity` shows: those named directly, and every name and version in the tree. */
export function npmDependencies([project]) {
  const seen = new Set();
  const walk = (dependencies = {}) => {
    for (const [name, { version, dependencies: below }] of Object.entries(dependencies)) {
      seen.add(`${name}@${version}`);
      walk(below);
    }
  };
  walk(project.dependencies);
  walk(project.devDependencies);
  return { direct: [...Object.keys(project.dependencies ?? {}), ...Object.keys(project.devDependencies ?? {})].sort(), total: seen.size };
}

/** The median of the runs after the first, which only warms the caches. METHOD.md "개발 경험". */
export function settledMs([, ...runs]) {
  const sorted = [...runs].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The issues under a parent, the parent left out, and the pull requests that closed them, each counted once. */
export function issueCounts(tree) {
  const issues = [];
  const prs = new Set();
  const walk = ({ children }) => {
    for (const child of children) {
      issues.push(child.number);
      for (const pr of child.prs) prs.add(pr);
      walk(child);
    }
  };
  for (const pr of tree.prs) prs.add(pr);
  walk(tree);
  return { issues: issues.length, pullRequests: prs.size };
}

/** Where each engine's files sit and what each one counts as. A file no rule names is not counted. */
const FILES = {
  typescript: {
    parent: 3,
    rules: [
      ['source', /^engines\/typescript\/src\/.*\.ts$/],
      ['test', /^engines\/typescript\/test\//],
      ['page', /^engines\/typescript\/check\//],
      ['tooling', /^engines\/typescript\/(package\.json|tsconfig[\w.]*\.json|vite\.config\.ts)$/],
    ],
  },
  rust: {
    parent: 4,
    rules: [
      ['rust', /^engines\/rust\/crates\/[^/]+\/src\/.*\.rs$/],
      ['source', /^engines\/rust\/crates\/wasm\/js\//],
      ['test', /^engines\/rust\/(crates\/[^/]+\/tests|test)\//],
      ['page', /^engines\/rust\/check\//],
      ['tooling', /^engines\/rust\/(scripts\/.*\.mjs|(crates\/[^/]+\/)?Cargo\.toml|package\/package\.json|rust-toolchain\.toml|clippy\.toml)$/],
    ],
  },
};

async function linesOf(engine) {
  const lines = { source: 0, test: 0, page: 0, tooling: 0 };
  for (const file of sh('git', ['ls-files', `engines/${engine}`]).split('\n')) {
    const kind = FILES[engine].rules.find(([, rule]) => rule.test(file))?.[0];
    if (!kind) continue;
    const text = await readFile(path(file), 'utf8');
    if (kind === 'rust') {
      const { source, test } = rustLines(text);
      lines.source += source;
      lines.test += test;
    } else lines[kind] += countLines(text);
  }
  return lines;
}

async function dependenciesOf(engine) {
  if (engine === 'typescript') {
    return { npm: npmDependencies(JSON.parse(sh('pnpm', ['list', '--json', '--depth', 'Infinity'], 'engines/typescript/'))) };
  }
  const members = sh('git', ['ls-files', 'engines/rust/crates/*/Cargo.toml']).split('\n');
  return { crates: cargoDependencies(await Promise.all(members.map((file) => readFile(path(file), 'utf8'))), await readFile(path('engines/rust/Cargo.lock'), 'utf8')) };
}

/** Runs `command` from `cwd` and gives back how long it took and what it printed. Fails when the command does. */
function timed(command, args, cwd) {
  const start = performance.now();
  const run = spawnSync(command, args, { cwd: path(cwd), encoding: 'utf8', maxBuffer: 1 << 28 });
  const ms = performance.now() - start;
  if (run.status !== 0) throw new Error(`${command} ${args.join(' ')} failed:\n${run.stdout}\n${run.stderr}`);
  return { ms, output: `${run.stdout}\n${run.stderr}` };
}

const RUNS = 4;

/** The commands that build each engine's check page and that test each engine, as the repository runs them. */
const COMMANDS = (out) => ({
  typescript: {
    build: [['node_modules/.bin/vite', ['build', '--outDir', `${out}/typescript`, '--emptyOutDir', '--logLevel', 'warn'], 'engines/typescript/']],
    test: [['pnpm', ['test'], 'engines/typescript/']],
  },
  rust: {
    build: [
      [process.execPath, ['scripts/build-package.mjs'], 'engines/rust/'],
      ['node_modules/.bin/vite', ['build', 'engines/rust/check', '--outDir', `${out}/rust`, '--emptyOutDir', '--logLevel', 'warn'], './'],
    ],
    test: [['pnpm', ['run', 'test:rust'], './']],
  },
});

const runAll = (steps) =>
  steps.reduce(
    (sum, [command, args, cwd]) => {
      const { ms, output } = timed(command.startsWith('node_modules') ? path(`${cwd}${command}`) : command, args, cwd);
      return { ms: sum.ms + ms, output: sum.output + output };
    },
    { ms: 0, output: '' },
  );

/** The sub-issues under `number`, each with the pull requests that closed it, read from GitHub with gh. */
function issueTree(number) {
  const children = JSON.parse(sh('gh', ['api', `repos/{owner}/{repo}/issues/${number}/sub_issues?per_page=100`]));
  const prs = JSON.parse(sh('gh', ['issue', 'view', String(number), '--json', 'closedByPullRequestsReferences'])).closedByPullRequestsReferences.map(({ number: pr }) => pr);
  return { number, prs, children: children.map((child) => issueTree(child.number)) };
}

/** Counts both engines, timing each build and test command `RUNS` times. */
export async function measureBuilds(out) {
  const runs = [];
  for (const [engine, commands] of Object.entries(COMMANDS(out))) {
    const buildMs = Array.from({ length: RUNS }, () => runAll(commands.build).ms);
    const tests = Array.from({ length: RUNS }, () => runAll(commands.test));
    runs.push({
      engine,
      trial: 1,
      condition: 'default',
      values: {
        lines: await linesOf(engine),
        tests: testCount(tests.at(-1).output),
        dependencies: await dependenciesOf(engine),
        buildMs,
        build: settledMs(buildMs),
        testMs: tests.map(({ ms }) => ms),
        test: settledMs(tests.map(({ ms }) => ms)),
        ...issueCounts(issueTree(FILES[engine].parent)),
      },
    });
  }
  return runs;
}

// What building each engine took, counted from the repository, its tests, and its issues. METHOD.md "개발 경험".
import { execFileSync, spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pageBuilds } from '../build.mjs';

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

/**
 * A Rust file's lines, those from its `#[cfg(test)]` module to its end being test. Fails on any other `#[cfg(test)]`,
 * which this split would miscount.
 */
export function rustLines(text) {
  const at = text.search(/^#\[cfg\(test\)\]/m);
  if (at === -1) return { source: countLines(text), test: 0 };
  const [, module, ...rest] = text.slice(at).trimEnd().split('\n');
  // A line at the left edge that starts an item is source after the module. Other such lines sit in string literals.
  const itemAfter = rest.some((line) => /^(pub|fn|impl|struct|enum|mod|use|const|static|trait|type|macro_rules!|#\[)/.test(line));
  if (!/^mod \w+ \{$/.test(module ?? '') || itemAfter || rest.at(-1) !== '}') {
    throw new Error('a #[cfg(test)] is counted only as an inline module that ends the file');
  }
  return { source: countLines(text.slice(0, at)), test: countLines(text.slice(at)) };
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
  // Each crate a member names, and whether it names it by path.
  const named = new Map();
  const name = (crate, byPath) => named.set(crate, (named.get(crate) ?? false) || byPath);
  for (const toml of members) {
    let section = '';
    let table;
    for (const line of toml.split('\n')) {
      const header = line.match(/^\[(.+)\]\s*$/);
      if (header) {
        section = header[1];
        table = section.match(/(?:^|\.)(?:dev-|build-)?dependencies\.([\w-]+)$/)?.[1];
        if (table) name(table, false);
        continue;
      }
      const entry = line.match(/^([\w-]+)(?:\.([\w-]+))?\s*=\s*(.*)$/);
      if (!entry) continue;
      const [, key, subkey, value] = entry;
      if (table) {
        if (key === 'path') name(table, true);
      } else if (/(^|\.)(dev-|build-)?dependencies$/.test(section)) {
        name(key, subkey === 'path' || (!subkey && /\bpath\s*=/.test(value)));
      }
    }
  }
  const direct = [...named].filter(([, byPath]) => !byPath).map(([crate]) => crate);
  const total = lock.split('[[package]]').filter((block) => /^source = /m.test(block)).length;
  return { direct: direct.sort(), total };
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

/** The issues under a parent and the merged pull requests that closed them, each counted once, the parent's left out. */
export function issueCounts(tree) {
  const issues = [];
  const prs = new Set();
  const walk = ({ children }) => {
    for (const child of children) {
      issues.push(child.number);
      for (const { number, state } of child.prs) if (state === 'MERGED') prs.add(number);
      walk(child);
    }
  };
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
      ['tooling', /^engines\/rust\/(scripts\/build-package\.mjs|(crates\/[^/]+\/)?Cargo\.toml|package\/package\.json|rust-toolchain\.toml|clippy\.toml)$/],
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
  if (run.error) throw new Error(`${command} ${args.join(' ')} did not start`, { cause: run.error });
  if (run.status !== 0) throw new Error(`${command} ${args.join(' ')} failed:\n${run.stdout}\n${run.stderr}`);
  return { ms, output: `${run.stdout}\n${run.stderr}` };
}

const RUNS = 4;

/** The commands that build each engine's check page, as the other items build it, and that test each engine. */
const COMMANDS = (out) => {
  const builds = pageBuilds(out);
  return {
    typescript: { build: builds.typescript, test: [['pnpm', ['test'], 'engines/typescript/']] },
    rust: { build: builds.rust, test: [['pnpm', ['run', 'test:rust'], './']] },
  };
};

const runAll = (steps) =>
  steps.reduce(
    (sum, [command, args, cwd]) => {
      const { ms, output } = timed(command, args, cwd);
      return { ms: sum.ms + ms, output: sum.output + output };
    },
    { ms: 0, output: '' },
  );

const CLOSED_BY = `query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    issue(number: $number) { closedByPullRequestsReferences(first: 100, includeClosedPrs: true) { nodes { number state } } }
  }
}`;

/** The sub-issues under `number`, every page of them, each with the pull requests that close it and their state. */
function issueTree(number) {
  const children = JSON.parse(sh('gh', ['api', '--paginate', '--slurp', `repos/{owner}/{repo}/issues/${number}/sub_issues?per_page=100`])).flat();
  const { data } = JSON.parse(
    sh('gh', ['api', 'graphql', '-F', 'owner={owner}', '-F', 'repo={repo}', '-F', `number=${number}`, '-f', `query=${CLOSED_BY}`]),
  );
  const prs = data.repository.issue.closedByPullRequestsReferences.nodes;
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

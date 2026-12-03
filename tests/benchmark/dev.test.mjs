import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cargoDependencies, countLines, issueCounts, npmDependencies, rustLines, settledMs, testCount } from '../../tools/benchmark/items/dev.mjs';

test('a line counts when it holds anything but white space', () => {
  assert.equal(countLines('a\n\n  \nb\n\tc\n'), 3);
});

test('a Rust file counts as test from its #[cfg(test)] module to its end, and as source before it', () => {
  const text = 'fn a() {}\n\nfn b() {}\n#[cfg(test)]\nmod tests {\n    #[test]\n    fn t() {}\n}\n';

  assert.deepEqual(rustLines(text), { source: 2, test: 5 });
  assert.deepEqual(rustLines('fn a() {}\n'), { source: 1, test: 0 });
  assert.deepEqual(rustLines('fn a() {}\n#[cfg(test)]\nmod tests {\n    const TEXT: &str = "\nexport type A = {};\n";\n}\n'), { source: 1, test: 6 });
});

test('a #[cfg(test)] that is not an inline module ending the file is refused rather than miscounted', () => {
  assert.throws(() => rustLines('#[cfg(test)]\nmod tests;\nfn a() {}\n'), /#\[cfg\(test\)\]/);
  assert.throws(() => rustLines('#[cfg(test)]\nfn helper() {}\nfn a() {}\n'), /#\[cfg\(test\)\]/);
  assert.throws(() => rustLines('#[cfg(test)]\nmod tests {\n}\nfn a() {}\n'), /#\[cfg\(test\)\]/);
});

test('the tests a run reports are added up from node --test and from every cargo test binary', () => {
  const output = [
    'ℹ tests 12',
    'test result: ok. 30 passed; 0 failed; 2 ignored; 0 measured; 0 filtered out; finished in 0.01s',
    'test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    'ℹ tests 3',
  ].join('\n');

  assert.equal(testCount(output), 52);
});

test('a run that reports no tests is refused rather than counted as none', () => {
  assert.throws(() => testCount('Finished in 0.1s'), /no test count/);
});

test('crates are the ones named outside the workspace, directly by any member and in all from the lockfile', () => {
  const members = [
    '[package]\nname = "a"\n\n[dependencies]\nserde = { version = "1" }\nmatrix-query = { path = "../query" }\n\n[features]\nts = []\n',
    '[package]\nname = "b"\n\n[dependencies]\nserde = "1"\n\n[dev-dependencies]\nproptest = "1"\n\n[target.\'cfg(target_arch = "wasm32")\'.dependencies]\nweb-sys = { version = "0.3" }\n',
  ];
  const lock = '[[package]]\nname = "a"\nversion = "0.0.0"\n\n[[package]]\nname = "serde"\nversion = "1.0.0"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n\n[[package]]\nname = "proptest"\nversion = "1.0.0"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n';

  assert.deepEqual(cargoDependencies(members, lock), { direct: ['proptest', 'serde', 'web-sys'], total: 2 });
});

test('a crate named by a dotted workspace key or by a table of its own is a direct crate', () => {
  const members = ['[package]\nname = "a"\n\n[dependencies]\nserde.workspace = true\nmatrix-query.path = "../query"\n\n[dependencies.web-sys]\nversion = "0.3"\nfeatures = ["Window"]\n\n[dependencies.matrix-view]\npath = "../view"\n'];

  assert.deepEqual(cargoDependencies(members, '').direct, ['serde', 'web-sys']);
});

test('npm packages are the ones a package names and every name and version its tree pulls in', () => {
  const list = [
    {
      name: 'engine',
      dependencies: { three: { version: '0.187.0' } },
      devDependencies: { vite: { version: '8.4.0', dependencies: { rolldown: { version: '1.0.0' }, picomatch: { version: '4.0.0' } } }, tinyglobby: { version: '0.2.0', dependencies: { picomatch: { version: '4.0.0' } } } },
    },
  ];

  assert.deepEqual(npmDependencies(list), { direct: ['three', 'tinyglobby', 'vite'], total: 5 });
});

test('a time is the median of the runs after the first, which warms the caches', () => {
  assert.equal(settledMs([900, 120, 100, 110]), 110);
});

const merged = (number) => ({ number, state: 'MERGED' });

test('an engine counts every issue in its tree under the parent, and each pull request that closed one of them once', () => {
  const tree = { number: 3, prs: [], children: [{ number: 45, prs: [merged(60)], children: [] }, { number: 46, prs: [merged(60), merged(61)], children: [{ number: 80, prs: [], children: [] }] }] };

  assert.deepEqual(issueCounts(tree), { issues: 3, pullRequests: 2 });
});

test('a pull request that is not merged is not counted', () => {
  const tree = { number: 3, prs: [], children: [{ number: 45, prs: [merged(60), { number: 86, state: 'OPEN' }, { number: 87, state: 'CLOSED' }], children: [] }] };

  assert.deepEqual(issueCounts(tree), { issues: 1, pullRequests: 1 });
});

test('a pull request that closed only the parent is not counted', () => {
  const tree = { number: 4, prs: [merged(300)], children: [{ number: 94, prs: [merged(141)], children: [] }] };

  assert.deepEqual(issueCounts(tree), { issues: 1, pullRequests: 1 });
});

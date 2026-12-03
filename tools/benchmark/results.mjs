// The tables of RESULTS.md, made from the raw files each one names. `pnpm benchmark:results` rewrites them, and
// `pnpm test` fails when a table differs from its raw files. METHOD.md "반복과 통계".
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const median = (values) => quantile(values, 0.5);

/** The `q` quantile, interpolated between the two sorted values around its position. */
export function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const below = Math.floor(at);
  return sorted[below] + (sorted[Math.min(below + 1, sorted.length - 1)] - sorted[below]) * (at - below);
}

/** A fixed-seed generator, so the same samples always give the same interval. */
function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** `median(b) - median(a)` with its bootstrap 95% interval, each sample drawn again `resamples` times. */
export function bootstrapDiff(a, b, resamples = 10_000) {
  const next = random(235);
  const draw = (sample) => median(Array.from(sample, () => sample[Math.floor(next() * sample.length)]));
  const diffs = Array.from({ length: resamples }, () => draw(b) - draw(a));
  return { diff: median(b) - median(a), low: quantile(diffs, 0.025), high: quantile(diffs, 0.975) };
}

const ENGINES = ['typescript', 'rust'];
const ENGINE = { typescript: 'TypeScript', rust: 'Rust' };

const number = (value, digits) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const signed = (value, digits) => {
  const shown = number(Math.abs(value), digits);
  return Number(shown.replace(/,/g, '')) === 0 ? shown : `${value < 0 ? '−' : '+'}${shown}`;
};
const spread = (values, digits) => `${number(median(values), digits)} [${number(quantile(values, 0.25), digits)}–${number(quantile(values, 0.75), digits)}]`;
const interval = ({ diff, low, high }, digits) => `${signed(diff, digits)} [${signed(low, digits)}, ${signed(high, digits)}]`;
const bytes = ({ raw, gzip, brotli }) => `${number(raw, 0)} / ${number(gzip, 0)} / ${number(brotli, 0)}`;

/** The values of each engine in one condition, in trial order. Fails unless both engines ran the same trials. */
function enginesOf(raw, condition) {
  const runs = ENGINES.map((engine) => raw.runs.filter((run) => run.condition === condition && run.engine === engine).sort((a, b) => a.trial - b.trial));
  const [ts, rust] = runs.map((list) => list.map((run) => run.trial).join(','));
  if (ts !== rust) throw new Error(`the engines ran different trials in ${condition}: ${ts} and ${rust}`);
  return runs.map((list) => list.map((run) => run.values));
}

const LOADING = { cold: '처음 열기', warm: '다시 열기', 'slow-network': '느린 네트워크', 'slow-cpu': '느린 CPU' };
const RENDER = { full: '전체', 'full-slow-cpu': '전체, CPU 4배', slice: '`general` 단면', 'slice-slow-cpu': '단면, CPU 4배' };
const INTERACTION = { slice: '단면 고르기', front: '정면 보기', back: '되돌리기', account: '계좌 빼기', select: '칸 고르기', hover: '가리키기' };
const MOVEMENT_MS = 450;

/** Rows of `median(Rust) - median(TypeScript)` for each condition, metric, and raw file. */
const diffRows = (files, labels, metrics, digits) =>
  Object.entries(labels).flatMap(([condition, label]) =>
    metrics.flatMap(([name, of]) =>
      files.flatMap(({ file, raw }) => {
        const [ts, rust] = enginesOf(raw, condition).map((values) => values.map(of).filter((value) => value !== null));
        if (ts.length === 0 || rust.length === 0) return [];
        return [[label, name, file, number(median(ts), digits), number(median(rust), digits), interval(bootstrapDiff(ts, rust), digits)]];
      }),
    ),
  );

const DIFF_HEAD = ['조건', '값', '원자료', 'TypeScript', 'Rust', 'Rust − TypeScript [95% 구간]'];

/** The tables a block in RESULTS.md can name. Each takes the raw files the block names, in order. */
export const BLOCKS = {
  env: (files) => ({
    head: ['원자료', '커밋', '트리', '전원', '브라우저', '반복', '잰 때(UTC)'],
    rows: files.map(({ file, raw: { env } }) => [
      `[${file}](raw/${file})`,
      env.commit,
      env.tree ?? '-',
      env.power,
      env.browser?.split(',')[0] ?? '-',
      String(env.trials),
      env.measuredAt.slice(0, 16).replace('T', ' '),
    ]),
  }),

  size: ([{ raw }]) => {
    const of = (engine, condition) => raw.runs.find((run) => run.engine === engine && run.condition === condition)?.values;
    const share = (engine, name) => of(engine, 'shares').shares[name];
    const row = (label, cell) => [label, ...ENGINES.map((engine) => cell(engine) ?? '-')];
    return {
      head: ['값(원래 / gzip / brotli 바이트)', 'TypeScript', 'Rust'],
      rows: [
        row('내려받는 전체', (engine) => bytes(of(engine, 'page').total)),
        row('엔진 몫', (engine) => bytes(share(engine, 'engine'))),
        row('Three.js 몫', (engine) => (engine === 'typescript' ? bytes(share(engine, 'three')) : null)),
        row('데이터 몫', (engine) => bytes(share(engine, 'data'))),
        row('페이지 몫', (engine) => bytes(share(engine, 'page'))),
        row('조회만 쓰는 묶음', (engine) => bytes(of(engine, 'query').total)),
        row('`src/index.ts`에서 조회만', (engine) => (engine === 'typescript' ? bytes(of(engine, 'query-from-index').total) : null)),
      ],
    };
  },

  loading: (files) => ({
    head: ['조건', '엔진', '원자료', '받기 끝', 'wasm 준비', 'canvas에 붙음', '첫 그리기', '블록을 그림'],
    rows: Object.entries(LOADING).flatMap(([condition, label]) =>
      ENGINES.flatMap((engine, side) =>
        files.map(({ file, raw }) => {
          const values = enginesOf(raw, condition)[side];
          const at = (name) => {
            const missing = values.filter((value) => value[name] === null).length;
            if (missing === values.length) return '-';
            if (missing > 0) throw new Error(`${name} is null in ${missing} of the ${condition} trials of ${file}`);
            return number(median(values.map((value) => value[name])), 1);
          };
          return [label, ENGINE[engine], file, at('downloaded'), at('wasm'), at('context'), at('firstDraw'), spread(values.map((value) => value.blocks), 1)];
        }),
      ),
    ),
  }),

  loadingDiff: (files) => ({ head: DIFF_HEAD, rows: diffRows(files, LOADING, [['블록을 그림', (value) => value.blocks]], 1) }),

  render: (files) => ({
    head: ['조건', '엔진', '원자료', '콜백 중앙값', '콜백 p95', '프레임 간격 중앙값', '그리기 호출/프레임'],
    rows: Object.entries(RENDER).flatMap(([condition, label]) =>
      ENGINES.flatMap((engine, side) =>
        files.map(({ file, raw }) => {
          const values = enginesOf(raw, condition)[side];
          const draws = values.flatMap((value) => value.draws);
          const intervals = values.flatMap((value) => value.intervals.filter((gap) => gap !== null));
          const [fewest, most] = [Math.min(...draws), Math.max(...draws)];
          return [
            label,
            ENGINE[engine],
            file,
            spread(values.map((value) => value.median), 3),
            spread(values.map((value) => value.p95), 3),
            number(median(intervals), 1),
            fewest === most ? String(fewest) : `${fewest}–${most}`,
          ];
        }),
      ),
    ),
  }),

  renderDiff: (files) => ({
    head: [...DIFF_HEAD, 'Rust가 느린 시행', '같은 시행의 비(Rust / TypeScript) 중앙값'],
    rows: Object.entries(RENDER).flatMap(([condition, label]) =>
      [
        ['콜백 중앙값', (value) => value.median],
        ['콜백 p95', (value) => value.p95],
      ].flatMap(([name, of]) =>
        files.map(({ file, raw }) => {
          const [ts, rust] = enginesOf(raw, condition).map((values) => values.map(of));
          const slower = rust.filter((value, i) => value > ts[i]).length;
          return [
            label,
            name,
            file,
            number(median(ts), 3),
            number(median(rust), 3),
            interval(bootstrapDiff(ts, rust), 3),
            `${slower}/${rust.length}`,
            `${number(median(rust.map((value, i) => value / ts[i])), 1)}배`,
          ];
        }),
      ),
    ),
  }),

  interaction: (files) => ({
    head: DIFF_HEAD,
    rows: diffRows(
      files,
      INTERACTION,
      [
        ['입력 처리 안의 그리기', (value) => value.inHandler],
        ['처음 바뀐 그림', (value) => value.firstFrame],
        ['끝남', (value) => value.end],
        ['tooltip', (value) => value.tip],
      ],
      1,
    ),
  }),

  // TypeScript starts its clock in the handler, Rust at its first frame. METHOD.md "상호작용".
  beyondMotion: (files) => ({
    head: ['조작', '원자료', 'TypeScript', 'Rust'],
    rows: Object.entries(INTERACTION).flatMap(([condition, label]) =>
      files.flatMap(({ file, raw }) => {
        const [ts, rust] = enginesOf(raw, condition);
        if (ts.length === 0 || ts[0].firstFrame === null) return [];
        if (rust.some((value) => value.firstFrameTime === null)) throw new Error(`a Rust run of ${condition} in ${file} has no firstFrameTime`);
        return [
          [label, file, spread(ts.map((value) => value.end - MOVEMENT_MS), 1), spread(rust.map((value) => value.end - value.firstFrameTime - MOVEMENT_MS), 1)],
        ];
      }),
    ),
  }),

  overhead: (files) => ({
    head: ['엔진의 페이지', '원자료', '감싸기가 호출 하나에 더한 시간(ns)', '감싸기 전 호출 하나(ns)'],
    rows: ENGINES.flatMap((engine, side) =>
      files.map(({ file, raw }) => {
        const values = enginesOf(raw, 'default')[side];
        const perCall = (ms, { calls }) => (ms * 1e6) / calls;
        return [
          ENGINE[engine],
          file,
          spread(values.map((value) => perCall(value.wrappedMs - value.bareMs, value)), 0),
          number(median(values.map((value) => perCall(value.bareMs, value))), 0),
        ];
      }),
    ),
  }),

  dev: ([{ raw }]) => {
    const [[ts], [rust]] = enginesOf(raw, 'default');
    const both = (label, cell) => [label, cell(ts), cell(rust)];
    const packages = ({ dependencies }) => dependencies.npm ?? dependencies.crates;
    const kind = ({ dependencies }) => (dependencies.npm ? 'npm' : 'crate');
    return {
      head: ['값', 'TypeScript', 'Rust'],
      rows: [
        both('소스 줄', (v) => number(v.lines.source, 0)),
        both('테스트 줄', (v) => number(v.lines.test, 0)),
        both('확인 페이지 줄', (v) => number(v.lines.page, 0)),
        both('도구 줄', (v) => number(v.lines.tooling, 0)),
        both('테스트 수', (v) => number(v.tests, 0)),
        both('직접 쓰는 의존', (v) => `${kind(v)} ${packages(v).direct.length} (${packages(v).direct.join(', ')})`),
        both('받는 의존 전체', (v) => `${kind(v)} ${packages(v).total}`),
        both('확인 페이지 빌드(ms)', (v) => `${number(v.build, 0)} (${v.buildMs.map((ms) => number(ms, 0)).join(', ')})`),
        both('테스트 명령(ms)', (v) => `${number(v.test, 0)} (${v.testMs.map((ms) => number(ms, 0)).join(', ')})`),
        both('이슈', (v) => String(v.issues)),
        both('PR', (v) => String(v.pullRequests)),
      ],
    };
  },
};

const line = (cells) => `| ${cells.join(' | ')} |`;
const markdown = ({ head, rows }) => [line(head), `|${head.map(() => '---').join('|')}|`, ...rows.map(line)].join('\n') + '\n';

const OPEN = /<!-- results:(\w+)((?: [\w.-]+)*) -->\n/g;
const CLOSE = '<!-- /results -->';
const count = (doc, text) => doc.split(text).length - 1;

/** `doc` with every marked block made again from the raw files it names, read with `rawOf(file)`. */
export function fillResults(doc, rawOf, blocks = BLOCKS) {
  let out = '';
  let from = 0;
  for (const open of doc.matchAll(OPEN)) {
    if (open.index < from) continue;
    const [marker, name, names] = open;
    if (!blocks[name]) throw new Error(`no table is named ${name}`);
    const end = doc.indexOf(CLOSE, open.index + marker.length);
    const next = doc.indexOf('<!-- results:', open.index + marker.length);
    if (end === -1 || (next !== -1 && next < end)) throw new Error(`the block ${name} is not closed with ${CLOSE}`);
    const files = names.trim().split(' ').map((file) => ({ file, raw: rawOf(file) }));
    out += doc.slice(from, open.index) + marker + markdown(blocks[name](files));
    from = end;
  }
  const read = [...doc.matchAll(OPEN)].length;
  if (count(doc, '<!-- results:') !== read || count(doc, `${CLOSE}\n`) !== read || count(doc, CLOSE) !== read) {
    throw new Error(`a results marker is not in the form <!-- results:<table> <raw file>… --> and ${CLOSE}, each on its own line`);
  }
  return out + doc.slice(from);
}

/** Reads every raw file in `dir` and gives back a lookup that fails on a file that is not there. */
export async function rawIn(dir) {
  const raws = {};
  for (const file of await readdir(dir)) if (file.endsWith('.json')) raws[file] = JSON.parse(await readFile(new URL(file, dir), 'utf8'));
  return (file) => raws[file] ?? (() => { throw new Error(`no raw file ${file}`); })();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const doc = new URL('../../docs/benchmark/RESULTS.md', import.meta.url);
  await writeFile(doc, fillResults(await readFile(doc, 'utf8'), await rawIn(new URL('../../docs/benchmark/raw/', import.meta.url))));
  console.log(fileURLToPath(doc));
}

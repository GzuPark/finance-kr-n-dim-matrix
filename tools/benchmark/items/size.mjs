// What a user downloads from each engine, measured on the built files without a browser. METHOD.md "배포 크기".
import { createRequire } from 'node:module';
import { buildPages, buildQueries, buildShares } from '../build.mjs';
import { LEVELS, filesIn, sharesOf, totalOf } from '../size.mjs';

export const conditions = {
  page: { built: '확인 페이지의 배포 빌드. 페이지가 받는 파일 전부' },
  shares: { built: '같은 페이지를 몫(data, three, engine, page)마다 청크로 나눈 빌드' },
  query: { built: '조회만 쓰는 묶음. TypeScript는 src/query와 src/view, Rust는 ./query 진입점에서 가져옴' },
  'query-from-index': { built: 'TypeScript의 src/index.ts에서 조회만 가져온 묶음' },
};

export const env = ['commit', 'node', 'zlib', 'brotli', 'vite', 'levels', 'trials', 'measuredAt'];

export const environment = () => ({
  zlib: process.versions.zlib,
  brotli: process.versions.brotli,
  vite: createRequire(import.meta.url)('vite/package.json').version,
  levels: LEVELS,
});

/** Builds everything under `out` and sizes it, one run per engine and condition. */
export async function measureBuilds(out) {
  const pages = buildPages(`${out}/pages`);
  const shares = await buildShares(`${out}/shares`);
  const queries = await buildQueries(`${out}/queries`);
  const runs = [];
  const add = (engine, condition, values) => runs.push({ engine, trial: 1, condition, values });
  for (const engine of ['typescript', 'rust']) {
    const page = await filesIn(pages[engine]);
    add(engine, 'page', { files: page, total: totalOf(page) });
    const split = await filesIn(shares[engine]);
    add(engine, 'shares', { files: split, shares: sharesOf(split), total: totalOf(split) });
    const query = await filesIn(queries[engine]);
    add(engine, 'query', { files: query, total: totalOf(query) });
  }
  const fromIndex = await filesIn(queries['typescript-index']);
  add('typescript', 'query-from-index', { files: fromIndex, total: totalOf(fromIndex) });
  return runs;
}

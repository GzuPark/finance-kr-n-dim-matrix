// Download sizes of builds, file by file and share by share. METHOD.md "배포 크기".
import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

export const LEVELS = { gzip: 9, brotli: 11 };

export const gzip = (body) => gzipSync(body, { level: LEVELS.gzip });
export const brotli = (body) =>
  brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: LEVELS.brotli, [constants.BROTLI_PARAM_SIZE_HINT]: body.length } });

/** The bytes of `body` as it is and compressed. */
export const sizes = (body) => ({ raw: body.length, gzip: gzip(body).length, brotli: brotli(body).length });

/** Every file under `dir` but source maps, by its path in `dir`, with its sizes. */
export async function filesIn(dir) {
  const files = [];
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || entry.name.endsWith('.map')) continue;
    const path = join(entry.parentPath, entry.name);
    files.push({ path: relative(dir, path).split('\\').join('/'), ...sizes(await readFile(path)) });
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** Where each share's modules sit, relative to the repository. The first that holds a module names its share. */
const SHARES = [
  ['data', ['data/', 'engines/rust/target/package/data/']],
  ['three', ['node_modules/.pnpm/three@']],
  ['engine', ['engines/typescript/src/', 'engines/rust/target/package/matrix_wasm', 'engines/rust/target/package/snippets/']],
];

/** The share of the module at the absolute `id`, `root` being the repository's absolute path. Anything else is the page's. */
export function shareOfModule(id, root) {
  if (!id.startsWith(root)) return 'page';
  const inRepository = id.slice(root.length).split('\\').join('/');
  return SHARES.find(([, places]) => places.some((place) => inRepository.startsWith(place)))?.[0] ?? 'page';
}

const add = (sum, file) => ({ raw: sum.raw + file.raw, gzip: sum.gzip + file.gzip, brotli: sum.brotli + file.brotli });
const NONE = { raw: 0, gzip: 0, brotli: 0 };

/** The sizes of all `files` added up. */
export const totalOf = (files) => files.reduce(add, NONE);

/** The sizes of each share, added up from its files. `shareOfFile` gives each file's share by its path. */
export function sharesOf(files, shareOfFile) {
  const shareOf = ({ path }) => {
    if (!Object.hasOwn(shareOfFile, path)) throw new Error(`the split build did not place ${path} in a share`);
    return shareOfFile[path];
  };
  return Object.fromEntries(Map.groupBy(files, shareOf).entries().map(([share, held]) => [share, totalOf(held)]));
}

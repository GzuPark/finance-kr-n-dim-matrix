import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { posix } from 'node:path';
import { test } from 'node:test';
import { parseSync, Visitor } from 'oxc-parser';

const root = new URL('../', import.meta.url);
const ENGINE = '@gzupark/matrix-engine-rust';
/** The package's entries the page may import: the one with the cube, and the data it was built with. */
const ENTRIES = [ENGINE, `${ENGINE}/data`];
const LOCAL = /^(workspace:|file:|link:|portal:|[./~])/;

test('예제가 의존하는 저장소 안의 패키지는 Rust 엔진 하나뿐이다', async () => {
  const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
  const all = { ...manifest.dependencies, ...manifest.devDependencies, ...manifest.peerDependencies, ...manifest.optionalDependencies };

  assert.deepEqual(Object.keys(all).filter((name) => LOCAL.test(all[name])), [ENGINE]);
});

/** Every module specifier a source file names, static or dynamic. */
function specifiersOf(path: string, text: string): string[] {
  const { program, errors } = parseSync(path, text);
  if (errors.length > 0) throw new Error(`${path}: ${errors[0]?.message}`);
  const found: string[] = [];
  const take = (source: { value: string } | null) => source !== null && found.push(source.value);
  new Visitor({
    ImportDeclaration: (node) => take(node.source),
    ExportAllDeclaration: (node) => take(node.source),
    ExportNamedDeclaration: (node) => take(node.source),
    TSImportType: (node) => take(node.source),
    ImportExpression: (node) => found.push(node.source.type === 'Literal' && typeof node.source.value === 'string' ? node.source.value : '<계산한 경로>'),
  }).visit(program);
  return found;
}

test('예제의 소스는 엔진의 공개 진입점과 예제 안의 파일만 가져온다', async () => {
  const outside: string[] = [];
  for (const file of await readdir(new URL('src/', root), { recursive: true })) {
    if (!file.endsWith('.ts')) continue;
    for (const specifier of specifiersOf(file, await readFile(new URL(`src/${file}`, root), 'utf8'))) {
      const inside = specifier.startsWith('.') && !posix.normalize(posix.join(posix.dirname(file), specifier)).startsWith('..');
      if (!ENTRIES.includes(specifier) && !inside) outside.push(`${file}: ${specifier}`);
    }
  }

  assert.deepEqual(outside, []);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findDataPaths } from './support/data-paths.ts';
import { readSources } from './support/sources.ts';

const found = (text: string) => findDataPaths([{ path: 'query/load.ts', text }]).map((hit) => hit.literal);

test('문자열에 data/ 경로가 있으면 찾는다', () => {
  assert.deepEqual(found("const url = '/data/rules/isa.json';"), ['/data/rules/isa.json']);
});

test('템플릿 문자열의 data/ 경로도 찾는다', () => {
  assert.deepEqual(found('fetch(`${base}/data/taxonomy.json`);'), ['/data/taxonomy.json']);
});

test('data 로 끝나는 다른 낱말은 경로로 보지 않는다', () => {
  assert.deepEqual(found("const key = 'metadata/kind';"), []);
});

test('data 로 끝나는 폴더 이름은 경로로 보지 않는다', () => {
  assert.deepEqual(found("const url = 'my-data/x';"), []);
});

test('주석 속의 data/ 는 찾지 않는다', () => {
  assert.deepEqual(found("// The caller's data/ folder isn't read by the engine.\nexport const a = 1;"), []);
});

test('엔진의 소스는 data/ 경로를 담지 않는다', async () => {
  assert.deepEqual(findDataPaths(await readSources()), []);
});

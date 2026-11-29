import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findViolations } from './support/boundaries.ts';
import { readSources } from './support/sources.ts';

const specifiers = (path: string, text: string) => findViolations([{ path, text }]).map((v) => v.specifier);

test('표가 허락한 모듈을 가져오면 위반이 아니다', () => {
  assert.deepEqual(specifiers('view/cells.ts', "import { queryCell } from '../query/cell.ts';"), []);
});

test('표가 허락하지 않은 모듈을 가져오면 위반이다', () => {
  assert.deepEqual(specifiers('query/cell.ts', "import type { Cell } from '../view/cells.ts';"), ['../view/cells.ts']);
});

test('같은 모듈 안의 파일은 가져올 수 있다', () => {
  assert.deepEqual(specifiers('query/diff.ts', "import { queryCell } from './cell.ts';"), []);
});

test('렌더러가 아닌 모듈이 three 를 가져오면 위반이다', () => {
  assert.deepEqual(specifiers('view/cells.ts', "import { Vector3 } from 'three';"), ['three']);
});

test('렌더러는 three 를 가져올 수 있다', () => {
  assert.deepEqual(specifiers('renderer/scene.ts', "import { Scene } from 'three/webgpu';"), []);
});

test('Node 기능을 가져오면 위반이다', () => {
  assert.deepEqual(specifiers('query/load.ts', "import { readFile } from 'node:fs/promises';"), ['node:fs/promises']);
});

test('src 밖의 파일을 가져오면 위반이다', () => {
  assert.deepEqual(specifiers('query/load.ts', "import rules from '../../../../data/rules/isa.json';"), [
    '../../../../data/rules/isa.json',
  ]);
});

test('모듈이 공개 진입점을 가져오면 위반이다', () => {
  assert.deepEqual(specifiers('renderer/scene.ts', "import { createEngine } from '../index.ts';"), ['../index.ts']);
});

test('표에 없는 폴더의 파일은 위반이다', () => {
  assert.deepEqual(specifiers('helpers/misc.ts', 'export const x = 1;'), ['helpers']);
});

test('다시 내보내기와 동적 import 도 검사한다', () => {
  const text = "export * from '../view/cells.ts';\nconst m = await import('three');";

  assert.deepEqual(specifiers('query/cell.ts', text), ['../view/cells.ts', 'three']);
});

test('공개 진입점은 모든 모듈을 가져올 수 있다', () => {
  assert.deepEqual(specifiers('index.ts', "export { createEngine } from './engine/engine.ts';"), []);
});

test('엔진의 소스는 모듈 표를 지킨다', async () => {
  assert.deepEqual(findViolations(await readSources()), []);
});

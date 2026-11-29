import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findViolations } from './support/boundaries.ts';
import { readSources } from './support/sources.ts';

const specifiers = (path: string, text: string) => findViolations([{ path, text }]).map((v) => v.specifier);

test('표가 허락한 모듈을 가져오면 위반이 아니다', () => {
  assert.deepEqual(specifiers('view/cells.ts', "import { queryCell } from '../query/index.ts';"), []);
});

test('표가 허락하지 않은 모듈을 가져오면 위반이다', () => {
  assert.deepEqual(specifiers('query/cell.ts', "import type { Cell } from '../view/cells.ts';"), ['../view/cells.ts']);
});

test('같은 모듈 안의 파일은 가져올 수 있다', () => {
  assert.deepEqual(specifiers('query/diff.ts', "import { queryCell } from './cell.ts';"), []);
});

test('다른 모듈의 파일은 그 모듈의 index.ts 로만 가져온다', () => {
  assert.deepEqual(specifiers('view/cells.ts', "import { queryCell } from '../query/cell.ts';"), ['../query/cell.ts']);
});

test('다른 모듈의 index.ts 가 아닌 파일을 다시 내보내도 위반이다', () => {
  assert.deepEqual(specifiers('engine/engine.ts', "export type { Cell } from '../view/cells.ts';"), ['../view/cells.ts']);
});

test('공개 진입점도 모듈의 index.ts 로만 가져온다', () => {
  assert.deepEqual(specifiers('index.ts', "export { createMatrix } from './query/matrix.ts';"), ['./query/matrix.ts']);
  assert.deepEqual(specifiers('index.ts', "export { createMatrix } from './query/index.ts';"), []);
});

test('모듈의 하위 폴더의 index.ts 는 모듈의 문이 아니다', () => {
  assert.deepEqual(specifiers('view/cells.ts', "import { x } from '../query/inner/index.ts';"), ['../query/inner/index.ts']);
});

test('같은 모듈 안에서는 index.ts 가 아닌 파일도 가져올 수 있다', () => {
  assert.deepEqual(specifiers('query/index.ts', "export { createMatrix } from './matrix.ts';"), []);
});

test('모듈의 index.ts 도 그 모듈이 가져올 수 있는 모듈만 가져온다', () => {
  assert.deepEqual(specifiers('query/index.ts', "export * from '../view/index.ts';"), ['../view/index.ts']);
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
  assert.deepEqual(specifiers('index.ts', "export { createEngine } from './engine/index.ts';"), []);
});

test('문장 속의 import 낱말은 위반이 아니다', () => {
  const text = "throw new Error(`cannot find; import it from 'query' first`);\n// we import cells from 'the caller'";

  assert.deepEqual(specifiers('query/cell.ts', text), []);
});

test('템플릿 문자열로 쓴 동적 import 도 검사한다', () => {
  assert.deepEqual(specifiers('query/c.ts', 'await import(`../view/c.ts`);'), ['../view/c.ts']);
});

test('주석이 낀 동적 import 도 검사한다', () => {
  assert.deepEqual(specifiers('query/c.ts', "await import(/* x */ '../view/c.ts');"), ['../view/c.ts']);
});

test('import 절에 주석이 있어도 검사한다', () => {
  assert.deepEqual(specifiers('query/b.ts', "import { a } // it's\nfrom '../view/b.ts';"), ['../view/b.ts']);
});

test('타입 자리의 import 형식도 검사한다', () => {
  assert.deepEqual(specifiers('query/b.ts', "type X = import('../view/b.ts').Y;"), ['../view/b.ts']);
});

test('경로를 알 수 없는 동적 import 는 위반이다', () => {
  assert.deepEqual(specifiers('query/c.ts', 'await import(`../${name}.ts`);\nawait import(name);'), [
    '동적 import',
    '동적 import',
  ]);
});

test('.ts 가 아닌 파일은 위반이다', () => {
  assert.deepEqual(specifiers('query/b.mts', 'export const x = 1;'), ['query/b.mts']);
  assert.deepEqual(specifiers('query/c.js', 'export const x = 1;'), ['query/c.js']);
  assert.deepEqual(specifiers('view/d.tsx', 'export const x = 1;'), ['view/d.tsx']);
});

test('src 바로 아래에는 공개 진입점만 둘 수 있다', () => {
  assert.deepEqual(specifiers('helpers.ts', 'export const x = 1;'), ['helpers.ts']);
});

test('엔진의 소스는 모듈 표를 지킨다', async () => {
  assert.deepEqual(findViolations(await readSources()), []);
});

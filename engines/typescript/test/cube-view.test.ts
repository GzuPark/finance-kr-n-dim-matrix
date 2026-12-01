import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createView, QueryError } from '../src/index.ts';
import type { CubeQuery } from '../src/index.ts';
import { DATE, fakeSource, RATE, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';

const SMALL: Axes = { accounts: ['a', 'b'], products: ['p', 'q'], combination: ['m', 'n'], plate: ['fee'] };
const view = createView(fakeSource(SMALL, () => valued(RATE)));
const cubeIn = (shown?: unknown) => view.cube({ date: DATE, ...(shown !== undefined && { view: shown }) } as CubeQuery);

const problemsOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof QueryError, 'QueryError 가 아닌 것이 던져짐');
    return error.problems;
  }
  return assert.fail('던져지지 않음');
};

test('보기를 적지 않으면 전체이다', () => {
  assert.deepStrictEqual(cubeIn().view, { mode: 'full' });
});

test('전체를 적으면 적지 않은 것과 같은 큐브이다', () => {
  assert.deepStrictEqual(cubeIn({ mode: 'full' }), cubeIn());
});

test('전체 보기에서는 어느 칸도 흐리지 않고 이름표와 시선이 없다', () => {
  const cube = cubeIn();

  assert.ok(cube.cells.every((cell) => cell.dimmed === false && cell.label === undefined));
  assert.deepStrictEqual(cube.headers, []);
  assert.equal(cube.focus, undefined);
  assert.ok(!('focus' in cube));
});

const MALFORMED: readonly (readonly [string, unknown])[] = [
  ['null', null],
  ['문자열', 'full'],
  ['모드가 없음', {}],
  ['모르는 모드', { mode: 'back' }],
  ['단면에 축이 없음', { mode: 'slice', id: 'a' }],
  ['모르는 축', { mode: 'slice', axis: 'plate', id: 'a' }],
  ['정면에 id 가 없음', { mode: 'front', axis: 'account' }],
  ['문자열이 아닌 id', { mode: 'front', axis: 'account', id: 3 }],
];

for (const [name, bad] of MALFORMED) {
  test(`보기가 ${name} 이면 view 의 인자 오류이다`, () => {
    assert.deepStrictEqual(
      problemsOf(() => cubeIn(bad)).map(({ code, key, expected }: { code: string; key?: string; expected?: string }) => ({ code, key, expected })),
      [{ code: 'invalid_argument', key: 'view', expected: 'CubeView' }],
    );
  });
}

test('보기가 잘못되면 격자를 읽어 본 뒤 보기의 문제를 알린다', () => {
  const asked: unknown[] = [];
  const source = fakeSource(SMALL, () => valued(RATE), asked as never);

  assert.throws(() => createView(source).cube({ date: DATE, view: null } as unknown as CubeQuery), (error) => error instanceof QueryError && error.problems.length === 1 && error.problems[0]?.code === 'invalid_argument' && 'key' in error.problems[0] && error.problems[0].key === 'view');
  assert.deepStrictEqual(asked, [{ date: DATE }]);
});

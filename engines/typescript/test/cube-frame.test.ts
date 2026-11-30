import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createView } from '../src/index.ts';
import type { CubeCell, CubeModel, CubeView, Point } from '../src/index.ts';
import { DATE, fakeSource, RATE, stated, valued } from './support/cube-source.ts';
import type { Answer, Axes } from './support/cube-source.ts';

/** Half the edge of a block. */
const BLOCK_HALF = 0.4;

const AXES: Axes = { accounts: ['a', 'b', 'c', 'd'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'o'], plate: ['fee'] };
const cubeOf = (answer: Answer, shown?: CubeView, axes = AXES): CubeModel => createView(fakeSource(axes, answer)).cube({ date: DATE, ...(shown && { view: shown }) });

const everywhere: Answer = () => valued(RATE);
const insideOnly: Answer = (account, product, metric) =>
  ['b', 'c'].includes(account) && ['p', 'q'].includes(product ?? '') && ['n', 'o'].includes(metric) ? valued(RATE) : stated('not_applicable');
const nowhere: Answer = () => stated('not_applicable');

const blocksOf = (cube: CubeModel): CubeCell[] => cube.cells.filter((cell) => cell.shape === 'block' && cell.product !== undefined);
const COORDINATES = [0, 1, 2] as const;
const sizeOf = ({ min, max }: { readonly min: Point; readonly max: Point }): Point => [max[0] - min[0], max[1] - min[1], max[2] - min[2]];

test('틀은 모든 블록의 면에서 떨어진 채 블록을 감싼다', () => {
  const cube = cubeOf(everywhere);
  const frame = cube.frame!;

  for (const block of blocksOf(cube)) {
    for (const axis of COORDINATES) {
      assert.ok(block.at[axis] - frame.min[axis] > BLOCK_HALF, `${block.account}/${block.product}/${block.metric} 의 ${axis}축 아래쪽 면`);
      assert.ok(frame.max[axis] - block.at[axis] > BLOCK_HALF, `${block.account}/${block.product}/${block.metric} 의 ${axis}축 위쪽 면`);
    }
  }
});

test('틀은 가장 바깥 블록에서 여섯 방향으로 같은 거리만큼 떨어져 있다', () => {
  const cube = cubeOf(insideOnly);
  const frame = cube.frame!;
  const gaps = COORDINATES.flatMap((axis) => {
    const centres = blocksOf(cube).map((block) => block.at[axis]);
    return [Math.min(...centres) - frame.min[axis], frame.max[axis] - Math.max(...centres)];
  });

  assert.ok(gaps.every((gap) => Math.abs(gap - gaps[0]!) < 1e-9), gaps.join());
});

test('틀은 블록의 면에서 반 칸도 떨어지지 않는다', () => {
  const cube = cubeOf(everywhere);
  const frame = cube.frame!;
  const nearest = Math.min(...blocksOf(cube).map((block) => Math.min(block.at[0] - frame.min[0], frame.max[0] - block.at[0])));

  assert.ok(nearest - BLOCK_HALF < 0.5);
});

test('바깥 칸이 비어 있으면 틀은 그만큼 줄어든다', () => {
  const full = sizeOf(cubeOf(everywhere).frame!);
  const inner = sizeOf(cubeOf(insideOnly).frame!);

  assert.deepStrictEqual(
    COORDINATES.map((axis) => full[axis] - inner[axis]),
    [2, 1, 1],
  );
});

test('블록이 하나뿐이면 틀은 그 블록을 감싸는 작은 상자이다', () => {
  const only: Answer = (account, product, metric) => (account === 'b' && product === 'q' && metric === 'n' ? valued(RATE) : stated('not_applicable'));
  const cube = cubeOf(only);
  const [block] = blocksOf(cube);
  const size = sizeOf(cube.frame!);

  assert.equal(blocksOf(cube).length, 1);
  assert.ok(size.every((length) => Math.abs(length - size[0]!) < 1e-9 && length > 2 * BLOCK_HALF));
  assert.ok(COORDINATES.every((axis) => Math.abs((cube.frame!.min[axis] + cube.frame!.max[axis]) / 2 - block!.at[axis]) < 1e-9));
});

test('큐브 전체 보기와 단면을 꺼낸 보기의 틀이 같다', () => {
  const whole = cubeOf(insideOnly).frame;
  assert.ok(whole);
  const slices: readonly CubeView[] = [
    { mode: 'slice', axis: 'account', id: 'b' },
    { mode: 'slice', axis: 'product', id: 'p' },
    { mode: 'slice', axis: 'metric', id: 'n' },
    { mode: 'slice', axis: 'metric', id: 'fee' },
  ];

  for (const shown of slices) assert.deepStrictEqual(cubeOf(insideOnly, shown).frame, whole, JSON.stringify(shown));
});

test('꺼낸 단면은 틀 밖에 선다', () => {
  const cube = cubeOf(everywhere, { mode: 'slice', axis: 'product', id: 'p' });
  const frame = cube.frame!;
  const pulled = cube.cells.filter((cell) => !cell.dimmed);

  assert.ok(pulled.length > 0);
  assert.ok(pulled.every((cell) => cell.at[1] - BLOCK_HALF > frame.max[1]));
});

test('계좌 단위 항목의 칸은 단면에 함께 나와도 틀을 키우지 않는다', () => {
  const withPlate = cubeOf(everywhere, { mode: 'slice', axis: 'account', id: 'a' }).frame;
  const without = cubeOf(everywhere, undefined, { ...AXES, plate: [] }).frame;

  assert.ok(withPlate);
  assert.deepStrictEqual(withPlate, without);
});

test('정면 보기에는 틀도 축도 없다', () => {
  const cube = cubeOf(everywhere, { mode: 'front', axis: 'account', id: 'a' });

  assert.ok(!('frame' in cube));
  assert.deepStrictEqual(cube.axes, []);
});

test('블록이 하나도 없으면 틀도 축도 없다', () => {
  const cube = cubeOf(nowhere);

  assert.ok(!('frame' in cube));
  assert.deepStrictEqual(cube.axes, []);
});

test('계좌를 하나도 넣지 않으면 틀도 축도 없다', () => {
  const cube = createView(fakeSource(AXES, everywhere)).cube({ date: DATE, accounts: [] });

  assert.ok(!('frame' in cube));
  assert.deepStrictEqual(cube.axes, []);
});

test('블록이 있으면 축은 계좌, 상품, 항목의 차례로 고정된 제목을 가진다', () => {
  assert.deepStrictEqual(cubeOf(insideOnly).axes.map(({ axis, text }) => [axis, text]), [
    ['account', '계좌'],
    ['product', '상품'],
    ['metric', '항목'],
  ]);
});

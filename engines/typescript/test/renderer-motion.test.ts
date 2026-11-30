import assert from 'node:assert/strict';
import { test } from 'node:test';

import { begin, ease, finished, frameAt, retarget } from '../src/renderer/motion.ts';
import type { Frame } from '../src/renderer/motion.ts';

const POSE = { target: [0, 0, 0], direction: [0, 0, 1], distance: 10, up: [0, 1, 0] } as const;

const frame = (cells: Record<string, { at: readonly [number, number, number]; fade: number }>, pose: Frame['pose'] = POSE): Frame => ({ cells: new Map(Object.entries(cells)), pose });

const FROM = frame({ a: { at: [0, 0, 0], fade: 0 }, b: { at: [1, 0, 0], fade: 1 } });
const TO = frame({ a: { at: [0, 0, 4], fade: 1 }, b: { at: [1, 0, 0], fade: 0 } }, { target: [2, 0, 0], direction: [0, 1, 0], distance: 20, up: [0, 0, -1] });
const DURATION = 450;

const near = (a: readonly number[], b: readonly number[]) => a.every((value, index) => Math.abs(value - (b[index] as number)) < 1e-9);

test('움직임이 시작될 때는 처음 모습이다', () => {
  const now = frameAt(begin(FROM, TO, 100, DURATION), 100);
  assert.deepEqual(now.cells.get('a'), { at: [0, 0, 0], fade: 0 });
  assert.deepEqual(now.pose.target, [0, 0, 0]);
});

test('움직임의 절반에서 자리와 흐림과 시점이 가운데이다', () => {
  const now = frameAt(begin(FROM, TO, 100, DURATION), 100 + DURATION / 2);
  assert.ok(near(now.cells.get('a')?.at ?? [], [0, 0, 2]));
  assert.ok(Math.abs((now.cells.get('a')?.fade ?? NaN) - 0.5) < 1e-9);
  assert.ok(near(now.pose.target, [1, 0, 0]));
  assert.ok(Math.abs(now.pose.distance - 15) < 1e-9);
});

test('시점의 방향은 움직이는 내내 길이가 1이다', () => {
  const movement = begin(FROM, TO, 0, DURATION);
  for (const t of [0, 90, 225, 360, 450]) {
    const [x, y, z] = frameAt(movement, t).pose.direction;
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9);
  }
});

test('끝나면 마지막 모습이고 그 뒤로도 그대로이다', () => {
  const movement = begin(FROM, TO, 0, DURATION);
  assert.deepEqual(frameAt(movement, DURATION), TO);
  assert.deepEqual(frameAt(movement, DURATION * 10), TO);
  assert.equal(finished(movement, DURATION - 1), false);
  assert.equal(finished(movement, DURATION), true);
});

test('시작 전의 시각이어도 처음 모습이다', () => {
  assert.deepEqual(frameAt(begin(FROM, TO, 100, DURATION), 50).cells.get('a'), { at: [0, 0, 0], fade: 0 });
});

test('시간이 0이면 곧바로 마지막 모습이다', () => {
  const movement = begin(FROM, TO, 100, 0);
  assert.deepEqual(frameAt(movement, 100), TO);
  assert.equal(finished(movement, 100), true);
});

const GONE = 2;
const PLAIN = frame({ a: { at: [0, 0, 0], fade: 0 } });

test('새 칸은 마지막 자리에서 보이지 않는 데서 시작해 서서히 나타난다', () => {
  const to = frame({ a: { at: [0, 0, 0], fade: 0 }, c: { at: [5, 5, 5], fade: 0 } });
  const movement = begin(PLAIN, to, 0, DURATION);

  assert.deepEqual(frameAt(movement, 0).cells.get('c'), { at: [5, 5, 5], fade: GONE });
  assert.deepEqual(frameAt(movement, DURATION / 2).cells.get('c'), { at: [5, 5, 5], fade: GONE / 2 });
  assert.deepEqual(frameAt(movement, DURATION).cells.get('c'), { at: [5, 5, 5], fade: 0 });
});

test('사라지는 칸은 제자리에서 서서히 옅어지다 끝나면 나오지 않는다', () => {
  const from = frame({ a: { at: [0, 0, 0], fade: 0 }, b: { at: [1, 0, 0], fade: 0 } });
  const movement = begin(from, PLAIN, 0, DURATION);

  assert.deepEqual(frameAt(movement, 0).cells.get('b'), { at: [1, 0, 0], fade: 0 });
  assert.deepEqual(frameAt(movement, DURATION / 2).cells.get('b'), { at: [1, 0, 0], fade: GONE / 2 });
  assert.equal(frameAt(movement, DURATION).cells.has('b'), false);
});

test('이미 흐린 칸이 사라질 때는 그 흐림에서 이어서 옅어진다', () => {
  const from = frame({ b: { at: [1, 0, 0], fade: 1 } });
  const middle = frameAt(begin(from, frame({}), 0, DURATION), DURATION / 2);

  assert.equal(middle.cells.get('b')?.fade, 1.5);
});

test('반쯤 나타난 칸이 새 목표에 없으면 그 불투명도에서 사라지기 시작한다', () => {
  const first = begin(PLAIN, frame({ a: { at: [0, 0, 0], fade: 0 }, c: { at: [5, 5, 5], fade: 0 } }), 0, DURATION);
  const seen = frameAt(first, DURATION / 2).cells.get('c');
  const second = retarget(first, DURATION / 2, PLAIN, DURATION);

  assert.deepEqual(frameAt(second, DURATION / 2).cells.get('c'), seen);
  assert.ok((frameAt(second, DURATION / 2 + 100).cells.get('c')?.fade ?? 0) > (seen?.fade ?? 0));
  assert.equal(frameAt(second, DURATION / 2 + DURATION).cells.has('c'), false);
});

test('시간이 0이면 나타나는 칸은 곧바로 있고 사라지는 칸은 곧바로 없다', () => {
  const movement = begin(frame({ b: { at: [1, 0, 0], fade: 0 } }), frame({ c: { at: [5, 5, 5], fade: 0 } }), 0, 0);
  const now = frameAt(movement, 0);

  assert.deepEqual(now.cells.get('c'), { at: [5, 5, 5], fade: 0 });
  assert.equal(now.cells.has('b'), false);
});

test('움직임은 갈수록 빠르다가 느려진다', () => {
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  assert.ok(Math.abs(ease(0.5) - 0.5) < 1e-9);
  assert.ok(ease(0.1) < 0.1);
  assert.ok(ease(0.9) > 0.9);
  let last = 0;
  for (let step = 1; step <= 20; step += 1) {
    const value = ease(step / 20);
    assert.ok(value >= last);
    last = value;
  }
});

test('움직이는 중에 다시 정하면 그때 보이던 모습에서 이어서 시작한다', () => {
  const first = begin(FROM, TO, 0, DURATION);
  const seen = frameAt(first, 150);
  const next = frame({ a: { at: [9, 9, 9], fade: 0 }, b: { at: [1, 0, 0], fade: 1 } });
  const second = retarget(first, 150, next, DURATION);
  const resumed = frameAt(second, 150);
  assert.ok(near(resumed.cells.get('a')?.at ?? [], seen.cells.get('a')?.at ?? []));
  assert.equal(resumed.cells.get('a')?.fade, seen.cells.get('a')?.fade);
  assert.ok(near(resumed.pose.target, seen.pose.target));
  assert.ok(near(resumed.pose.direction, seen.pose.direction));
  assert.equal(resumed.pose.distance, seen.pose.distance);
  assert.deepEqual(frameAt(second, 150 + DURATION), next);
});

test('다시 정한 움직임은 예전의 마지막 모습으로 가지 않는다', () => {
  const first = begin(FROM, TO, 0, DURATION);
  const next = frame({ a: { at: [9, 9, 9], fade: 0 } });
  const second = retarget(first, 150, next, DURATION);
  assert.notDeepEqual(frameAt(second, 300).cells.get('a'), TO.cells.get('a'));
});

test('이미 끝난 움직임에서 다시 정하면 마지막 모습에서 시작한다', () => {
  const first = begin(FROM, TO, 0, DURATION);
  const next = frame({ a: { at: [9, 9, 9], fade: 0 } });
  const second = retarget(first, 5000, next, DURATION);
  assert.deepEqual(frameAt(second, 5000).cells.get('a'), TO.cells.get('a'));
});

test('반대 방향으로 돌아도 시점이 한 점으로 모이지 않는다', () => {
  const back = frame({}, { target: [0, 0, 0], direction: [0, 0, -1], distance: 10, up: [0, 1, 0] });
  const now = frameAt(begin(frame({}), back, 0, DURATION), DURATION / 2);
  const [x, y, z] = now.pose.direction;
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9);
  assert.ok(Math.abs(z) < 1e-9, '반 바퀴의 가운데는 옆을 본다');
});

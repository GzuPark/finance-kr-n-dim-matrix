import assert from 'node:assert/strict';
import { test } from 'node:test';

import { afterLock, afterReset, afterResize, afterShow, afterUserMove, START } from '../src/renderer/camera-intent.ts';
import type { CameraState, Drawn } from '../src/renderer/camera-intent.ts';
import type { CameraPose } from '../src/renderer/motion.ts';

const pose = (direction: CameraPose['direction'], distance = 10): CameraPose => ({ target: [0, 0, 0], direction, distance, up: [0, 1, 0] });
const TURNED = pose([0.6, 0.8, 0]);
const WHOLE = 'whole';
const SLICE = 'slice';
const FRONT = 'front';
const still = (at: CameraPose): Drawn => ({ at, heading: undefined });

/** The state after showing the whole cube and settling there. */
const whole = (): CameraState => afterShow(START, { mode: 'full', key: WHOLE, drawn: undefined }).state;

test('첫 그림은 기본 방향으로 맞춘다', () => {
  assert.deepEqual(afterShow(START, { mode: 'full', key: WHOLE, drawn: undefined }).placement, { kind: 'fit', direction: undefined });
});

test('전체에서 단면으로 가면 보던 방향으로 새 범위에 맞춘다', () => {
  assert.deepEqual(afterShow(whole(), { mode: 'slice', key: SLICE, drawn: still(TURNED) }).placement, { kind: 'fit', direction: TURNED.direction });
});

test('범위가 같으면 시점을 그대로 두고 누가 정한 시점인지도 그대로이다', () => {
  const moved = afterUserMove(afterShow(whole(), { mode: 'slice', key: SLICE, drawn: still(TURNED) }).state);
  const next = afterShow(moved, { mode: 'slice', key: SLICE, drawn: still(TURNED) });

  assert.deepEqual(next.placement, { kind: 'pose', pose: TURNED });
  assert.equal(next.state.intent, 'user');
});

test('정면에 들어가면 면을 마주 보고 나오면 범위가 같을 때 들어가기 전의 시점으로 돌아간다', () => {
  const slice = afterShow(whole(), { mode: 'slice', key: SLICE, drawn: still(TURNED) }).state;
  const front = afterShow(slice, { mode: 'front', key: FRONT, drawn: still(TURNED) });

  assert.deepEqual(front.placement, { kind: 'fit', direction: undefined });
  assert.deepEqual(afterShow(front.state, { mode: 'slice', key: SLICE, drawn: still(pose([1, 0, 0])) }).placement, { kind: 'pose', pose: TURNED });
});

test('정면을 나올 때 범위가 달라졌으면 들어가기 전의 방향으로 새로 맞춘다', () => {
  const front = afterShow(whole(), { mode: 'front', key: FRONT, drawn: still(TURNED) }).state;

  assert.deepEqual(afterShow(front, { mode: 'slice', key: SLICE, drawn: still(pose([1, 0, 0])) }).placement, { kind: 'fit', direction: TURNED.direction });
});

test('사용자가 움직인 뒤 가로세로 비가 바뀌면 확대 한도만 고친다', () => {
  assert.equal(afterResize(afterUserMove(whole()), 1, 2, TURNED).change, 'limits');
});

test('가로세로 비가 그대로이면 아무것도 하지 않는다', () => {
  assert.equal(afterResize(whole(), 2, 2, TURNED).change, 'none');
});

test('시작 시점으로 되돌리면 기본 방향으로 맞추고 사용자가 움직인 것을 잊는다', () => {
  const reset = afterReset(afterUserMove(whole()));

  assert.deepEqual(reset.placement, { kind: 'fit', direction: undefined });
  assert.equal(reset.state.intent, 'fitted');
});

test('정면에서 잠그면 사용자가 움직였을 때만 면을 다시 마주 본다', () => {
  const front = afterShow(whole(), { mode: 'front', key: FRONT, drawn: still(TURNED) }).state;

  assert.equal(afterLock(front, true).placement, undefined);
  assert.equal(afterLock(afterUserMove(front), false).placement, undefined);
  assert.deepEqual(afterLock(afterUserMove(front), true).placement, { kind: 'fit', direction: undefined });
  assert.equal(afterLock(afterUserMove(whole()), true).placement, undefined);
});

const HALFWAY = pose([0.3, 0.9, 0.3], 12);
const moving = (at: CameraPose, heading: CameraPose): Drawn => ({ at, heading });

test('움직이는 중에 범위가 같은 보기로 다시 바꾸면 움직임이 가던 시점으로 간다', () => {
  const slice = afterShow(whole(), { mode: 'slice', key: SLICE, drawn: still(TURNED) }).state;

  assert.deepEqual(afterShow(slice, { mode: 'slice', key: SLICE, drawn: moving(HALFWAY, TURNED) }).placement, { kind: 'pose', pose: TURNED });
});

test('움직이는 중에 정면에 들어가면 움직임이 가던 시점을 기억한다', () => {
  const slice = afterShow(whole(), { mode: 'slice', key: SLICE, drawn: still(TURNED) }).state;
  const front = afterShow(slice, { mode: 'front', key: FRONT, drawn: moving(HALFWAY, TURNED) }).state;

  assert.deepEqual(afterShow(front, { mode: 'slice', key: SLICE, drawn: still(pose([1, 0, 0])) }).placement, { kind: 'pose', pose: TURNED });
});

test('움직이는 중에 범위가 바뀌면 움직임이 가던 방향으로 맞춘다', () => {
  assert.deepEqual(afterShow(whole(), { mode: 'slice', key: SLICE, drawn: moving(HALFWAY, TURNED) }).placement, { kind: 'fit', direction: TURNED.direction });
});

test('보던 방향으로 단면에 맞춘 뒤 가로세로 비가 바뀌면 지금 방향으로 다시 맞춘다', () => {
  const slice = afterShow(whole(), { mode: 'slice', key: SLICE, drawn: still(TURNED) }).state;

  assert.deepEqual(afterResize(slice, 1, 2, TURNED).change, { kind: 'fit', direction: TURNED.direction });
});

test('사용자가 움직인 시점으로 정면에서 돌아오면 가로세로 비가 바뀌어도 확대 한도만 고친다', () => {
  const moved = afterUserMove(afterShow(whole(), { mode: 'slice', key: SLICE, drawn: still(TURNED) }).state);
  const front = afterShow(moved, { mode: 'front', key: FRONT, drawn: still(TURNED) }).state;
  const back = afterShow(front, { mode: 'slice', key: SLICE, drawn: still(pose([1, 0, 0])) }).state;

  assert.equal(afterResize(back, 1, 2, TURNED).change, 'limits');
});

test('처음 그린 것이 정면이면 정면을 나올 때 기본 방향으로 맞춘다', () => {
  const front = afterShow(START, { mode: 'front', key: FRONT, drawn: undefined }).state;
  const facing = pose([0, 1, 0]);

  assert.deepEqual(afterShow(front, { mode: 'slice', key: SLICE, drawn: still(facing) }).placement, { kind: 'fit', direction: undefined });
});

test('정면에서 사용자가 돌리거나 확대했으면 가로세로 비가 바뀌어도 확대 한도만 고친다', () => {
  const front = afterShow(whole(), { mode: 'front', key: FRONT, drawn: still(TURNED) }).state;

  assert.equal(afterResize(afterUserMove(front), 1, 2, TURNED).change, 'limits');
});

test('정면에서 면을 마주 보는 채이면 가로세로 비가 바뀔 때 다시 마주 보도록 맞춘다', () => {
  const front = afterShow(whole(), { mode: 'front', key: FRONT, drawn: still(TURNED) }).state;

  const { change } = afterResize(front, 1, 2, TURNED);
  assert.ok(typeof change === 'object' && change.kind === 'fit');
});

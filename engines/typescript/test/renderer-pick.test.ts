import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLICK_SLOP, createClick, frontmost, isClick, TOUCH_SLOP } from '../src/renderer/pick.ts';

const at = (x: number, y: number, pointerId = 1, pointerType = 'mouse') => ({ pointerId, pointerType, x, y });

test('같은 자리에서 눌렀다 떼면 누름이다', () => {
  assert.equal(isClick(at(10, 20), at(10, 20)), true);
});

test('조금 흔들려도 누름이다', () => {
  assert.equal(isClick(at(10, 20), at(11, 22)), true);
});

test('여러 픽셀 끌었으면 누름이 아니다', () => {
  assert.equal(isClick(at(10, 20), at(10 + CLICK_SLOP * 2, 20)), false);
});

test('거리가 딱 한계이면 누름이 아니다', () => {
  assert.equal(isClick(at(0, 0), at(CLICK_SLOP, 0)), false);
});

test('가로세로로 나뉜 거리가 아니라 대각선 거리로 잰다', () => {
  assert.equal(isClick(at(0, 0), at(CLICK_SLOP * 0.8, CLICK_SLOP * 0.8)), false);
});

test('다른 포인터가 뗐으면 누름이 아니다', () => {
  assert.equal(isClick(at(10, 20, 1), at(10, 20, 2)), false);
});

test('손가락은 마우스보다 더 흔들려도 누름이다', () => {
  const moved = (CLICK_SLOP + TOUCH_SLOP) / 2;

  assert.equal(isClick(at(0, 0, 1, 'touch'), at(moved, 0, 1, 'touch')), true);
  assert.equal(isClick(at(0, 0, 1, 'mouse'), at(moved, 0, 1, 'mouse')), false);
  assert.equal(isClick(at(0, 0, 1, 'pen'), at(moved, 0, 1, 'pen')), false);
});

test('손가락도 한계만큼 움직이면 누름이 아니다', () => {
  assert.equal(isClick(at(0, 0, 1, 'touch'), at(TOUCH_SLOP, 0, 1, 'touch')), false);
});

test('단단한 블록이 흐린 블록보다 가까우면 단단한 블록을 맞힌다', () => {
  assert.equal(frontmost(3, 5), 'solid');
});

test('흐린 블록이 단단한 블록보다 가까우면 흐린 블록을 맞힌다', () => {
  assert.equal(frontmost(5, 3), 'faint');
});

test('한쪽만 맞으면 그쪽을 맞힌다', () => {
  assert.equal(frontmost(5, undefined), 'solid');
  assert.equal(frontmost(undefined, 5), 'faint');
});

test('아무것도 맞지 않으면 맞힌 것이 없다', () => {
  assert.equal(frontmost(undefined, undefined), undefined);
});

type PointerInit = { readonly pointerId?: number; readonly isPrimary?: boolean; readonly button?: number; readonly pointerType?: string; readonly x?: number; readonly y?: number };

/** A canvas at the page's top-left that only dispatches events, and what `createClick` told. */
function fakeCanvas() {
  const target = new EventTarget();
  const canvas = Object.assign(target, { getBoundingClientRect: () => ({ left: 0, top: 0 }) }) as unknown as HTMLCanvasElement;
  const fire = (type: string, { pointerId = 1, isPrimary = true, button = 0, pointerType = 'mouse', x = 10, y = 20 }: PointerInit = {}) =>
    target.dispatchEvent(Object.assign(new Event(type), { pointerId, isPrimary, button, pointerType, clientX: x, clientY: y }));
  return { canvas, fire };
}

test('움직이는 중에 시작한 누름은 움직임이 뗄 때 끝났어도 알리지 않는다', () => {
  const { canvas, fire } = fakeCanvas();
  let moving = true;
  const heard: unknown[] = [];
  createClick(canvas, () => moving, (x, y) => heard.push([x, y]));

  fire('pointerdown');
  moving = false;
  fire('pointerup');

  assert.deepEqual(heard, []);
});

test('제자리에서 눌렀다 떼면 뗀 자리를 canvas 기준으로 알린다', () => {
  const { canvas, fire } = fakeCanvas();
  const heard: unknown[] = [];
  createClick(canvas, () => false, (x, y) => heard.push([x, y]));

  fire('pointerdown', { x: 10, y: 20 });
  fire('pointerup', { x: 11, y: 21 });

  assert.deepEqual(heard, [[11, 21]]);
});

/** `createClick` on a fake canvas at rest, and the places it told. */
function clickOn() {
  const { canvas, fire } = fakeCanvas();
  const heard: unknown[] = [];
  const click = createClick(canvas, () => false, (x, y) => heard.push([x, y]));
  return { fire, heard, click };
}

test('기본 포인터가 아닌 포인터의 누름은 알리지 않는다', () => {
  const { fire, heard } = clickOn();

  fire('pointerdown', { pointerId: 2, isPrimary: false });
  fire('pointerup', { pointerId: 2, isPrimary: false });

  assert.deepEqual(heard, []);
});

test('주 버튼이 아닌 버튼의 누름은 알리지 않는다', () => {
  const { fire, heard } = clickOn();

  fire('pointerdown', { button: 2 });
  fire('pointerup', { button: 2 });

  assert.deepEqual(heard, []);
});

test('누르는 동안 둘째 손가락이 닿으면 어느 손가락을 떼어도 알리지 않는다', () => {
  const { fire, heard } = clickOn();

  fire('pointerdown', { pointerId: 1, pointerType: 'touch' });
  fire('pointerdown', { pointerId: 2, isPrimary: false, pointerType: 'touch' });
  fire('pointerup', { pointerId: 2, isPrimary: false, pointerType: 'touch' });
  fire('pointerup', { pointerId: 1, pointerType: 'touch' });

  assert.deepEqual(heard, []);
});

test('누르는 동안 한계 넘게 움직였으면 제자리로 돌아와 떼도 알리지 않는다', () => {
  const { fire, heard } = clickOn();

  fire('pointerdown', { x: 0, y: 0 });
  fire('pointermove', { x: CLICK_SLOP * 4, y: 0 });
  fire('pointermove', { x: 0, y: 0 });
  fire('pointerup', { x: 0, y: 0 });

  assert.deepEqual(heard, []);
});

test('누르는 중에 포인터가 취소되면 떼도 알리지 않는다', () => {
  const { fire, heard } = clickOn();

  fire('pointerdown');
  fire('pointercancel');
  fire('pointerup');

  assert.deepEqual(heard, []);
});

test('풀고 나면 canvas의 누름을 듣지 않는다', () => {
  const { fire, heard, click } = clickOn();

  click.dispose();
  fire('pointerdown');
  fire('pointerup');

  assert.deepEqual(heard, []);
});

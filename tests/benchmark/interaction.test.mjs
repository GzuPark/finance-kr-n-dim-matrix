import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answered, interactionValues, quietFor } from '../../tools/benchmark/items/interaction.mjs';

const draw = (at, frame = null) => ({ at, method: 'drawElementsInstanced', target: 'canvas', frame });
const marks = {
  inputs: [
    { type: 'pointerdown', at: 90 },
    { type: 'change', at: 95 },
    { type: 'change', at: 100 },
  ],
  draws: [draw(50), draw(101), draw(110, 0), draw(118, 1), draw(560, 2)],
  frames: [
    { time: 108, start: 109, end: 111 },
    { time: 116, start: 117, end: 119 },
    { time: 558, start: 559, end: 561 },
  ],
  tips: [],
};

test('the times are measured from the first start event after the operation began, ignoring earlier input', () => {
  const values = interactionValues(marks, { start: 'change', motion: true }, 97);

  assert.equal(values.start, 100);
  assert.equal(values.inHandler, 1);
  assert.equal(values.end, 460);
});

test('an operation with motion keeps its first changed frame and the time that frame began, which can come before the event', () => {
  const early = { ...marks, frames: [{ time: 97.5, start: 109, end: 111 }, ...marks.frames.slice(1)] };
  const values = interactionValues(early, { start: 'change', motion: true }, 97);

  assert.equal(values.firstFrame, 10);
  assert.equal(values.firstFrameTime, -2.5);
});

test('an operation without motion has no first changed frame', () => {
  const values = interactionValues(marks, { start: 'change', motion: false }, 97);

  assert.equal(values.firstFrame, null);
  assert.equal(values.firstFrameTime, null);
});

test('the tooltip is measured when the operation asks for it, from the start to when it showed', () => {
  assert.equal(interactionValues({ ...marks, tips: [80, 104.5] }, { start: 'change', motion: false, tip: true }, 97).tip, 4.5);
});

test('an operation that does not ask for the tooltip has none, even when it showed', () => {
  assert.equal(interactionValues({ ...marks, tips: [80, 104.5] }, { start: 'change', motion: false }, 97).tip, null);
});

test('an operation whose start event never came, or that drew nothing after it, is refused', () => {
  assert.throws(() => interactionValues(marks, { start: 'click', motion: false }, 97), /no click/);
  assert.throws(() => interactionValues({ ...marks, draws: [draw(50)] }, { start: 'change', motion: false }, 97), /drew nothing/);
});

test('the page has been quiet since its last draw or the end of its last frame', () => {
  assert.equal(quietFor(marks, 700), 139);
  assert.equal(quietFor({ ...marks, frames: [...marks.frames, { time: 600, start: 601, end: 603 }] }, 700), 97);
});

test('an operation that should show the tooltip and did not is refused, as when the pointer found no block', () => {
  assert.throws(() => interactionValues(marks, { start: 'change', motion: false, tip: true }, 97), /tooltip/);
});

test('a draw in the input handling is one outside any frame; an engine that first draws in a frame has none', () => {
  const deferred = { ...marks, draws: [draw(50), draw(110, 0), draw(118, 1)] };

  assert.equal(interactionValues(deferred, { start: 'change', motion: true }, 97).inHandler, null);
});

test('the page has answered an operation once its start event and a draw after it are recorded', () => {
  assert.equal(answered(marks, { start: 'change' }, 97), true);
  assert.equal(answered({ ...marks, draws: [draw(50)] }, { start: 'change' }, 97), false);
  assert.equal(answered(marks, { start: 'click' }, 97), false);
});

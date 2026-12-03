import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkView, frameValues } from '../../tools/benchmark/items/render.mjs';

const frame = (time, start, end) => ({ time, start, end });
const draw = (at, frame, target = 'canvas') => ({ at, method: 'drawElementsInstanced', target, frame });

test('each vsync in the window counts once, its callbacks added up, with its draws and the gap since the vsync before', () => {
  const frames = [frame(990, 991, 993), frame(1000, 1001, 1003), frame(1000, 1003.5, 1004), frame(1008, 1009, 1011), frame(1016, 1017, 1020)];
  const draws = [draw(992, 0), draw(1002, 1), draw(1002.5, 1), draw(1010, 3), draw(1018, 4)];

  const values = frameValues(frames, draws, 1000, 1016);

  assert.deepEqual(values.durations, [2.5, 2]);
  assert.deepEqual(values.intervals, [10, 8]);
  assert.deepEqual(values.draws, [2, 1]);
});

test('a run keeps the median and the 95th percentile of its frame times, interpolated between ranks', () => {
  const frames = Array.from({ length: 21 }, (_, index) => frame(index * 10, index * 10, index * 10 + index));

  const values = frameValues(frames, [], 0, 210);

  assert.equal(values.median, 10);
  assert.equal(values.p95, 19);
});

test('times are kept to the microsecond, finer than the clock the page reads', () => {
  const values = frameValues([frame(0, 0, 0), frame(8.3333333, 10.1234567, 12.4567891)], [], 0, 20);

  assert.deepEqual(values.durations, [0, 2.333]);
  assert.deepEqual(values.intervals, [null, 8.333]);
});

test('a window without a frame is refused, as when the view stopped the spin', () => {
  assert.throws(() => frameValues([frame(10, 10, 12)], [], 100, 200), /no frame/);
});

test('draws on the canvas and draws on another render target are counted apart', () => {
  const frames = [frame(0, 0, 1)];
  const draws = [draw(0.1, 0, 'framebuffer'), draw(0.2, 0, 'framebuffer'), draw(0.5, 0)];

  const values = frameValues(frames, draws, 0, 10);

  assert.deepEqual(values.draws, [1]);
  assert.deepEqual(values.offscreenDraws, [2]);
});

const slice = '?date=2026-01-01&view=slice&axis=account&id=general';

test('a page that shows the slice its address asks for is measured', () => {
  assert.doesNotThrow(() => checkView(slice, { axis: 'account', member: 'general', front: false }));
  assert.doesNotThrow(() => checkView('?date=2026-01-01', { axis: '', member: '', front: false }));
});

test('a page that shows another view than its address asks for is not measured', () => {
  assert.throws(() => checkView(slice, { axis: '', member: '', front: false }), /shows the view/);
  assert.throws(() => checkView(slice, { axis: 'account', member: 'isa', front: false }), /shows the view/);
  assert.throws(() => checkView('?date=2026-01-01', { axis: 'account', member: 'general', front: false }), /shows the view/);
});

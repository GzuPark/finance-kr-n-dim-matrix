import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BufferAttribute } from 'three';

import { CELL_EDGE, markKey, placedOf } from '../src/renderer/cells.ts';
import { createMarks, MARK_EDGE, MARK_FAINT } from '../src/renderer/marks.ts';
import { GONE_FADE } from '../src/renderer/motion.ts';
import { THEME_COLORS, TONE_COLOR } from '../src/renderer/palette.ts';
import type { CubeCell } from '../src/view/index.ts';

const VERTICES = 72;
const block = (at: CubeCell['at'], changed: boolean, dimmed = false): CubeCell => ({ account: 'a', product: 'p', metric: `m${at.join()}`, at, dimmed, changed, shape: 'block', tone: 'value' });
const empty = (at: CubeCell['at'], changed: boolean): CubeCell => ({ account: 'a', product: 'p', metric: `m${at.join()}`, at, dimmed: false, changed, shape: 'empty' });

const channels = (hex: string): number[] => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
const apart = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((value, index) => value - b[index]!)) / Math.sqrt(3);
const toneChannels = (hex: number): number[] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((value) => value / 255);

test('달라짐 테두리의 색은 두 테마에서 모든 칸의 색과 가리킴 윤곽선의 색과 뚜렷이 다르다', () => {
  for (const theme of ['dark', 'light'] as const) {
    const { changed, label } = THEME_COLORS[theme];
    assert.ok(apart(channels(changed), channels(label)) > 0.25, `${theme} label`);
    for (const [tone, hex] of Object.entries(TONE_COLOR)) assert.ok(apart(channels(changed), toneChannels(hex)) > 0.2, `${theme} ${tone}`);
  }
});

test('달라진 칸의 테두리는 선분 하나에 모이고 칸마다 겹친 상자 셋의 모서리다', () => {
  const cells = [block([0, 0, 0], true), block([1, 0, 0], false), empty([2, 0, 0], true)];
  const marks = createMarks(cells, '#ffcc00');
  marks.place(placedOf(cells, 'full'));

  assert.equal(marks.lines.geometry.drawRange.count, 2 * VERTICES);
});

test('값이 없는 칸이 달라졌어도 테두리가 있다', () => {
  const cells = [empty([4, 1, 2], true)];
  const marks = createMarks(cells, '#ffcc00');
  marks.place(placedOf(cells, 'full'));

  const position = marks.lines.geometry.getAttribute('position') as BufferAttribute;
  const xs = Array.from({ length: VERTICES }, (_, index) => position.getX(index));
  assert.equal(marks.lines.geometry.drawRange.count, VERTICES);
  assert.ok(Math.min(...xs) < 4 && Math.max(...xs) > 4);
});

test('테두리는 블록보다 조금 바깥에 있고 이웃한 칸의 테두리와 겹치지 않는다', () => {
  assert.ok(MARK_EDGE > CELL_EDGE);
  assert.ok(MARK_EDGE + 0.05 < 1);
  const cells = [block([0, 0, 0], true)];
  const marks = createMarks(cells, '#ffcc00');
  marks.place(placedOf(cells, 'full'));
  const position = marks.lines.geometry.getAttribute('position') as BufferAttribute;
  const xs = Array.from({ length: VERTICES }, (_, index) => position.getX(index));
  assert.ok(Math.max(...xs) > MARK_EDGE / 2 && Math.max(...xs) < 0.5);
});

test('테두리는 칸이 놓인 자리를 따라간다', () => {
  const cells = [block([0, 0, 0], true)];
  const marks = createMarks(cells, '#ffcc00');
  const moved = new Map(placedOf(cells, 'full'));
  moved.set(markKey(cells[0]!), { at: [10, 0, 0], fade: 0 });
  marks.place(moved);

  const position = marks.lines.geometry.getAttribute('position') as BufferAttribute;
  assert.ok(Array.from({ length: VERTICES }, (_, index) => position.getX(index)).every((x) => x > 9));
});

test('흐린 칸의 테두리는 단면에서 옅게 남고 정면에서는 없다', () => {
  const cells = [block([0, 0, 0], true, true), block([1, 0, 0], true)];
  const slice = createMarks(cells, '#ffcc00');
  slice.place(placedOf(cells, 'slice'));
  const alpha = slice.lines.geometry.getAttribute('markAlpha') as BufferAttribute;

  assert.equal(slice.lines.geometry.drawRange.count, 2 * VERTICES);
  assert.ok(Math.abs(alpha.getX(0) - MARK_FAINT) < 1e-6);
  assert.equal(alpha.getX(VERTICES), 1);

  const front = createMarks(cells, '#ffcc00');
  front.place(placedOf(cells, 'front'));
  assert.equal(front.lines.geometry.drawRange.count, VERTICES);
});

test('흐려지는 중인 테두리는 옅음에서 사라짐 사이만큼 옅다', () => {
  const cells = [block([0, 0, 0], true)];
  const marks = createMarks(cells, '#ffcc00');
  marks.place(new Map([[markKey(cells[0]!), { at: [0, 0, 0], fade: (1 + GONE_FADE) / 2 }]]));
  const alpha = marks.lines.geometry.getAttribute('markAlpha') as BufferAttribute;

  assert.ok(alpha.getX(0) > 0 && alpha.getX(0) < MARK_FAINT);
});

test('달라지지 않은 칸은 놓일 자리에 테두리 몫이 없다', () => {
  const cells = [block([0, 0, 0], false), empty([1, 0, 0], false)];

  assert.deepEqual([...placedOf(cells, 'full').keys()].filter((key) => key.startsWith('mark')), []);
});

test('테두리는 깊이를 따르고 쓰지 않아 가까운 블록 뒤에서 가려진다', () => {
  const marks = createMarks([block([0, 0, 0], true)], '#ffcc00');
  const material = marks.lines.material as unknown as { depthTest: boolean; depthWrite: boolean };

  assert.equal(material.depthTest, true);
  assert.equal(material.depthWrite, false);
});

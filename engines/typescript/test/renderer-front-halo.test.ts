import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { buildFront } from '../src/renderer/front.ts';
import { LETTERING_HALO, TONE_INK } from '../src/renderer/palette.ts';
import type { CubeCell, CubeModel } from '../src/view/index.ts';

type Call = { readonly kind: 'fill' | 'stroke'; readonly text: string; readonly style: string; readonly width: number; readonly font: string };

const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
let calls: Call[] = [];

before(() => {
  const state = { fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textBaseline: '', lineJoin: '' };
  const contextOf = () => ({
    ...state,
    measureText: (text: string) => ({ width: text.length * 10 }),
    fillText(this: typeof state, text: string) {
      calls.push({ kind: 'fill', text, style: this.fillStyle, width: this.lineWidth, font: this.font });
    },
    strokeText(this: typeof state, text: string) {
      calls.push({ kind: 'stroke', text, style: this.strokeStyle, width: this.lineWidth, font: this.font });
    },
  });
  const createElement = () => {
    const context = contextOf();
    return { width: 0, height: 0, getContext: () => context };
  };
  Object.defineProperty(globalThis, 'document', { value: { createElement }, configurable: true });
});

after(() => {
  if (original) Object.defineProperty(globalThis, 'document', original);
  else Reflect.deleteProperty(globalThis, 'document');
});

const cell = (text: string, rest: { readonly shape: 'block'; readonly tone: 'exempt' } | { readonly shape: 'empty' }, marks: readonly number[] = []): CubeCell => ({
  account: 'a',
  metric: 'm',
  at: [0, 0, 0],
  dimmed: false,
  selected: false,
  label: { text, ...(marks.length > 0 && { marks }) },
  ...rest,
});

const front = (cells: readonly CubeCell[]): CubeModel => ({
  accounts: ['a'],
  cells,
  axes: [],
  view: { mode: 'front', axis: 'account', id: 'a' },
  sliceable: { account: ['a'], product: [], metric: ['m'] },
  focus: { center: [0, 0, 0], toward: [0, 0, 1], up: [0, 1, 0], width: 1, height: 1 },
  headers: [],
});

test('블록 위의 글자는 밝은 테두리를 먼저 두르고 그 위에 채운다', () => {
  calls = [];
  buildFront(front([cell('비과세', { shape: 'block', tone: 'exempt' })]), '#e8edf3');

  const strokes = calls.filter((call) => call.kind === 'stroke');
  assert.ok(strokes.length > 0, '테두리를 그린다');
  assert.ok(strokes.every((call) => call.style === LETTERING_HALO && call.width > 0));
  const lastStroke = calls.findLastIndex((call) => call.kind === 'stroke');
  const firstFill = calls.findIndex((call) => call.kind === 'fill');
  assert.ok(lastStroke < firstFill, '테두리를 모두 그린 뒤에 글자를 채운다');
  assert.ok(calls.filter((call) => call.kind === 'fill').every((call) => call.style === TONE_INK.exempt));
});

test('블록이 없는 칸의 글자는 테두리 없이 테마의 색으로 쓴다', () => {
  calls = [];
  buildFront(front([cell('없음', { shape: 'empty' })]), '#e8edf3');

  assert.deepEqual(calls.map((call) => call.kind).filter((kind) => kind === 'stroke'), []);
});

test('블록 위의 글자와 각주 번호는 저마다의 크기에 맞는 굵기의 테두리를 두른다', () => {
  calls = [];
  buildFront(front([cell('15.4%', { shape: 'block', tone: 'exempt' }, [1, 2])]), '#e8edf3');

  const strokes = calls.filter((call) => call.kind === 'stroke');
  assert.deepEqual(strokes.map((call) => call.text), ['15.4%', '1,2']);
  for (const stroke of strokes) {
    const size = Number.parseFloat(/(\d+(?:\.\d+)?)px/.exec(stroke.font)?.[1] ?? 'NaN');
    assert.ok(Math.abs(stroke.width - size * 0.2) < 1e-9, `${stroke.text}: ${stroke.width} for ${size}px`);
  }
});

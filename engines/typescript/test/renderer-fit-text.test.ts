import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fitLabel, PREFERRED } from '../src/renderer/fit-text.ts';

const measure = (text: string): number => text.length * 0.5;
const BOX = { width: 0.64, height: 0.64 };

test('짧은 글자는 한 줄에 기본 크기로 적는다', () => {
  assert.deepEqual(fitLabel('가능', undefined, measure, BOX), { lines: ['가능'], size: PREFERRED });
});

test('조금 긴 글자는 한 줄에 칸의 너비까지 줄여 적는다', () => {
  const fit = fitLabel('비과세', undefined, measure, { width: 0.3, height: 0.64 });
  assert.deepEqual(fit.lines, ['비과세']);
  assert.ok(Math.abs(fit.size - 0.3 / 1.5) < 1e-9);
});

test('한 줄로는 읽기 힘들 만큼 작아지면 두 줄로 나누어 더 크게 적는다', () => {
  const fit = fitLabel('22%~27.5%', undefined, measure, BOX);
  assert.equal(fit.lines.length, 2);
  assert.equal(fit.lines.join(''), '22%~27.5%');
  assert.ok(fit.size > 0.64 / (9 * 0.5));
  assert.ok(fit.size > 0.2);
});

test('띄어쓰기가 있으면 그 자리에서 나눈다', () => {
  const fit = fitLabel('가입 제한 없음', undefined, measure, BOX);
  assert.equal(fit.lines.length, 2);
  assert.ok(fit.lines.every((line) => !line.startsWith(' ') && !line.endsWith(' ')));
  assert.equal(fit.lines.join(' '), '가입 제한 없음');
});

test('적은 글자는 어떤 경우에도 칸의 너비와 높이를 넘지 않는다', () => {
  for (const text of ['1,200만원', '한도 없음', '요건 있음', '10년', '0.154%', '가입 제한 없음 및 그 밖의 아주 긴 글자']) {
    const { lines, size } = fitLabel(text, '1,2', measure, BOX);
    assert.ok(Math.max(...lines.map(measure)) * size <= BOX.width + 1e-9, text);
    assert.ok(lines.length * size * 1.15 <= BOX.height + 1e-9, text);
  }
});

test('각주 번호가 있으면 그 너비만큼 글자가 줄어든다', () => {
  const narrow = { width: 0.3, height: 0.64 };
  const plain = fitLabel('비과세', undefined, measure, narrow);
  const marked = fitLabel('비과세', '1,2', measure, narrow);
  assert.ok(marked.size < plain.size);
});

test('한 글자는 나눌 수 없어 한 줄로 적는다', () => {
  assert.equal(fitLabel('—', undefined, measure, { width: 0.1, height: 0.64 }).lines.length, 1);
});

test('숫자는 중간에서 나누지 않는다', () => {
  const fit = fitLabel('0.004%', undefined, measure, { width: 0.3, height: 0.64 });
  assert.deepEqual(fit.lines, ['0.004%']);
});

test('숫자와 단위 사이에서는 나눈다', () => {
  const fit = fitLabel('2,000만원', undefined, measure, { width: 0.4, height: 0.64 });
  assert.deepEqual(fit.lines, ['2,000', '만원']);
});

test('숫자가 없는 글자는 띄어쓰기가 없어도 나눌 수 있다', () => {
  assert.equal(fitLabel('과세이연', undefined, measure, { width: 0.3, height: 0.64 }).lines.length, 2);
});

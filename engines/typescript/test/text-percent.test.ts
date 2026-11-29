import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseDecimal } from '../src/view/decimal.ts';
import { percentRangeText, percentText } from '../src/view/text.ts';

const d = parseDecimal;

test('비율에 100을 곱해 퍼센트로 적는다', () => {
  assert.equal(percentText(d('0.0123')), '1.23%');
});

test('넷째 자리 아래를 정확한 값으로 보고 반올림한다', () => {
  assert.equal(percentText(d('0.020005')), '2.001%');
  assert.equal(percentText(d('0.0200049999')), '2%');
});

test('정확히 절반이면 올린다', () => {
  assert.equal(percentText(d('0.000125')), '0.013%');
  assert.equal(percentText(d('0.0001249999')), '0.012%');
});

test('올림이 정수 자리로 넘어간다', () => {
  assert.equal(percentText(d('0.999995')), '100%');
});

test('소수 끝의 0과 점을 적지 않는다', () => {
  assert.equal(percentText(d('0.2')), '20%');
  assert.equal(percentText(d('0.0230')), '2.3%');
});

test('0은 0퍼센트로 적는다', () => {
  assert.equal(percentText(d('0')), '0%');
});

test('반올림해서 0이 되는 비율도 0퍼센트로 적는다', () => {
  assert.equal(percentText(d('0.0000004')), '0%');
});

test('범위는 두 끝을 잇고 퍼센트 기호를 한 번만 붙인다', () => {
  assert.equal(percentRangeText(d('0.01'), d('0.0234')), '1~2.34%');
});

test('반올림한 글자가 같으면 값 하나로 적는다', () => {
  assert.equal(percentRangeText(d('0.0200001'), d('0.0200004')), '2%');
});

test('두 끝이 같으면 값 하나로 적는다', () => {
  assert.equal(percentRangeText(d('0.05'), d('0.05')), '5%');
});

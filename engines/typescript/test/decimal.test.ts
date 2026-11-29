import assert from 'node:assert/strict';
import { test } from 'node:test';

import { add, compare, multiply, parseDecimal, roundHalfUp, toText } from '../src/view/decimal.ts';

const d = parseDecimal;

test('소수 문자열을 읽고 다시 같은 글자로 적는다', () => {
  assert.equal(toText(d('0.020005')), '0.020005');
  assert.equal(toText(d('12')), '12');
  assert.equal(toText(d('0')), '0');
});

test('더하기는 자릿수가 달라도 정확하다', () => {
  assert.equal(toText(add(d('0.1'), d('0.2'))), '0.3');
  assert.equal(toText(add(d('0.000001'), d('2'))), '2.000001');
});

test('곱하기는 자르지 않고 정확하다', () => {
  assert.equal(toText(multiply(d('0.1'), d('0.2'))), '0.02');
  assert.equal(toText(multiply(d('0.15'), d('1.1'))), '0.165');
});

test('크기를 견준다', () => {
  assert.ok(compare(d('0.1'), d('0.10001')) < 0);
  assert.ok(compare(d('2'), d('0.5')) > 0);
  assert.equal(compare(d('1.5'), d('1.50')), 0);
});

test('반올림은 정확히 절반이면 올린다', () => {
  assert.equal(toText(roundHalfUp(d('1.2345'), 3)), '1.235');
  assert.equal(toText(roundHalfUp(d('1.2344999'), 3)), '1.234');
});

test('반올림은 올림이 자리를 넘어가도 맞다', () => {
  assert.equal(toText(roundHalfUp(d('0.9995'), 3)), '1');
});

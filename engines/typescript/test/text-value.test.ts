import assert from 'node:assert/strict';
import { test } from 'node:test';

import { amountText, durationText } from '../src/view/text.ts';

test('0은 0원이다', () => {
  assert.equal(amountText(0), '0원');
});

test('1억으로 나누어떨어지면 억원으로 적는다', () => {
  assert.equal(amountText(100_000_000), '1억원');
  assert.equal(amountText(1_000_000_000), '10억원');
  assert.equal(amountText(1_200_000_000_000), '12,000억원');
});

test('1만으로 나누어떨어지면 만원으로 적는다', () => {
  assert.equal(amountText(10_000), '1만원');
  assert.equal(amountText(12_340_000), '1,234만원');
});

test('1억 5천만 원은 15,000만원이다', () => {
  assert.equal(amountText(150_000_000), '15,000만원');
});

test('나누어떨어지지 않으면 원으로 적고 세 자리마다 쉼표를 넣는다', () => {
  assert.equal(amountText(1_234_567), '1,234,567원');
  assert.equal(amountText(999), '999원');
});

test('기간은 햇수 뒤에 년을 붙인다', () => {
  assert.equal(durationText(7), '7년');
});

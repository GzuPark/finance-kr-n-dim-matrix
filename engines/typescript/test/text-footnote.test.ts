import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseDecimal } from '../src/view/decimal.ts';
import type { Item, LiveValue } from '../src/view/model.ts';
import { footnoteSentence } from '../src/view/text.ts';

const item = (value: LiveValue, extra: Partial<Item<LiveValue>> = {}): Item<LiveValue> => ({ pending: false, value, ...extra });
const component = { id: 'income_tax', name: '소득세' };

test('비율의 각주는 세목의 이름, 기준의 말, 퍼센트 순이다', () => {
  const rate = item({ type: 'rate', rate: parseDecimal('0.01234'), base: 'dividend' }, { component });

  assert.equal(footnoteSentence(rate), '소득세 배당금의 1.234%');
});

test('세목이 없으면 이름을 적지 않는다', () => {
  const rate = item({ type: 'rate', rate: parseDecimal('0.2'), base: 'sale_proceeds' });

  assert.equal(footnoteSentence(rate), '매도 거래대금의 20%');
});

test('조건은 적힌 순서대로 쉼표와 공백으로 잇고 괄호로 감싼다', () => {
  const state = item({ type: 'state', state: 'exempt' }, { conditions: ['나이 19세 이상', '가입 3년 이내'] });

  assert.equal(footnoteSentence(state), '비과세 (나이 19세 이상, 가입 3년 이내)');
});

test('금액과 기간은 글자 규칙대로 적는다', () => {
  assert.equal(footnoteSentence(item({ type: 'amount', amount: 5_000_000 }, { component })), '소득세 500만원');
  assert.equal(footnoteSentence(item({ type: 'duration', years: 3 })), '3년');
});

test('문장은 그대로 적는다', () => {
  assert.equal(footnoteSentence(item({ type: 'text', text: '요건을 채워야 함' })), '요건을 채워야 함');
});

test('상태는 한 마디로 적는다', () => {
  assert.equal(footnoteSentence(item({ type: 'state', state: 'deferred' })), '과세이연');
  assert.equal(footnoteSentence(item({ type: 'state', state: 'ineligible' })), '불가');
});

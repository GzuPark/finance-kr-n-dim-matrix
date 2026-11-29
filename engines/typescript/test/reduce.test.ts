import assert from 'node:assert/strict';
import { test } from 'node:test';

import { reduceCell } from '../src/view/reduce.ts';
import { amount, duration, named, notApplicable, rate, resolved, state, text, unknown } from './support/items.ts';

const SEPARATE = 'pension_over_threshold_separate';

test('규칙이 없는 칸은 빈칸이다', () => {
  assert.deepStrictEqual(reduceCell({ status: 'unknown' }, undefined), { kind: 'blank', text: '' });
});

test('거래 불가인 칸은 불가이고 각주와 pending 이 없다', () => {
  assert.deepStrictEqual(reduceCell({ status: 'ineligible', pending: false }, undefined), { kind: 'ineligible', text: '불가' });
});

test('정부안이 거래 불가의 근거이면 pending 과 각주가 붙는다', () => {
  assert.deepStrictEqual(reduceCell({ status: 'ineligible', pending: true }, undefined), {
    kind: 'ineligible',
    text: '불가',
    footnotes: ['시행되지 않은 안'],
    pending: true,
  });
});

test('비율 하나는 퍼센트로 보인다', () => {
  assert.deepStrictEqual(reduceCell(resolved(rate('0.02', 'sale_proceeds')), undefined), { kind: 'rate', text: '2%' });
});

test('상황을 고르지 않으면 상황의 건이 빠지고 각주에도 없다', () => {
  const cell = resolved(rate('0.02', 'dividend'), rate('0.05', 'dividend', { situation: SEPARATE }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '2%' });
});

test('상황의 건만 있는 칸은 상황을 고르지 않으면 빈칸이다', () => {
  const cell = resolved(rate('0.05', 'dividend', { situation: SEPARATE }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'blank', text: '' });
});

test('고른 상황의 건은 세목과 기준이 같은 기본 가정의 건을 대신한다', () => {
  const income = named('income_tax');
  const cell = resolved(
    rate('0.02', 'dividend', { component: income, conditions: ['가'] }),
    rate('0.05', 'dividend', { component: income, situation: SEPARATE }),
    rate('0.01', 'dividend', { component: named('local_income_tax') }),
  );

  assert.deepStrictEqual(reduceCell(cell, SEPARATE), { kind: 'rate', text: '6%' });
});

test('기준이 다른 기본 가정의 건은 대신하지 않아 남는다', () => {
  const cell = resolved(rate('0.05', 'capital_gain', { situation: SEPARATE }), rate('0.02', 'dividend'));

  assert.deepStrictEqual(reduceCell(cell, SEPARATE), {
    kind: 'rate',
    text: '5%',
    footnotes: ['배당금의 2%'],
  });
});

test('대신할 건이 없어도 고른 상황의 건은 남는다', () => {
  const cell = resolved(rate('0.05', 'dividend', { situation: SEPARATE }));

  assert.deepStrictEqual(reduceCell(cell, SEPARATE), { kind: 'rate', text: '5%' });
});

test('현재 규칙의 건이 있으면 정부안의 건은 빠지고 pending 이 없다', () => {
  const cell = resolved(rate('0.02', 'dividend'), rate('0.09', 'dividend', { pending: true }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '2%' });
});

test('정부안의 건만 있으면 pending 이고 시행되지 않은 안이 각주의 맨 앞이다', () => {
  const cell = resolved(rate('0.09', 'dividend', { pending: true }), state('exempt', { pending: true, conditions: ['가'] }));

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'rate',
    text: '9%',
    footnotes: ['시행되지 않은 안', '비과세 (가)'],
    pending: true,
  });
});

test('고르지 않은 상황의 현재 규칙은 정부안을 가리지 못한다', () => {
  const cell = resolved(rate('0.02', 'dividend', { situation: SEPARATE }), rate('0.09', 'dividend', { pending: true }));

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'rate',
    text: '9%',
    footnotes: ['시행되지 않은 안'],
    pending: true,
  });
});

test('정부안인 상황의 건은 현재 규칙의 건을 대신하지 못한다', () => {
  const cell = resolved(rate('0.02', 'dividend'), rate('0.07', 'dividend', { situation: SEPARATE, pending: true }));

  assert.deepStrictEqual(reduceCell(cell, SEPARATE), { kind: 'rate', text: '2%' });
});

test('정부안의 건이 모두 미확인이면 빈칸이고 pending 이 없다', () => {
  assert.deepStrictEqual(reduceCell(resolved(unknown({ pending: true })), undefined), { kind: 'blank', text: '' });
});

test('현재 규칙의 건이 미확인이어도 정부안의 값은 보이지 않는다', () => {
  const cell = resolved(unknown(), rate('0.09', 'dividend', { pending: true }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'blank', text: '' });
});

test('미확인인 건은 비율 옆에서 빠지고 각주에도 없다', () => {
  assert.deepStrictEqual(reduceCell(resolved(unknown(), rate('0.03', 'dividend')), undefined), { kind: 'rate', text: '3%' });
});

test('국내의 건이 모두 해당 없음이면 줄표이다', () => {
  assert.deepStrictEqual(reduceCell(resolved(notApplicable(), notApplicable()), undefined), { kind: 'not_applicable', text: '—' });
});

test('국내의 건이 모두 해당 없음이면 외국 세금의 비율은 각주로 간다', () => {
  const cell = resolved(notApplicable(), rate('0.0215', 'dividend', { component: named('foreign_withholding_tax') }));

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'not_applicable',
    text: '—',
    footnotes: ['외국 원천징수세 배당금의 2.15%'],
  });
});

test('외국 세금의 건이 모두 해당 없음이면 줄표이고 각주가 없다', () => {
  const cell = resolved(notApplicable({ component: named('foreign_withholding_tax') }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'not_applicable', text: '—' });
});

test('해당 없음인 건은 비율 옆에서 빠지고 각주에도 없다', () => {
  assert.deepStrictEqual(reduceCell(resolved(notApplicable(), rate('0.04', 'dividend')), undefined), { kind: 'rate', text: '4%' });
});

test('정부안만 있고 결과가 해당 없음이면 pending 이다', () => {
  const cell = resolved(notApplicable({ pending: true }));

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'not_applicable',
    text: '—',
    footnotes: ['시행되지 않은 안'],
    pending: true,
  });
});

const income = named('income_tax');
const local = named('local_income_tax');
const foreign = named('foreign_withholding_tax');

test('으뜸 기준이 같은 세목의 비율은 더한다', () => {
  const cell = resolved(rate('0.02', 'dividend', { component: income }), rate('0.018', 'dividend', { component: local }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '3.8%' });
});

test('얹히는 기준의 비율은 더한 값에 곱한다', () => {
  const cell = resolved(rate('0.025', 'dividend', { component: income }), rate('0.1', 'withheld_income_tax', { component: local }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '2.75%' });
});

test('한 세목의 조건이 다른 비율은 가장 작은 값과 가장 큰 값으로 범위를 만든다', () => {
  const cell = resolved(
    rate('0.01', 'dividend', { component: income, conditions: ['가'] }),
    rate('0.03', 'dividend', { component: income, conditions: ['나'] }),
    rate('0.006', 'dividend', { component: local, conditions: ['가'] }),
    rate('0.014', 'dividend', { component: local, conditions: ['나'] }),
  );

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '1.6~4.4%' });
});

test('세목이 없는 건은 한 묶음이다', () => {
  const cell = resolved(rate('0.01', 'dividend'), rate('0.03', 'dividend'));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '1~3%' });
});

test('얹히는 비율도 작은 끝은 작은 끝에, 큰 끝은 큰 끝에 곱한다', () => {
  const cell = resolved(
    rate('0.02', 'dividend', { component: income, conditions: ['가'] }),
    rate('0.04', 'dividend', { component: income, conditions: ['나'] }),
    rate('0.1', 'withheld_income_tax', { component: local, conditions: ['가'] }),
    rate('0.2', 'withheld_income_tax', { component: local, conditions: ['나'] }),
  );

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '2.2~4.8%' });
});

test('두 끝을 반올림한 글자가 같으면 값 하나로 적는다', () => {
  const cell = resolved(rate('0.0200001', 'dividend', { conditions: ['가'] }), rate('0.0200004', 'dividend', { conditions: ['나'] }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '2%' });
});

test('더한 결과를 반올림하지 않고 마지막에 한 번만 반올림한다', () => {
  const cell = resolved(rate('0.0100049', 'dividend', { component: income }), rate('0.0100049', 'dividend', { component: local }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '2.001%' });
});

test('으뜸 기준은 첫 건의 기준이고 다른 금액 기준의 비율은 각주이다', () => {
  const cell = resolved(rate('0.012', 'capital_gain', { component: income }), rate('0.031', 'dividend', { component: income, conditions: ['가'] }));

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'rate',
    text: '1.2%',
    footnotes: ['소득세 배당금의 3.1% (가)'],
  });
});

test('다른 세액에 곱하는 기준의 비율은 첫 건이어도 으뜸이 아니고 각주이다', () => {
  const cell = resolved(rate('0.7', 'retirement_income_tax', { component: income }), rate('0.055', 'dividend', { component: income }));

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'rate',
    text: '5.5%',
    footnotes: ['소득세 이연된 퇴직소득세의 70%'],
  });
});

test('얹히는 기준이 둘이면 첫 건의 기준만 쓰고 다른 기준의 비율은 각주이다', () => {
  const cell = resolved(
    rate('0.031', 'dividend', { component: income }),
    rate('0.1', 'withheld_income_tax', { component: local }),
    rate('0.05', 'income_tax_credit', { component: local }),
  );

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'rate',
    text: '3.41%',
    footnotes: ['지방소득세 공제되는 소득세액의 5%'],
  });
});

test('외국 세금의 비율은 기준이 같아도 더하지 않고 각주로 보낸다', () => {
  const cell = resolved(rate('0.031', 'dividend', { component: income }), rate('0.0215', 'dividend', { component: foreign }));

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'rate',
    text: '3.1%',
    footnotes: ['외국 원천징수세 배당금의 2.15%'],
  });
});

test('비율 옆의 문장, 기간, 상태, 금액은 나열 순서대로 각주이다', () => {
  const cell = resolved(
    rate('0.031', 'dividend'),
    text('요건 문장', { conditions: ['나'] }),
    duration(3, { conditions: ['가'] }),
    state('deferred', { component: income }),
    amount(5_000_000),
  );

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'rate',
    text: '3.1%',
    footnotes: ['요건 문장 (나)', '3년 (가)', '소득세 과세이연', '500만원'],
  });
});

test('상태만 있는 건은 금액보다 먼저 보이고 금액은 각주이다', () => {
  const cell = resolved(amount(2_000_000, { component: named('income_tax') }), state('exempt'));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'exempt', text: '비과세', footnotes: ['소득세 200만원'] });
});

test('상태가 다르면 첫 건의 상태를 보이고 나머지는 각주이다', () => {
  const cell = resolved(state('deferred'), state('exempt', { component: local }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'deferred', text: '과세이연', footnotes: ['지방소득세 비과세'] });
});

test('보인 상태와 같은 상태의 다른 건은 각주에 적지 않는다', () => {
  assert.deepStrictEqual(reduceCell(resolved(state('exempt'), state('exempt', { component: local })), undefined), {
    kind: 'exempt',
    text: '비과세',
  });
});

test('거래 가능 여부의 가능은 가능으로 보인다', () => {
  assert.deepStrictEqual(reduceCell(resolved(state('allowed')), undefined), { kind: 'allowed', text: '가능' });
});

test('상태가 불가인 건은 불가로 보이고 가능은 각주이다', () => {
  const cell = resolved(state('ineligible'), state('allowed', { conditions: ['나'] }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'ineligible', text: '불가', footnotes: ['가능 (나)'] });
});

test('금액은 더하지 않고 첫 건만 보이고 나머지는 각주이다', () => {
  const cell = resolved(amount(0), amount(300_000_000, { conditions: ['나'] }), amount(1_234_567, { conditions: ['다'] }));

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'amount',
    text: '0원',
    footnotes: ['3억원 (나)', '1,234,567원 (다)'],
  });
});

test('기간은 첫 건이 햇수로 보인다', () => {
  assert.deepStrictEqual(reduceCell(resolved(duration(5), duration(3, { conditions: ['나'] })), undefined), {
    kind: 'duration',
    text: '5년',
    footnotes: ['3년 (나)'],
  });
});

test('문장은 요건 있음으로만 보이고 다른 문장은 그대로 각주이다', () => {
  assert.deepStrictEqual(reduceCell(resolved(text('가'), text('나', { conditions: ['다'] })), undefined), {
    kind: 'requirement',
    text: '요건 있음',
    footnotes: ['나 (다)'],
  });
});

test('얹히는 기준의 비율만 있으면 퍼센트로 보이고 각주에도 적는다', () => {
  const cell = resolved(rate('0.1', 'withheld_income_tax', { component: local }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '10%', footnotes: ['지방소득세 원천징수하는 소득세의 10%'] });
});

test('얹히는 기준과 다른 세액에 곱하는 기준의 비율만 있으면 첫 건을 보이고 둘 다 각주이다', () => {
  const cell = resolved(rate('0.7', 'retirement_income_tax', { component: income }), rate('0.1', 'withheld_income_tax', { component: local }));

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'rate',
    text: '70%',
    footnotes: ['소득세 이연된 퇴직소득세의 70%', '지방소득세 원천징수하는 소득세의 10%'],
  });
});

test('국내의 건에 비율이 없으면 상태를 보이고 외국 세금의 건은 각주이다', () => {
  const cell = resolved(state('exempt'), rate('0.0215', 'dividend', { component: foreign }));

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'exempt',
    text: '비과세',
    footnotes: ['외국 원천징수세 배당금의 2.15%'],
  });
});

test('외국 세금의 건만 있으면 첫 비율을 보이고 모든 건을 각주에 적는다', () => {
  const cell = resolved(
    rate('0.0215', 'dividend', { component: foreign }),
    rate('0.45', 'foreign_tax_paid', { component: named('foreign_withholding_tax') }),
  );

  assert.deepStrictEqual(reduceCell(cell, undefined), {
    kind: 'rate',
    text: '2.15%',
    footnotes: ['외국 원천징수세 배당금의 2.15%', '외국 원천징수세 외국에 낸 세액의 45%'],
  });
});

test('외국 세금의 건만 있고 문장이면 요건 있음이고 보인 건도 각주이다', () => {
  assert.deepStrictEqual(reduceCell(resolved(text('요건', { component: foreign })), undefined), {
    kind: 'requirement',
    text: '요건 있음',
    footnotes: ['외국 원천징수세 요건'],
  });
});

test('같은 문장의 각주는 한 번만 적는다', () => {
  const cell = resolved(rate('0.03', 'dividend'), text('가', { conditions: ['나, 다'] }), text('가', { conditions: ['나', '다'] }));

  assert.deepStrictEqual(reduceCell(cell, undefined), { kind: 'rate', text: '3%', footnotes: ['가 (나, 다)'] });
});

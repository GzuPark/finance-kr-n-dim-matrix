import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView } from '../src/index.ts';
import type { DisplayQuery, SelectableSituation } from '../src/index.ts';
import { readRealInput } from './support/datasets.ts';

const input = await readRealInput();
const matrix = createMatrix(input);
const view = createView(matrix);
const DATE = '2026-06-01';

const { accounts, products, metrics } = matrix.taxonomy;
const cells = accounts.flatMap((account) =>
  metrics.flatMap((metric) =>
    metric.scope === 'account'
      ? [{ account: account.id, metric: metric.id }]
      : products.map((product) => ({ account: account.id, product: product.id, metric: metric.id })),
  ),
);

const situations: (SelectableSituation | undefined)[] = [undefined, ...view.situations];
const queries = (situation: SelectableSituation | undefined, includePending: boolean): DisplayQuery[] =>
  cells.map((cell) => ({ date: DATE, ...cell, include_pending: includePending, ...(situation && { situation }) }));

for (const situation of situations) {
  for (const includePending of [false, true]) {
    test(`실제 데이터의 모든 칸이 상황 ${situation ?? '기본'}, 정부안 ${includePending ? '포함' : '제외'}으로 던지지 않고, 글자는 빈칸일 때만 비어 있다`, () => {
      for (const query of queries(situation, includePending)) {
        const shown = view.display(query);

        assert.equal(shown.text === '', shown.kind === 'blank', `${JSON.stringify(query)} -> ${JSON.stringify(shown)}`);
      }
    });
  }
}

test('상황이 적힌 규칙을 모두 지워도 기본 가정의 칸은 그대로이다', () => {
  const withoutSituations = {
    ...input,
    rules: Object.fromEntries(
      Object.entries(input.rules).map(([name, file]) => {
        const { rules, ...rest } = file as { rules: { situation?: string }[] };
        return [name, { ...rest, rules: rules.filter((rule) => rule.situation === undefined) }];
      }),
    ),
  };
  const bare = createView(createMatrix(withoutSituations));

  for (const includePending of [false, true]) {
    for (const query of queries(undefined, includePending)) {
      assert.deepStrictEqual(view.display(query), bare.display(query), JSON.stringify(query));
    }
  }
});

test('생산적 ISA 정부안의 비과세 한도는 한도 없음으로 보인다', () => {
  const shown = view.display({ date: '2027-01-01', account: 'isa_productive', metric: 'tax_free_allowance', include_pending: true });
  assert.deepStrictEqual(shown, { kind: 'unlimited', text: '한도 없음', footnotes: ['시행되지 않은 안'], pending: true });
});

test('연금저축 가입 제한이 없으면 가입 제한 없음으로 보인다', () => {
  const query = { date: DATE, account: 'pension_savings', metric: 'enrollment_requirement' };
  assert.deepStrictEqual(view.display(query), { kind: 'no_enrollment_requirement', text: '가입 제한 없음' });
});

test('IRP 가입 요건은 요건 있음으로 보인다', () => {
  assert.deepStrictEqual(view.display({ date: DATE, account: 'irp', metric: 'enrollment_requirement' }), { kind: 'requirement', text: '요건 있음' });
});

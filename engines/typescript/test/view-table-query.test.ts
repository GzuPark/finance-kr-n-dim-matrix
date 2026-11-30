import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createView } from '../src/index.ts';
import type { CellQuery, TableQuery, ViewSource } from '../src/index.ts';

const DATE = '2026-06-01';

const recordingSource = (): { readonly source: ViewSource; readonly asked: CellQuery[] } => {
  const asked: CellQuery[] = [];
  const source: ViewSource = {
    taxonomy: { accounts: [], products: [], metrics: [], components: [] },
    grid: () => assert.fail('이 테스트는 격자를 읽지 않는다'),
    diffGrid: () => assert.fail('이 테스트는 격자를 읽지 않는다'),
    cell: (query) => {
      asked.push(query);
      return { status: 'unknown', entries: [] };
    },
    rule: () => assert.fail('unknown 칸은 규칙을 읽지 않는다'),
  };
  return { source, asked };
};

test('표는 칸마다 account, product, metric 만 칸 조회에 넘기고 나머지는 표가 함께 쓰는 값을 넘긴다', () => {
  const { source, asked } = recordingSource();
  const table = {
    date: DATE,
    include_pending: true,
    include_unverified: false,
    cells: [
      { account: 'a', product: 'p', metric: 'm', date: '1999-01-01', include_pending: false, include_unverified: true },
      { account: 'b', metric: 'n' },
    ],
  } as TableQuery;

  createView(source).displayTable(table);

  assert.deepStrictEqual(asked, [
    { date: DATE, include_pending: true, include_unverified: false, account: 'a', product: 'p', metric: 'm' },
    { date: DATE, include_pending: true, include_unverified: false, account: 'b', metric: 'n' },
  ]);
});

test('표 맨 위에 적은 date, include_pending, include_unverified 밖의 항목은 칸 조회에 넘기지 않는다', () => {
  const { source, asked } = recordingSource();
  const table = { date: DATE, product: 'top_p', account: 'top_a', metric: 'top_m', cells: [{ account: 'a', metric: 'm' }] } as unknown as TableQuery;

  createView(source).displayTable(table);

  assert.deepStrictEqual(asked, [{ date: DATE, account: 'a', metric: 'm' }]);
});

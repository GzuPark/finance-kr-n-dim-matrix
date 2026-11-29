import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView } from '../src/index.ts';
import type { TableQuery } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

const view = createView(createMatrix(await readContractInput()));

const DATE = '2026-06-01';
const cellOf = (product: string) => ({ account: 'sample_account_e', product, metric: 'sample_display' });
const BLANKS = ['sample_p_none', 'sample_p_unk_b'];

type Writable = { text: string; footnotes?: string[]; marks?: number[] };

for (const product of BLANKS) {
  test(`${product} 칸의 빈칸을 고쳐도 다음에 묻는 답은 그대로이다`, () => {
    const query = { date: DATE, ...cellOf(product) };

    (view.display(query) as Writable).text = '고친 글자';

    assert.deepStrictEqual(view.display(query), { kind: 'blank', text: '' });
  });
}

test('표의 빈칸을 고쳐도 다음에 묻는 표와 칸의 답은 그대로이다', () => {
  const table: TableQuery = { date: DATE, cells: [...BLANKS, 'sample_p_for_a'].map(cellOf) };

  const first = view.displayTable(table);
  for (const cell of first.cells) (cell as Writable).text = '고친 글자';
  (first.footnotes as string[]).push('고친 각주');

  assert.deepStrictEqual(view.displayTable(table), {
    cells: [{ kind: 'blank', text: '' }, { kind: 'blank', text: '' }, { kind: 'rate', text: '3.1%', marks: [1] }],
    footnotes: ['외국 원천징수세 배당금의 2.15%'],
  });
  assert.deepStrictEqual(view.display({ date: DATE, ...cellOf('sample_p_none') }), { kind: 'blank', text: '' });
});

test('칸의 값이 비어 있지 않아도 답을 고치면 다음에 묻는 답은 그대로이다', () => {
  const query = { date: DATE, ...cellOf('sample_p_for_a') };

  const first = view.display(query) as Writable;
  first.text = '고친 글자';
  first.footnotes?.push('고친 각주');

  assert.deepStrictEqual(view.display(query), { kind: 'rate', text: '3.1%', footnotes: ['외국 원천징수세 배당금의 2.15%'] });
});

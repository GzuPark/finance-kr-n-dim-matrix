import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Slice } from 'matrix-engine-typescript';

import { moveFocus, tableView } from '../src/table.ts';

const slice: Slice = {
  axis: 'account',
  id: 'general',
  combination: {
    rowAxis: 'product',
    columnAxis: 'metric',
    rows: [
      { id: 'stock', name: '주식' },
      { id: 'etf', name: 'ETF' },
    ],
    columns: [
      { id: 'sell', name: '매도' },
      { id: 'dividend', name: '배당' },
    ],
    cells: [
      [
        { kind: 'rate', text: '0.2%', marks: [1, 2] },
        { kind: 'blank', text: '' },
      ],
      [
        { kind: 'exempt', text: '비과세' },
        { kind: 'rate', text: '15.4%' },
      ],
    ],
  },
  account: {
    rowAxis: 'account',
    columnAxis: 'metric',
    rows: [{ id: 'general', name: '일반' }],
    columns: [{ id: 'limit', name: '한도' }],
    cells: [[{ kind: 'unlimited', text: '한도 없음' }]],
  },
  footnotes: ['첫째', '둘째'],
};

test('표는 단면의 행마다 열의 순서로 칸의 글자를 둔다', () => {
  const table = tableView(slice, 'combination', false);

  assert.deepEqual(table?.columns, ['매도', '배당']);
  assert.deepEqual(
    table?.rows.map(({ name, cells }) => [name, cells.map(({ text }) => text)]),
    [
      ['주식', ['0.2%', '']],
      ['ETF', ['비과세', '15.4%']],
    ],
  );
});

test('표의 모서리는 행의 축과 열의 축을 이름으로 보인다', () => {
  assert.equal(tableView(slice, 'combination', false)?.corner, '상품 \\ 항목');
});

test('행과 열을 바꾸면 행이 열이 되고 칸은 제 자리의 값을 그대로 가진다', () => {
  const table = tableView(slice, 'combination', true);

  assert.equal(table?.corner, '항목 \\ 상품');
  assert.deepEqual(table?.columns, ['주식', 'ETF']);
  assert.deepEqual(
    table?.rows.map(({ name, cells }) => [name, cells.map(({ text }) => text)]),
    [
      ['매도', ['0.2%', '비과세']],
      ['배당', ['', '15.4%']],
    ],
  );
  assert.deepEqual(table?.rows[1]?.cells[0]?.ref, { account: 'general', product: 'stock', metric: 'dividend' });
});

test('칸은 단면의 축과 제 행과 열로 고를 칸을 가리킨다', () => {
  assert.deepEqual(tableView(slice, 'combination', false)?.rows[1]?.cells[0]?.ref, { account: 'general', product: 'etf', metric: 'sell' });
});

test('계좌 단위 항목의 칸은 상품 없이 칸을 가리킨다', () => {
  assert.deepEqual(tableView(slice, 'account', false)?.rows[0]?.cells[0]?.ref, { account: 'general', metric: 'limit' });
});

test('각주 번호는 쉼표로 잇고 각주가 없는 칸은 번호가 없다', () => {
  const [first] = tableView(slice, 'combination', false)?.rows ?? [];

  assert.deepEqual(first?.cells.map(({ marks }) => marks), ['1,2', '']);
});

test('단면에 없는 표는 만들지 않는다', () => {
  assert.equal(tableView({ ...slice, account: undefined }, 'account', false), undefined);
});

const size = { rows: 3, columns: 4 };

test('화살표 키는 칸을 한 칸씩 옮긴다', () => {
  assert.deepEqual(moveFocus({ row: 1, column: 1 }, 'ArrowRight', size), { row: 1, column: 2 });
  assert.deepEqual(moveFocus({ row: 1, column: 1 }, 'ArrowLeft', size), { row: 1, column: 0 });
  assert.deepEqual(moveFocus({ row: 1, column: 1 }, 'ArrowDown', size), { row: 2, column: 1 });
  assert.deepEqual(moveFocus({ row: 1, column: 1 }, 'ArrowUp', size), { row: 0, column: 1 });
});

test('표의 가장자리에서는 더 나가지 않는다', () => {
  assert.deepEqual(moveFocus({ row: 0, column: 0 }, 'ArrowUp', size), { row: 0, column: 0 });
  assert.deepEqual(moveFocus({ row: 2, column: 3 }, 'ArrowRight', size), { row: 2, column: 3 });
});

test('Home 과 End 는 그 줄의 처음과 끝으로 간다', () => {
  assert.deepEqual(moveFocus({ row: 1, column: 2 }, 'Home', size), { row: 1, column: 0 });
  assert.deepEqual(moveFocus({ row: 1, column: 2 }, 'End', size), { row: 1, column: 3 });
});

test('칸을 옮기지 않는 키에는 갈 자리가 없다', () => {
  assert.equal(moveFocus({ row: 1, column: 2 }, 'a', size), undefined);
});

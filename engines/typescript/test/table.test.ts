import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { CellDisplay } from '../src/view/model.ts';
import { numberFootnotes } from '../src/view/table.ts';

const rate = (text: string, footnotes?: string[], pending?: true): CellDisplay => ({
  kind: 'rate',
  text,
  ...(footnotes && { footnotes }),
  ...(pending && { pending }),
});
const blank: CellDisplay = { kind: 'blank', text: '' };

test('각주가 없는 칸에는 marks 가 없다', () => {
  assert.deepStrictEqual(numberFootnotes([rate('2%'), blank]), { cells: [rate('2%'), blank], footnotes: [] });
});

test('번호는 읽는 순서로 문장이 처음 나오는 차례로 1부터 매긴다', () => {
  const table = numberFootnotes([rate('1%', ['가']), rate('2%', ['나', '다'])]);

  assert.deepStrictEqual(table, {
    cells: [
      { kind: 'rate', text: '1%', marks: [1] },
      { kind: 'rate', text: '2%', marks: [2, 3] },
    ],
    footnotes: ['가', '나', '다'],
  });
});

test('같은 문장은 번호 하나를 함께 쓰고 칸의 번호는 그 칸의 각주 순서이다', () => {
  const table = numberFootnotes([rate('1%', ['가']), rate('2%', ['나', '가'])]);

  assert.deepStrictEqual(table.cells.map((cell) => ('marks' in cell ? cell.marks : undefined)), [[1], [2, 1]]);
  assert.deepStrictEqual(table.footnotes, ['가', '나']);
});

test('pending 은 칸에 그대로 남는다', () => {
  const table = numberFootnotes([rate('2%', ['시행되지 않은 안'], true)]);

  assert.deepStrictEqual(table.cells, [{ kind: 'rate', text: '2%', pending: true, marks: [1] }]);
});

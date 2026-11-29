import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix } from '../src/index.ts';
import { readContractCellCases } from './support/cases.ts';
import { readContractInput } from './support/datasets.ts';

const matrix = createMatrix(await readContractInput());
const cases = await readContractCellCases();

test('계약 사례에 칸 조회가 스물세 건 있다', () => {
  assert.equal(cases.length, 23);
});

for (const { id, query, expected } of cases) {
  test(`계약 사례 ${id} 의 칸 조회가 기대 결과와 같다`, () => {
    const { type: _type, ...cell } = query;

    assert.deepStrictEqual(matrix.cell(cell), expected);
  });
}

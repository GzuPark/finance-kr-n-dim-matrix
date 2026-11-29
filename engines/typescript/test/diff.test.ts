import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix } from '../src/index.ts';
import { readContractDiffCases } from './support/cases.ts';
import { readContractInput } from './support/datasets.ts';

const matrix = createMatrix(await readContractInput());
const cases = await readContractDiffCases();

test('계약 사례에 두 날짜 비교가 열여섯 건 있다', () => {
  assert.equal(cases.length, 16);
});

for (const { id, query, expected } of cases) {
  test(`계약 사례 ${id} 의 두 날짜 비교가 기대 결과와 같다`, () => {
    const { type: _type, ...diff } = query;

    assert.deepStrictEqual(matrix.diff(diff), expected);
  });
}

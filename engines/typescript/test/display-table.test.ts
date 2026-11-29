import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView } from '../src/index.ts';
import { readContractDisplayTableCases } from './support/cases.ts';
import { readContractInput } from './support/datasets.ts';

const view = createView(createMatrix(await readContractInput()));
const cases = await readContractDisplayTableCases();

test('계약 사례에 각주 번호를 매긴 표가 다섯 건 있다', () => {
  assert.equal(cases.length, 5);
});

for (const { id, query, expected } of cases) {
  test(`계약 사례 ${id} 의 표가 기대 결과와 같다`, () => {
    const { type: _type, ...table } = query;

    assert.deepStrictEqual(view.displayTable(table), expected);
  });
}

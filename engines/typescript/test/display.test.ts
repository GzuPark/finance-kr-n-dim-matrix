import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView } from '../src/index.ts';
import { readContractDisplayCases } from './support/cases.ts';
import { readContractInput } from './support/datasets.ts';

const view = createView(createMatrix(await readContractInput()));
const cases = await readContractDisplayCases();

test('계약 사례에 칸의 값 하나가 여든여섯 건 있다', () => {
  assert.equal(cases.length, 86);
});

for (const { id, query, expected } of cases) {
  test(`계약 사례 ${id} 의 칸의 값이 기대 결과와 같다`, () => {
    const { type: _type, ...display } = query;

    assert.deepStrictEqual(view.display(display), expected);
  });
}

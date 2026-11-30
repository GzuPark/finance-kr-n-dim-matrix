import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView } from '../src/index.ts';
import type { CubeAxisName, CubeCell, Slice, SliceTable } from '../src/index.ts';
import { DATE, fakeSource, RATE, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';
import { readContractInput } from './support/datasets.ts';

const AXES: Axes = { accounts: ['a', 'b'], products: ['p', 'q'], combination: ['m', 'n'], plate: ['fee'] };
const comparison = { changed: (account: string, product: string | undefined, metric: string) => account === 'b' && (product === 'q' || product === undefined) && metric !== 'm' };
const view = createView(fakeSource(AXES, () => valued(RATE), [], comparison));

test('비교 기준일이 없으면 단면의 표에 changed 가 없다', () => {
  const plain = createView(fakeSource(AXES, () => valued(RATE)));

  const slice = plain.slice({ date: DATE, axis: 'account', id: 'a' });

  assert.ok(slice.combination !== undefined && slice.account !== undefined);
  assert.ok(!('changed' in slice.combination) && !('changed' in slice.account));
});

test('비교 기준일이 있으면 표마다 칸과 같은 모양의 changed 가 있다', () => {
  const slice = view.slice({ date: DATE, compare: '2026-01-01', axis: 'account', id: 'b' });

  assert.deepStrictEqual(slice.combination?.columns.map((column) => column.id), ['m', 'n']);
  assert.deepStrictEqual(slice.combination?.rows.map((row) => row.id), ['p', 'q']);
  assert.deepStrictEqual(slice.combination?.changed, [
    [false, false],
    [false, true],
  ]);
  assert.deepStrictEqual(slice.account?.changed, [[true]]);
});

test('달라진 칸이 없어도 changed 는 모두 false 인 같은 모양으로 있다', () => {
  const none = createView(fakeSource(AXES, () => valued(RATE), [], { changed: () => false }));

  const slice = none.slice({ date: DATE, compare: '2026-01-01', axis: 'metric', id: 'm' });

  assert.deepStrictEqual(slice.combination?.changed, [
    [false, false],
    [false, false],
  ]);
});

const contract = createView(createMatrix(await readContractInput()));
const query = { date: '2026-01-01', compare: '2025-12-31', accounts: ['general', 'isa_brokerage', 'sample_account_d'] };
const grid = contract.cube(query);

const tablesOf = (slice: Slice): readonly SliceTable[] => [slice.combination, slice.account].flatMap((table) => (table === undefined ? [] : [table]));
const keyOf = ({ account, product, metric }: Pick<CubeCell, 'account' | 'product' | 'metric'>) => JSON.stringify([account, product ?? null, metric]);

for (const axis of ['account', 'product', 'metric'] as const satisfies readonly CubeAxisName[]) {
  test(`계약 데이터에서 ${axis} 단면의 표의 changed 는 같은 칸의 큐브의 changed 와 같다`, () => {
    let compared = 0;
    let marked = 0;
    for (const id of grid.sliceable[axis]) {
      const cube = contract.cube({ ...query, view: { mode: 'slice', axis, id } });
      const inSlice = new Map(cube.cells.filter((cell) => !cell.dimmed).map((cell) => [keyOf(cell), cell.changed]));
      const slice = contract.slice({ ...query, axis, id });
      for (const table of tablesOf(slice)) {
        assert.ok(table.changed !== undefined);
        table.rows.forEach((row, r) =>
          table.columns.forEach((column, c) => {
            const at: Record<string, string> = { [axis]: id, [table.rowAxis]: row.id, [table.columnAxis]: column.id };
            const key = JSON.stringify([at.account, at.product ?? null, at.metric]);
            assert.ok(inSlice.has(key), `큐브에 없는 칸 ${key}`);
            assert.strictEqual(table.changed?.[r]?.[c], inSlice.get(key), key);
            compared += 1;
            marked += inSlice.get(key) ? 1 : 0;
          }),
        );
      }
    }
    assert.ok(compared > 0 && marked > 0);
  });
}

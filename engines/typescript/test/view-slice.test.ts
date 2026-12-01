import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView, QueryError } from '../src/index.ts';
import type { Slice, SliceQuery, SliceTable, TableQuery, ViewSource } from '../src/index.ts';
import { DATE, fakeSource, INHERITED, RATE, UNKNOWN, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';
import { readContractInput, readRealInput } from './support/datasets.ts';

type Cell = TableQuery['cells'][number];

/** The cell each position of a slice's table stands for. */
function coordinates(slice: Slice, table: SliceTable): Cell[][] {
  return table.rows.map((row) =>
    table.columns.map((column) => {
      const at: Record<string, string> = { [slice.axis]: slice.id, [table.rowAxis]: row.id, [table.columnAxis]: column.id };
      return { account: at.account!, ...(at.product !== undefined && { product: at.product }), metric: at.metric! };
    }),
  );
}

const tablesOf = (slice: Slice): readonly SliceTable[] => [slice.combination, slice.account].flatMap((table) => (table === undefined ? [] : [table]));

/** The slice's cells must be what the 2D table gives for the same cells, numbered as one table. */
function assertLikeTable(view: ReturnType<typeof createView>, query: SliceQuery) {
  const slice = view.slice(query);
  const cells = tablesOf(slice).flatMap((table) => coordinates(slice, table).flat());
  const { date, situation, include_pending } = query;
  const expected = view.displayTable({ date, ...(situation !== undefined && { situation }), ...(include_pending !== undefined && { include_pending }), cells });
  assert.deepStrictEqual(tablesOf(slice).flatMap((table) => table.cells.flat()), expected.cells);
  assert.deepStrictEqual(slice.footnotes, expected.footnotes);
  return slice;
}

const contract = createView(createMatrix(await readContractInput()));
const real = createView(createMatrix(await readRealInput()));

const CONTRACT: readonly (readonly ['account' | 'product' | 'metric', string])[] = [
  ['account', 'sample_account_e'],
  ['account', 'general'],
  ['product', 'sample_p_fn_a'],
  ['product', 'sample_p_pend_a'],
  ['metric', 'sample_display'],
  ['metric', 'sample_fee'],
  ['metric', 'sample_limit'],
  ['metric', 'enrollment_requirement'],
];

for (const [axis, id] of CONTRACT) {
  for (const options of [{}, { include_pending: true }, { include_pending: true, situation: 'pension_over_threshold_separate' as const }]) {
    test(`계약 데이터의 ${axis} ${id} 단면은 2D 표와 같은 값과 각주 번호이다 ${JSON.stringify(options)}`, () => {
      assertLikeTable(contract, { date: '2026-06-01', axis, id, ...options });
    });
  }
}

test('계약 데이터의 단면에는 각주가 있는 것이 있다', () => {
  const footnotes = CONTRACT.map(([axis, id]) => contract.slice({ date: '2026-06-01', include_pending: true, axis, id }).footnotes.length);

  assert.ok(footnotes.some((count) => count > 0));
});

test('실제 데이터의 계좌, 상품, 항목 단면은 2D 표와 같다', () => {
  const kept = real.cube({ date: '2026-06-01' }).cells;
  const combination = kept.find((cell) => cell.product !== undefined)!;
  const plate = kept.find((cell) => cell.product === undefined);

  assertLikeTable(real, { date: '2026-06-01', axis: 'account', id: combination.account });
  assertLikeTable(real, { date: '2026-06-01', axis: 'product', id: combination.product! });
  assertLikeTable(real, { date: '2026-06-01', axis: 'metric', id: combination.metric });
  if (plate !== undefined) assertLikeTable(real, { date: '2026-06-01', axis: 'metric', id: plate.metric });
});

test('실제 데이터의 모든 항목 단면이 2D 표와 같다', () => {
  const cube = real.cube({ date: '2026-06-01', include_pending: true });
  for (const id of new Set(cube.cells.map((cell) => cell.metric))) assertLikeTable(real, { date: '2026-06-01', include_pending: true, axis: 'metric', id });
});

const SMALL: Axes = { accounts: ['a', 'b'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'gone'], plate: ['fee', 'cap'] };
const fake = (answer = (_a: string, _p: string | undefined, metric: string) => (metric === 'gone' ? UNKNOWN : valued(RATE))) => createView(fakeSource(SMALL, answer));
const ids = (members: readonly { readonly id: string }[]) => members.map((member) => member.id);

test('계좌의 단면은 상품 × 조합 항목의 표와 한 줄짜리 계좌 단위 항목의 표이다', () => {
  const { combination, account, footnotes } = fake().slice({ date: DATE, axis: 'account', id: 'b' });

  assert.deepStrictEqual([combination?.rowAxis, combination?.columnAxis, ids(combination!.rows), ids(combination!.columns)], ['product', 'metric', ['p', 'q', 'r'], ['m', 'n']]);
  assert.deepStrictEqual([account?.rowAxis, account?.columnAxis, ids(account!.rows), ids(account!.columns)], ['account', 'metric', ['b'], ['fee', 'cap']]);
  assert.deepStrictEqual([combination!.cells.length, combination!.cells.every((row) => row.length === 2), account!.cells.length, account!.cells[0]?.length], [3, true, 1, 2]);
  assert.deepStrictEqual(footnotes, []);
});

test('상품의 단면은 조합 항목 × 계좌의 표뿐이다', () => {
  const slice = fake().slice({ date: DATE, axis: 'product', id: 'q' });

  assert.ok(slice.account === undefined && !('account' in slice));
  assert.deepStrictEqual([slice.combination?.rowAxis, slice.combination?.columnAxis, ids(slice.combination!.rows), ids(slice.combination!.columns)], ['metric', 'account', ['m', 'n'], ['a', 'b']]);
});

test('조합 항목의 단면은 상품 × 계좌의 표뿐이다', () => {
  const slice = fake().slice({ date: DATE, axis: 'metric', id: 'n' });

  assert.ok(!('account' in slice));
  assert.deepStrictEqual([slice.combination?.rowAxis, slice.combination?.columnAxis, ids(slice.combination!.rows), ids(slice.combination!.columns)], ['product', 'account', ['p', 'q', 'r'], ['a', 'b']]);
});

test('계좌 단위 항목의 단면은 그 항목 한 줄에 계좌가 열인 표뿐이다', () => {
  const slice = fake().slice({ date: DATE, axis: 'metric', id: 'cap' });

  assert.ok(!('combination' in slice));
  assert.deepStrictEqual([slice.account?.rowAxis, slice.account?.columnAxis, ids(slice.account!.rows), ids(slice.account!.columns)], ['metric', 'account', ['cap'], ['a', 'b']]);
});

test('행과 열의 이름은 분류의 이름이다', () => {
  const { combination } = fake().slice({ date: DATE, axis: 'account', id: 'a' });

  assert.deepStrictEqual(combination?.rows[0], { id: 'p', name: 'p 이름' });
  assert.deepStrictEqual(combination?.columns[1], { id: 'n', name: 'n 이름' });
});

test('칸은 행과 열의 자리에 있다', () => {
  const view = fake((account, product, metric) => (metric === 'gone' ? UNKNOWN : valued({ type: 'amount', amount: account === 'a' ? 1000 : 2000, currency: 'KRW' })));
  const { combination } = view.slice({ date: DATE, axis: 'metric', id: 'm' });

  assert.deepStrictEqual(combination?.cells.map((row) => row.map((cell) => cell.text)), [['1,000원', '2,000원'], ['1,000원', '2,000원'], ['1,000원', '2,000원']]);
});

test('규칙이 없는 항목은 단면에서도 빠지고 그 칸이 규칙 없음인 계좌의 단면에도 항목이 남는다', () => {
  const view = fake((account, _product, metric) => (metric === 'gone' ? UNKNOWN : metric === 'n' && account === 'a' ? UNKNOWN : valued(RATE)));

  assert.deepStrictEqual(ids(view.slice({ date: DATE, axis: 'account', id: 'a' }).combination!.columns), ['m', 'n']);
  assert.deepStrictEqual(view.slice({ date: DATE, axis: 'account', id: 'a' }).combination?.cells.map((row) => row[1]?.kind), ['blank', 'blank', 'blank']);
});

test('넣은 계좌만 표의 열이 된다', () => {
  assert.deepStrictEqual(ids(fake().slice({ date: DATE, accounts: ['b'], axis: 'metric', id: 'm' }).combination!.columns), ['b']);
});

test('각주 번호는 두 표를 하나로 이어 조합 표가 먼저이다', () => {
  const view = fake((_a, product, metric) => (metric === 'gone' ? UNKNOWN : valued(RATE, product === undefined ? 'later' : 'now')));
  const slice = view.slice({ date: DATE, include_pending: true, axis: 'account', id: 'a' });

  assert.deepStrictEqual(slice.footnotes.length, 1);
  assert.deepStrictEqual(slice.account?.cells[0]?.map((cell) => cell.kind === 'blank' ? undefined : cell.marks), [[1], [1]]);
  assert.ok(slice.combination?.cells.flat().every((cell) => cell.kind === 'blank' || cell.marks === undefined));
});

test('돌려받은 단면을 고쳐도 다음 단면에 영향이 없다', () => {
  const view = fake();
  const first = view.slice({ date: DATE, axis: 'account', id: 'a' });
  (first.combination!.rows as unknown[]).length = 0;
  (first.footnotes as unknown[]).push('x');

  assert.deepStrictEqual(view.slice({ date: DATE, axis: 'account', id: 'a' }).combination?.rows.length, 3);
  assert.deepStrictEqual(view.slice({ date: DATE, axis: 'account', id: 'a' }).footnotes, []);
});

const problemsOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof QueryError, 'QueryError 가 아닌 것이 던져짐');
    return error.problems.map((problem) => ({ code: problem.code, ...('kind' in problem && { kind: problem.kind, id: problem.id }), ...('axis' in problem && { axis: problem.axis, id: problem.id }), ...('expected' in problem && { key: problem.key, expected: problem.expected }) }));
  }
  return assert.fail('던져지지 않음');
};

const ask = (query: unknown) => () => fake().slice({ date: DATE, ...(query as object) } as SliceQuery);

const inherited = () => fake((account, _product, metric) => (metric !== 'gone' ? valued(RATE) : account === 'a' ? INHERITED : UNKNOWN));

test('거래 불가를 물려받은 칸과 규칙 없는 칸뿐인 항목은 계좌 단면의 열에서 빠진다', () => {
  assert.deepStrictEqual(ids(inherited().slice({ date: DATE, axis: 'account', id: 'a' }).combination!.columns), ['m', 'n']);
});

test('거래 불가를 물려받은 칸과 규칙 없는 칸뿐인 항목은 상품 단면의 행에서 빠진다', () => {
  assert.deepStrictEqual(ids(inherited().slice({ date: DATE, axis: 'product', id: 'p' }).combination!.rows), ['m', 'n']);
});

test('거래 불가를 물려받은 칸과 규칙 없는 칸뿐인 항목으로 자르면 not_in_cube 이다', () => {
  assert.deepStrictEqual(problemsOf(() => inherited().slice({ date: DATE, axis: 'metric', id: 'gone' })), [{ code: 'not_in_cube', axis: 'metric', id: 'gone' }]);
});

test('분류에 없거나 큐브에 없는 id 는 not_in_cube 이다', () => {
  for (const [axis, id] of [['account', 'nope'], ['product', 'nope'], ['metric', 'nope'], ['metric', 'gone']] as const) {
    assert.deepStrictEqual(problemsOf(ask({ axis, id })), [{ code: 'not_in_cube', axis: axis, id }]);
  }
  assert.deepStrictEqual(problemsOf(() => fake().slice({ date: DATE, accounts: ['b'], axis: 'account', id: 'a' })), [{ code: 'not_in_cube', axis: 'account', id: 'a' }]);
  assert.deepStrictEqual(problemsOf(() => fake().slice({ date: DATE, accounts: [], axis: 'product', id: 'p' })), [{ code: 'not_in_cube', axis: 'product', id: 'p' }]);
});

test('축이 셋 가운데 하나가 아니면 axis 의 인자 오류이다', () => {
  for (const query of [{ axis: 'plate', id: 'a' }, { id: 'a' }]) {
    assert.deepStrictEqual(problemsOf(ask(query)), [{ code: 'invalid_argument', key: 'axis', expected: 'Axis' }]);
  }
});

test('id 가 문자열이 아니면 id 의 인자 오류이다', () => {
  for (const query of [{ axis: 'account' }, { axis: 'account', id: 3 }]) {
    assert.deepStrictEqual(problemsOf(ask(query)), [{ code: 'invalid_argument', key: 'id', expected: 'string' }]);
  }
});

test('고를 수 없는 상황은 situation 의 인자 오류이고 다른 오류 뒤에 붙는다', () => {
  assert.deepStrictEqual(problemsOf(ask({ axis: 'account', id: 'a', situation: 'nope' })), [{ code: 'invalid_argument', key: 'situation', expected: 'SelectableSituation' }]);
  assert.deepStrictEqual(problemsOf(ask({ axis: 'account', id: 'nope', situation: 'nope' })), [
    { code: 'not_in_cube', axis: 'account', id: 'nope' },
    { code: 'invalid_argument', key: 'situation', expected: 'SelectableSituation' },
  ]);
});

test('격자의 QueryError 는 그대로 나온다', () => {
  const error = new QueryError([{ code: 'invalid_date', key: 'date', date: 'x', message: '날짜' }]);
  const source: ViewSource = {
    ...fakeSource(SMALL, () => UNKNOWN),
    grid: () => {
      throw error;
    },
  };

  assert.throws(() => createView(source).slice({ date: 'x', axis: 'account', id: 'a' }), (thrown) => thrown === error);
});

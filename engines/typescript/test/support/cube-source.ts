import assert from 'node:assert/strict';

import type { CellResult, DiffGridQuery, DiffResult, GridQuery, GridResult, Rule, Value, ViewSource } from '../../src/index.ts';

export const DATE = '2026-06-01';

export type Axes = {
  readonly accounts: readonly string[];
  readonly products: readonly string[];
  readonly combination: readonly string[];
  readonly plate?: readonly string[];
};
export type Answer = (account: string, product: string | undefined, metric: string) => CellResult;

export const UNKNOWN: CellResult = { status: 'unknown', entries: [] };
export const valued = (value: Value, rule_id = 'now'): CellResult => ({ status: 'resolved', entries: [{ rule_id, state: 'value', value }] });
export const stated = (state: 'exempt' | 'deferred' | 'unlimited' | 'no_enrollment_requirement' | 'allowed' | 'not_applicable', rule_id = 'now'): CellResult => ({
  status: 'resolved',
  entries: [{ rule_id, state }],
});
export const RATE: Value = { type: 'rate', rate: '0.001', base: 'sale_proceeds' };

const member = (id: string) => ({ id, name: `${id} 이름` });

/** Which cells the two-date query reports a change for, and where its questions are kept. Without it the source fails when asked to compare. */
export type Comparison = { readonly changed: (account: string, product: string | undefined, metric: string) => boolean; readonly asked?: DiffGridQuery[] };

const diffOf = (changed: boolean): DiffResult => ({
  from_status: 'resolved',
  to_status: 'resolved',
  changes: changed ? [{ kind: 'added', to: { rule_id: 'now', state: 'exempt' } }] : [],
});

/** A source whose grid has the given axes and whose cells come from `answer`. It follows the real grid order. */
export function fakeSource(axes: Axes, answer: Answer, asked: GridQuery[] = [], comparison?: Comparison): ViewSource {
  const metrics = [
    ...axes.combination.map((id) => ({ ...member(id), scope: 'combination' as const })),
    ...(axes.plate ?? []).map((id) => ({ ...member(id), scope: 'account' as const })),
  ];
  return {
    taxonomy: {
      accounts: axes.accounts.map(member),
      products: axes.products.map((id) => ({ ...member(id), kind: 'stock', listing: 'kr' })),
      metrics,
      components: [],
    },
    cell: () => assert.fail('큐브는 칸을 하나씩 묻지 않는다'),
    grid(query) {
      asked.push(query);
      const accounts = query.accounts ?? axes.accounts;
      const result: GridResult<CellResult> = {
        accounts,
        combination: accounts.flatMap((account) =>
          axes.products.flatMap((product) => axes.combination.map((metric) => ({ account, product, metric, result: answer(account, product, metric) }))),
        ),
        account: accounts.flatMap((account) => (axes.plate ?? []).map((metric) => ({ account, metric, result: answer(account, undefined, metric) }))),
      };
      return result;
    },
    diffGrid(query) {
      if (comparison === undefined) return assert.fail('비교 기준일이 없으면 두 날짜 비교를 묻지 않는다');
      comparison.asked?.push(query);
      const accounts = query.accounts ?? axes.accounts;
      const result: GridResult<DiffResult> = {
        accounts,
        combination: accounts.flatMap((account) =>
          axes.products.flatMap((product) => axes.combination.map((metric) => ({ account, product, metric, result: diffOf(comparison.changed(account, product, metric)) }))),
        ),
        account: accounts.flatMap((account) => (axes.plate ?? []).map((metric) => ({ account, metric, result: diffOf(comparison.changed(account, undefined, metric)) }))),
      };
      return result;
    },
    rule: (id) => ({ legal_status: id === 'later' ? 'proposed' : 'enacted' }) as Rule,
  };
}

/** Height of the account-scope row for `products` products: directly under the lowest product row (-(n - 1) / 2) with a quarter-cell sliver between. */
export const plateY = (products: number): number => -(products - 1) / 2 - 1.25;

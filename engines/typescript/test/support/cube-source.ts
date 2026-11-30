import assert from 'node:assert/strict';

import type { CellResult, GridQuery, GridResult, Rule, Value, ViewSource } from '../../src/index.ts';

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
export const stated = (state: 'exempt' | 'deferred' | 'unlimited' | 'no_enrollment_requirement' | 'allowed' | 'not_applicable' | 'ineligible', rule_id = 'now'): CellResult => ({
  status: 'resolved',
  entries: [{ rule_id, state }],
});
/** A combination the eligibility rule makes untradable: the metric asked has no rule of its own here. */
export const INHERITED: CellResult = { status: 'ineligible', entries: [], eligibility_rule: 'now' };
export const RATE: Value = { type: 'rate', rate: '0.001', base: 'sale_proceeds' };

const member = (id: string) => ({ id, name: `${id} 이름` });

/** A source whose grid has the given axes and whose cells come from `answer`. It follows the real grid order. No `ineligible` answer hides a rule of its own metric. */
export function fakeSource(axes: Axes, answer: Answer, asked: GridQuery[] = []): ViewSource {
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
    rule: (id) => ({ legal_status: id === 'later' ? 'proposed' : 'enacted' }) as Rule,
    ruled: () => false,
  };
}

/** Height of the account-scope row for `products` products: directly under the lowest product row (-(n - 1) / 2) with a quarter-cell sliver between. */
export const plateY = (products: number): number => -(products - 1) / 2 - 1.25;

import type { DatasetInput } from '../../src/index.ts';

type RuleFields = { id: string } & Record<string, unknown>;

export function rule(fields: RuleFields): Record<string, unknown> {
  return {
    accounts: ['a'],
    products: ['p'],
    metric: 'fee',
    state: 'value',
    value: { type: 'rate', rate: '0.001', base: 'sale_proceeds' },
    effective_from: '2025-01-01',
    effective_to: null,
    date_basis: 'settlement_date',
    legal_status: 'enacted',
    review_status: 'source_checked',
    ...fields,
  };
}

export const ineligible = (fields: RuleFields): Record<string, unknown> =>
  rule({ metric: 'eligibility', state: 'ineligible', value: undefined, ...fields });

export function smallInput(rules: readonly Record<string, unknown>[]): DatasetInput {
  return {
    taxonomy: {
      schema_version: 1,
      accounts: [{ id: 'a', name: 'A' }],
      products: [{ id: 'p', name: 'P', kind: 'stock', listing: 'kr' }],
      metrics: [
        { id: 'eligibility', name: 'E', scope: 'combination' },
        { id: 'fee', name: 'F', scope: 'combination' },
      ],
      components: [
        { id: 'c1', name: 'C1' },
        { id: 'c2', name: 'C2' },
      ],
    },
    sources: { schema_version: 1, sources: [] },
    rules: { 'rules.json': { schema_version: 1, rules } },
  };
}

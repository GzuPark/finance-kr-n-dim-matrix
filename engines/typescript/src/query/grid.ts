import type { ValidCell, ValidGrid } from './arguments.ts';
import { inPeriod, resolveCell, toCellResult } from './cell.ts';
import type { CellResult, CellSource } from './cell.ts';
import type { Dataset } from './dataset.ts';
import { isPending } from './rule.ts';

export type GridResult<Result> = {
  readonly accounts: readonly string[];
  readonly combination: readonly { readonly account: string; readonly product: string; readonly metric: string; readonly result: Result }[];
  readonly account: readonly { readonly account: string; readonly metric: string; readonly result: Result }[];
};

export function grid(query: ValidGrid, dataset: Dataset, source: CellSource): GridResult<CellResult> {
  const selectedAccounts = query.accounts ?? [...dataset.accounts.values()].filter((account) =>
    source.rules.some((rule) => rule.accounts.includes(account.id) && inPeriod(rule, query.date) && !isPending(rule.legal_status)),
  );
  const { slice } = query;
  const accounts = selectedAccounts.filter((account) => slice?.axis !== 'account' || slice.id === account.id);
  const combination: GridResult<CellResult>['combination'][number][] = [];
  const account: GridResult<CellResult>['account'][number][] = [];
  const result = (cell: ValidCell) => toCellResult(resolveCell(cell, source));
  for (const selected of accounts) {
    const common = { date: query.date, account: selected, includePending: query.includePending, includeUnverified: query.includeUnverified };
    for (const product of dataset.products.values()) {
      if (slice?.axis === 'product' && slice.id !== product.id) continue;
      for (const metric of dataset.metrics.values()) {
        if (metric.scope === 'combination' && (slice?.axis !== 'metric' || slice.id === metric.id)) combination.push({ account: selected.id, product: product.id, metric: metric.id, result: result({ ...common, product, metric }) });
      }
    }
    for (const metric of dataset.metrics.values()) {
      if (metric.scope === 'account' && slice?.axis !== 'product' && (slice?.axis !== 'metric' || slice.id === metric.id)) account.push({ account: selected.id, metric: metric.id, result: result({ ...common, metric }) });
    }
  }
  return { accounts: accounts.map(({ id }) => id), combination, account };
}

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
  const accounts = query.accounts ?? [...dataset.accounts.values()].filter((account) =>
    source.rules.some((rule) => rule.accounts.includes(account.id) && inPeriod(rule, query.date) && !isPending(rule.legal_status)),
  );
  const combination: GridResult<CellResult>['combination'][number][] = [];
  const account: GridResult<CellResult>['account'][number][] = [];
  const result = (cell: ValidCell) => toCellResult(resolveCell(cell, source));
  for (const selected of accounts) {
    const common = { date: query.date, account: selected, includePending: query.includePending, includeUnverified: query.includeUnverified };
    for (const product of dataset.products.values()) {
      for (const metric of dataset.metrics.values()) {
        if (metric.scope === 'combination') combination.push({ account: selected.id, product: product.id, metric: metric.id, result: result({ ...common, product, metric }) });
      }
    }
    for (const metric of dataset.metrics.values()) {
      if (metric.scope === 'account') account.push({ account: selected.id, metric: metric.id, result: result({ ...common, metric }) });
    }
  }
  return { accounts: accounts.map(({ id }) => id), combination, account };
}

import type { ValidCell, ValidDiffGrid, ValidGrid } from './arguments.ts';
import { inPeriod, resolveCell, toCellResult } from './cell.ts';
import type { CellResult, CellSource } from './cell.ts';
import type { Dataset } from './dataset.ts';
import { diffCell } from './diff.ts';
import type { DiffResult } from './diff.ts';
import { isPending } from './rule.ts';

export type GridResult<Result> = {
  readonly accounts: readonly string[];
  readonly combination: readonly { readonly account: string; readonly product: string; readonly metric: string; readonly result: Result }[];
  readonly account: readonly { readonly account: string; readonly metric: string; readonly result: Result }[];
};

function enumerateGrid<Result>(query: ValidGrid | ValidDiffGrid, dataset: Dataset, source: CellSource, result: (cell: ValidCell) => Result): GridResult<Result> {
  const date = 'date' in query ? query.date : query.from;
  const dates = 'date' in query ? [query.date] : [query.from, query.to];
  const selectedAccounts = query.accounts ?? [...dataset.accounts.values()].filter((account) =>
    source.rules.some((rule) => rule.accounts.includes(account.id) && dates.some((day) => inPeriod(rule, day)) && !isPending(rule.legal_status)),
  );
  const { slice } = query;
  const accounts = selectedAccounts.filter((account) => slice?.axis !== 'account' || slice.id === account.id);
  const combination: GridResult<Result>['combination'][number][] = [];
  const account: GridResult<Result>['account'][number][] = [];
  const products = [...dataset.products.values()].filter((product) => slice?.axis !== 'product' || slice.id === product.id);
  const metrics = [...dataset.metrics.values()].filter((metric) => slice?.axis !== 'metric' || slice.id === metric.id);
  const combinationMetrics = metrics.filter((metric) => metric.scope === 'combination');
  const accountMetrics = slice?.axis === 'product' ? [] : metrics.filter((metric) => metric.scope === 'account');
  for (const selected of accounts) {
    const common = { date, account: selected, includePending: query.includePending, includeUnverified: query.includeUnverified };
    for (const product of products) {
      for (const metric of combinationMetrics) {
        combination.push({ account: selected.id, product: product.id, metric: metric.id, result: result({ ...common, product, metric }) });
      }
    }
    for (const metric of accountMetrics) {
      account.push({ account: selected.id, metric: metric.id, result: result({ ...common, metric }) });
    }
  }
  return { accounts: accounts.map(({ id }) => id), combination, account };
}

export function grid(query: ValidGrid, dataset: Dataset, source: CellSource): GridResult<CellResult> {
  return enumerateGrid(query, dataset, source, (cell) => toCellResult(resolveCell(cell, source)));
}

export function diffGrid(query: ValidDiffGrid, dataset: Dataset, source: CellSource): GridResult<DiffResult> {
  return enumerateGrid(query, dataset, source, (cell) => diffCell({ from: cell, to: { ...cell, date: query.to } }, source));
}

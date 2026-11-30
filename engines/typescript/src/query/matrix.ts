import { diffGrid, grid } from './grid.ts';
import type { GridResult } from './grid.ts';
import { parseCellQuery, parseDiffQuery, parseGridQuery, parseDiffGridQuery, QueryError, unknownId } from './arguments.ts';
import type { CellQuery, DiffQuery, DiffGridQuery, GridQuery, QueryItemKind } from './arguments.ts';
import { hasOwnRule, resolveCell, toCellResult } from './cell.ts';
import type { CellResult } from './cell.ts';
import { diffCell } from './diff.ts';
import type { DiffResult } from './diff.ts';
import { jsonCopy } from './json-copy.ts';
import { createDataset } from './dataset.ts';
import type { Account, DatasetInput, Member, Metric, Product, Rule, Source } from './dataset.ts';

/** The four axes, each in the order of the taxonomy file. */
export type Taxonomy = {
  readonly accounts: readonly Account[];
  readonly products: readonly Product[];
  readonly metrics: readonly Metric[];
  readonly components: readonly Member[];
};

/**
 * Everything a caller can ask of one dataset. Nothing it returns is shared with the matrix,
 * so changing a returned value changes neither the matrix nor a later answer.
 */
export type Matrix = {
  /** The axes, for a caller that builds controls or a grid. Each read is a new copy. */
  readonly taxonomy: Taxonomy;
  /** QUERY.md "칸 조회". Throws `QueryError` for arguments the caller can fix. */
  cell(query: CellQuery): CellResult;
  /**
   * Whether a rule of the queried metric itself applies to the cell on that date, chosen as `cell` chooses rules, even
   * where `cell` answers `ineligible` because an eligibility rule makes the combination untradable. Throws as `cell` does.
   */
  ruled(query: CellQuery): boolean;
  grid(query: GridQuery): GridResult<CellResult>;
  diffGrid(query: DiffGridQuery): GridResult<DiffResult>;
  /** QUERY.md "두 날짜 비교". Throws `QueryError` for arguments the caller can fix. */
  diff(query: DiffQuery): DiffResult;
  /** The full recorded rule behind an entry's `rule_id`. Throws `QueryError` for an ID that does not exist. */
  rule(id: string): Rule;
  /** A source a rule names. Throws `QueryError` for an ID that does not exist. */
  source(id: string): Source;
};

function find<T>(kind: QueryItemKind, items: ReadonlyMap<string, T>, id: string): T {
  const item = items.get(id);
  if (item === undefined) throw new QueryError([unknownId(kind, id)]);
  return item;
}

/** Throws `DataError` when the data cannot be built. */
export function createMatrix(input: DatasetInput): Matrix {
  const dataset = createDataset(input);
  const source = { rules: [...dataset.rules.values()], componentOrder: [...dataset.components.keys()] };
  return {
    get taxonomy() {
      return jsonCopy({
        accounts: [...dataset.accounts.values()],
        products: [...dataset.products.values()],
        metrics: [...dataset.metrics.values()],
        components: [...dataset.components.values()],
      });
    },
    cell: (query) => toCellResult(resolveCell(parseCellQuery(dataset, query), source)),
    ruled: (query) => hasOwnRule(parseCellQuery(dataset, query), source),
    diffGrid: (query) => diffGrid(parseDiffGridQuery(dataset, query), dataset, source),
    grid: (query) => grid(parseGridQuery(dataset, query), dataset, source),
    diff: (query) => diffCell(parseDiffQuery(dataset, query), source),
    rule: (id) => jsonCopy(find('rule', dataset.rules, id)),
    source: (id) => jsonCopy(find('source', dataset.sources, id)),
  };
}

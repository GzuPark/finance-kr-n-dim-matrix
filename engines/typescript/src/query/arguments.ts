import type { Account, Dataset, Metric, Product } from './dataset.ts';

/** What a caller asks. The keys are the ones in `docs/data/QUERY.md` and `tests/contract/cases.json`. */
export type CellQuery = {
  /** `YYYY-MM-DD`, a real calendar day. */
  readonly date: string;
  readonly account: string;
  /** Required exactly when the metric's scope is `combination`. */
  readonly product?: string;
  readonly metric: string;
  /** Default false. Includes `proposed` and `passed` rules. */
  readonly include_pending?: boolean;
  /** Default false. Includes `unverified` rules. */
  readonly include_unverified?: boolean;
};

export type QueryItemKind = 'account' | 'product' | 'metric' | 'rule' | 'source';

/** One mistake in the arguments of a query. */
export type QueryProblem = { readonly message: string } & (
  | { readonly code: 'invalid_date'; readonly date: string }
  | { readonly code: 'unknown_id'; readonly kind: QueryItemKind; readonly id: string }
  /** An account-scope metric was asked with a product. */
  | { readonly code: 'product_not_allowed'; readonly metric: string; readonly product: string }
  /** A combination-scope metric was asked without a product. */
  | { readonly code: 'product_required'; readonly metric: string }
);

/** A mistake the caller can fix in its arguments. Carries every problem found, and never none. A data problem is a `DataError`. */
export class QueryError extends Error {
  readonly problems: readonly [QueryProblem, ...QueryProblem[]];

  constructor(problems: readonly [QueryProblem, ...QueryProblem[]]) {
    super(problems.map((problem) => problem.message).join('\n'));
    this.name = 'QueryError';
    this.problems = problems;
  }
}

export const unknownId = (kind: QueryItemKind, id: string): QueryProblem => ({
  code: 'unknown_id',
  kind,
  id,
  message: `${kind} ${JSON.stringify(id)} does not exist`,
});

declare const dayBrand: unique symbol;
/** A real calendar day in `YYYY-MM-DD`. Only `parseDay` makes one, so comparing it with a stored `IsoDate` as a string is sound. */
export type Day = string & { readonly [dayBrand]: true };

type AccountMetric = Extract<Metric, { readonly scope: 'account' }>;
type CombinationMetric = Extract<Metric, { readonly scope: 'combination' }>;

/** What the selection trusts. The metric's scope and the product agree by type. */
export type ValidCell = {
  readonly date: Day;
  readonly account: Account;
  readonly includePending: boolean;
  readonly includeUnverified: boolean;
} & (
  | { readonly metric: AccountMetric; readonly product?: never }
  | { readonly metric: CombinationMetric; readonly product: Product }
);

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const isLeap = (year: number): boolean => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

function daysIn(year: number, month: number): number {
  if (month === 2) return isLeap(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function parseDay(date: string): Day | undefined {
  const match = DAY_PATTERN.exec(date);
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month) ? (date as Day) : undefined;
}

type Scope = { readonly metric: AccountMetric; readonly product?: never } | { readonly metric: CombinationMetric; readonly product: Product };

/** Checks the metric, then the product against the metric's scope. Reports nothing about the product when the metric is unknown. */
function parseScope(lookups: Pick<Dataset, 'products' | 'metrics'>, query: CellQuery, problems: QueryProblem[]): Scope | undefined {
  const metric = lookups.metrics.get(query.metric);
  if (!metric) {
    problems.push(unknownId('metric', query.metric));
    return undefined;
  }
  if (metric.scope === 'account') {
    if (query.product === undefined) return { metric };
    problems.push({
      code: 'product_not_allowed',
      metric: metric.id,
      product: query.product,
      message: `metric ${metric.id} is per account, so a product (${JSON.stringify(query.product)}) cannot be given`,
    });
    return undefined;
  }
  if (query.product === undefined) {
    problems.push({ code: 'product_required', metric: metric.id, message: `metric ${metric.id} is per product, so a product is required` });
    return undefined;
  }
  const product = lookups.products.get(query.product);
  if (!product) {
    problems.push(unknownId('product', query.product));
    return undefined;
  }
  return { metric, product };
}

/** Throws a `QueryError` with every problem found, in the order date, account, metric, product. */
export function parseCellQuery(lookups: Pick<Dataset, 'accounts' | 'products' | 'metrics'>, query: CellQuery): ValidCell {
  const problems: QueryProblem[] = [];
  const date = parseDay(query.date);
  if (!date) problems.push({ code: 'invalid_date', date: query.date, message: `${JSON.stringify(query.date)} is not a calendar day in YYYY-MM-DD` });
  const account = lookups.accounts.get(query.account);
  if (!account) problems.push(unknownId('account', query.account));
  const scope = parseScope(lookups, query, problems);

  const [first, ...rest] = problems;
  if (first) throw new QueryError([first, ...rest]);
  if (!date || !account || !scope) throw new Error('a part of the query is missing without a problem');
  return { ...scope, date, account, includePending: query.include_pending ?? false, includeUnverified: query.include_unverified ?? false };
}

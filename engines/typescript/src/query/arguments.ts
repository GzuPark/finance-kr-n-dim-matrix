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

const parseDay = (date: string): Day => date as Day;

export function parseCellQuery(lookups: Pick<Dataset, 'accounts' | 'products' | 'metrics'>, query: CellQuery): ValidCell {
  const account = lookups.accounts.get(query.account);
  const metric = lookups.metrics.get(query.metric);
  if (!account || !metric) throw new Error('unsupported query');
  const common = {
    date: parseDay(query.date),
    account,
    includePending: query.include_pending ?? false,
    includeUnverified: query.include_unverified ?? false,
  };
  if (metric.scope === 'account') return { ...common, metric };
  const product = query.product === undefined ? undefined : lookups.products.get(query.product);
  if (!product) throw new Error('unsupported query');
  return { ...common, metric, product };
}

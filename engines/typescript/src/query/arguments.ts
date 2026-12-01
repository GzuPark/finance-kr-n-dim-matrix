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

/** The same cell on two dates. Everything but the dates is as in `CellQuery`. `from` may be later than or equal to `to`. */
export type DiffQuery = Omit<CellQuery, 'date'> & {
  /** `YYYY-MM-DD`, a real calendar day. */
  readonly from: string;
  /** `YYYY-MM-DD`, a real calendar day. */
  readonly to: string;
};

type DateKey = 'date' | 'from' | 'to';
export type GridSlice = { readonly axis: 'account' | 'product' | 'metric'; readonly id: string };

export type GridQuery = Pick<CellQuery, 'date' | 'include_pending' | 'include_unverified'> & {
  readonly accounts?: readonly string[];
  readonly slice?: GridSlice;
};

export type DiffGridQuery = Omit<GridQuery, 'date'> & Pick<DiffQuery, 'from' | 'to'>;

type QueryKey = keyof CellQuery | keyof DiffQuery | keyof GridQuery;

export type QueryItemKind = 'account' | 'product' | 'metric' | 'rule' | 'source';

/** One mistake in the arguments of a query. */
export type QueryProblem = { readonly message: string } & (
  /** `key` says which date it is. `date` is the value that was given. */
  | { readonly code: 'invalid_date'; readonly key: DateKey; readonly date: string }
  | { readonly code: 'unknown_id'; readonly kind: QueryItemKind; readonly id: string }
  /** The value of a key has the wrong type, which a caller who ignores the types can pass. */
  | { readonly code: 'invalid_argument'; readonly key: QueryKey | 'situation' | 'view' | 'cell' | 'axis' | 'id' | 'cells'; readonly expected: 'string' | 'boolean' | 'string[]' | 'GridSlice' | 'CubeView' | 'CellRef' | 'SelectableSituation' | 'Axis' | 'TableCell[]' }
  /** A slice the cube has no cells for, an ID the taxonomy lacks among them. */
  | { readonly code: 'not_in_cube'; readonly axis: 'account' | 'product' | 'metric'; readonly id: string }
  /** A cell the cube cannot pick: one it lacks, one of an account not put in, or a dimmed one. */
  | { readonly code: 'not_selectable'; readonly account: string; readonly product?: string; readonly metric: string }
  /** An account-scope metric was asked with a product. */
  | { readonly code: 'product_not_allowed'; readonly metric: string; readonly product: string }
  /** A combination-scope metric was asked without a product. */
  | { readonly code: 'product_required'; readonly metric: string }
);

/**
 * A mistake the caller can fix in its arguments. Carries every problem found, and never none. A data problem is a
 * `DataError`. A key of the wrong type hides every other kind of problem: only the `invalid_argument` problems are
 * kept, since a value of the wrong type leaves the meaning of the rest of the query unread.
 */
export class QueryError extends Error {
  readonly problems: readonly [QueryProblem, ...QueryProblem[]];

  constructor(found: readonly [QueryProblem, ...QueryProblem[]]) {
    const [firstShape, ...otherShapes] = found.filter((problem) => problem.code === 'invalid_argument');
    const problems: readonly [QueryProblem, ...QueryProblem[]] = firstShape ? [firstShape, ...otherShapes] : found;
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
export type Day = string & { readonly [dayBrand]: true };

type AccountMetric = Extract<Metric, { readonly scope: 'account' }>;
type CombinationMetric = Extract<Metric, { readonly scope: 'combination' }>;

type CellWithoutDate = {
  readonly account: Account;
  readonly includePending: boolean;
  readonly includeUnverified: boolean;
} & (
  | { readonly metric: AccountMetric; readonly product?: never }
  | { readonly metric: CombinationMetric; readonly product: Product }
);

export type ValidCell = CellWithoutDate & { readonly date: Day };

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

type RawQuery = Readonly<Partial<Record<QueryKey, unknown>>>;

type Read<T> = { readonly ok: true; readonly value: T } | { readonly ok: false };

const isString = (value: unknown): value is string => typeof value === 'string';
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';

function required<T>(raw: RawQuery, key: QueryKey, expected: 'string' | 'boolean', guard: (value: unknown) => value is T, problems: QueryProblem[]): Read<T> {
  const value = raw[key];
  if (guard(value)) return { ok: true, value };
  problems.push({ code: 'invalid_argument', key, expected, message: `${key} must be a ${expected}` });
  return { ok: false };
}

function optional<T>(raw: RawQuery, key: QueryKey, expected: 'string' | 'boolean', guard: (value: unknown) => value is T, problems: QueryProblem[]): Read<T | undefined> {
  return raw[key] === undefined ? { ok: true, value: undefined } : required(raw, key, expected, guard, problems);
}

function readDay(raw: RawQuery, key: DateKey, problems: QueryProblem[]): Day | undefined {
  const given = required(raw, key, 'string', isString, problems);
  if (!given.ok) return undefined;
  const day = parseDay(given.value);
  if (!day) problems.push({ code: 'invalid_date', key, date: given.value, message: `${key} ${JSON.stringify(given.value)} is not a calendar day in YYYY-MM-DD` });
  return day;
}

function parseMetric(lookups: Pick<Dataset, 'metrics'>, id: Read<string>, problems: QueryProblem[]): Metric | undefined {
  if (!id.ok) return undefined;
  const metric = lookups.metrics.get(id.value);
  if (!metric) problems.push(unknownId('metric', id.value));
  return metric;
}

type Scope = { readonly metric: AccountMetric; readonly product?: never } | { readonly metric: CombinationMetric; readonly product: Product };

/** An unresolved metric has no scope, so only whether the product exists is checked. */
function parseScope(
  lookups: Pick<Dataset, 'products'>,
  metric: Metric | undefined,
  id: Read<string | undefined>,
  problems: QueryProblem[],
): Scope | undefined {
  if (!id.ok) return undefined;
  const product = id.value === undefined ? undefined : lookups.products.get(id.value);
  if (metric === undefined) {
    if (id.value !== undefined && !product) problems.push(unknownId('product', id.value));
    return undefined;
  }
  if (metric.scope === 'account') {
    if (id.value === undefined) return { metric };
    problems.push({
      code: 'product_not_allowed',
      metric: metric.id,
      product: id.value,
      message: `metric ${metric.id} is per account, so a product (${JSON.stringify(id.value)}) cannot be given`,
    });
    return undefined;
  }
  if (id.value === undefined) {
    problems.push({ code: 'product_required', metric: metric.id, message: `metric ${metric.id} is per product, so a product is required` });
    return undefined;
  }
  if (!product) {
    problems.push(unknownId('product', id.value));
    return undefined;
  }
  return { metric, product };
}

type Lookups = Pick<Dataset, 'accounts' | 'products' | 'metrics'>;

function readCellWithoutDate(lookups: Lookups, query: RawQuery, problems: QueryProblem[]): CellWithoutDate | undefined {
  const rawAccount = required(query, 'account', 'string', isString, problems);
  const account = rawAccount.ok ? lookups.accounts.get(rawAccount.value) : undefined;
  if (rawAccount.ok && !account) problems.push(unknownId('account', rawAccount.value));

  const metric = parseMetric(lookups, required(query, 'metric', 'string', isString, problems), problems);
  const scope = parseScope(lookups, metric, optional(query, 'product', 'string', isString, problems), problems);
  const includePending = optional(query, 'include_pending', 'boolean', isBoolean, problems);
  const includeUnverified = optional(query, 'include_unverified', 'boolean', isBoolean, problems);

  if (!account || !scope || !includePending.ok || !includeUnverified.ok) return undefined;
  return { ...scope, account, includePending: includePending.value ?? false, includeUnverified: includeUnverified.value ?? false };
}

function failWith(problems: readonly QueryProblem[]): never {
  const [first, ...rest] = problems;
  if (first) throw new QueryError([first, ...rest]);
  throw new Error('a part of the query is missing without a problem');
}

export function parseCellQuery(lookups: Lookups, query: RawQuery): ValidCell {
  const problems: QueryProblem[] = [];
  const date = readDay(query, 'date', problems);
  const cell = readCellWithoutDate(lookups, query, problems);
  return date && cell ? { ...cell, date } : failWith(problems);
}

export function parseDiffQuery(lookups: Lookups, query: RawQuery): { readonly from: ValidCell; readonly to: ValidCell } {
  const problems: QueryProblem[] = [];
  const from = readDay(query, 'from', problems);
  const to = readDay(query, 'to', problems);
  const cell = readCellWithoutDate(lookups, query, problems);
  return from && to && cell ? { from: { ...cell, date: from }, to: { ...cell, date: to } } : failWith(problems);
}

type GridSelection = {
  readonly slice: GridSlice | undefined;
  readonly accounts: readonly Account[] | undefined;
  readonly includePending: boolean;
  readonly includeUnverified: boolean;
};

export type ValidGrid = GridSelection & { readonly date: Day };
export type ValidDiffGrid = GridSelection & { readonly from: Day; readonly to: Day };

function readSlice(lookups: Lookups, given: unknown, problems: QueryProblem[]): GridSlice | undefined {
  if (given === undefined) return undefined;
  if (given !== null && typeof given === 'object' && 'axis' in given && 'id' in given && typeof given.id === 'string') {
    const { axis, id } = given;
    if (axis === 'account' || axis === 'product' || axis === 'metric') {
      const items = axis === 'account' ? lookups.accounts : axis === 'product' ? lookups.products : lookups.metrics;
      if (!items.has(id)) problems.push(unknownId(axis, id));
      return { axis, id };
    }
  }
  problems.push({ code: 'invalid_argument', key: 'slice', expected: 'GridSlice', message: 'slice must have an account, product, or metric axis and a string id' });
  return undefined;
}

function readGridSelection(lookups: Lookups, query: RawQuery, problems: QueryProblem[]): GridSelection | undefined {
  const includePending = optional(query, 'include_pending', 'boolean', isBoolean, problems);
  const includeUnverified = optional(query, 'include_unverified', 'boolean', isBoolean, problems);
  const slice = readSlice(lookups, query.slice, problems);
  let accounts: readonly Account[] | undefined;
  if (query.accounts !== undefined) {
    const ids = Array.isArray(query.accounts) ? [...query.accounts] : undefined;
    if (!ids || !ids.every(isString)) {
      problems.push({ code: 'invalid_argument', key: 'accounts', expected: 'string[]', message: 'accounts must be a string[]' });
    } else {
      const selected = new Set<string>(ids);
      for (const id of selected) {
        if (!lookups.accounts.has(id)) problems.push(unknownId('account', id));
      }
      accounts = [...lookups.accounts.values()].filter((account) => selected.has(account.id));
    }
  }
  if (!includePending.ok || !includeUnverified.ok) return undefined;
  return { accounts, slice, includePending: includePending.value ?? false, includeUnverified: includeUnverified.value ?? false };
}

export function parseGridQuery(lookups: Lookups, query: RawQuery): ValidGrid {
  const problems: QueryProblem[] = [];
  const date = readDay(query, 'date', problems);
  const selection = readGridSelection(lookups, query, problems);
  return !problems.length && date && selection ? { ...selection, date } : failWith(problems);
}

export function parseDiffGridQuery(lookups: Lookups, query: RawQuery): ValidDiffGrid {
  const problems: QueryProblem[] = [];
  const from = readDay(query, 'from', problems);
  const to = readDay(query, 'to', problems);
  const selection = readGridSelection(lookups, query, problems);
  return !problems.length && from && to && selection ? { ...selection, from, to } : failWith(problems);
}

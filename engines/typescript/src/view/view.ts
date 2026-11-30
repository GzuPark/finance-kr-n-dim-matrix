import { isPending, QueryError } from '../query/index.ts';
import type { CellQuery, CellResult, DiffResult, Entry, GridQuery, GridResult, Matrix, QueryProblem } from '../query/index.ts';
import { parseDecimal } from './decimal.ts';
import type { CellDisplay, CellInput, ChangedCell, CubeAxisName, CubeModel, CubeView, DisplayTable, Item, ItemValue, Slice } from './model.ts';
import { layoutCube } from './cube.ts';
import { readSlicing, readView } from './cube-view.ts';
import { keepRuled } from './input.ts';
import { coordinateKey, fillSlice, planSlice } from './slice-table.ts';
import type { Coordinate } from './slice-table.ts';
import { reduceCell } from './reduce.ts';
import { numberFootnotes } from './table.ts';
import { SELECTABLE_SITUATIONS } from './vocabulary.ts';
import type { SelectableSituation } from './vocabulary.ts';

/** What a view reads. A `Matrix` satisfies it, and so does a fake in a test. */
export type ViewSource = Pick<Matrix, 'cell' | 'diffGrid' | 'grid' | 'rule' | 'taxonomy'>;

/** A cell query and the situation the table is read in. */
export type DisplayQuery = CellQuery & {
  /** Absent means the default assumption. */
  readonly situation?: SelectableSituation;
};

/** The cells of a table, in reading order, under the fields they share. */
export type TableQuery = Pick<DisplayQuery, 'date' | 'situation' | 'include_pending' | 'include_unverified'> & {
  readonly cells: readonly { readonly account: string; readonly product?: string; readonly metric: string }[];
};

/** The grid of the cube: the day, the accounts to put in, and whether a government proposal counts. */
export type CubeQuery = Pick<GridQuery, 'date' | 'accounts' | 'include_pending'> & {
  /** The day to compare with. Cells the two-date query finds a change in are marked changed. Absent means no comparison. */
  readonly compare?: string;
  /** Absent means the whole cube. */
  readonly view?: CubeView;
};

/** The values of one slice of the cube, read for the same grid as `CubeQuery` and in a situation. */
export type SliceQuery = Pick<CubeQuery, 'date' | 'accounts' | 'include_pending' | 'compare'> & {
  readonly axis: CubeAxisName;
  readonly id: string;
  /** Absent means the default assumption. */
  readonly situation?: SelectableSituation;
};

export type View = {
  /** The situations a screen can offer, for a picker. Each read is a new copy. */
  readonly situations: readonly SelectableSituation[];
  /** The one value of a cell, with its footnotes. CELL_VALUE.md. Throws `QueryError` for arguments the caller can fix, a `situation` among them. */
  display(query: DisplayQuery): CellDisplay;
  /** The cells with their footnotes numbered for one table. Throws `QueryError` with the problems of the first invalid cell, and of the `situation`. */
  displayTable(query: TableQuery): DisplayTable;
  /** The cube of one day under the default situation. Throws `QueryError` for arguments the caller can fix. */
  cube(query: CubeQuery): CubeModel;
  /**
   * The values of one slice for a table, numbered as one table. Throws `QueryError` for an id that is not in the
   * cube, a view that is malformed, and a `situation`, as `display` does.
   */
  slice(query: SliceQuery): Slice;
  /**
   * The cells that changed between `compare` and `date`, combination cells first and then account-scope cells,
   * each in grid order. It includes account-scope cells, which the whole cube does not draw. Throws `QueryError`
   * for arguments the caller can fix, a bad `compare` among them.
   */
  changes(query: Pick<CubeQuery, 'date' | 'accounts' | 'include_pending'> & { readonly compare: string }): readonly ChangedCell[];
};

/** The fields of a table query that every cell query shares. */
const SHARED_KEYS = ['date', 'include_pending', 'include_unverified'] as const;

/** What one entry holds, as the reduction reads it. */
function toItemValue(entry: Entry): ItemValue {
  switch (entry.state) {
    case 'value': {
      const { value } = entry;
      switch (value.type) {
        case 'rate':
          return { type: 'rate', rate: parseDecimal(value.rate), base: value.base };
        case 'amount':
          return { type: 'amount', amount: value.amount };
        case 'duration':
          return { type: 'duration', years: value.years };
        case 'text':
          return { type: 'text', text: value.text };
        default: {
          const unreachable: never = value;
          return unreachable;
        }
      }
    }
    case 'unknown':
      return { type: 'unknown' };
    case 'not_applicable':
      return { type: 'not_applicable' };
    case 'exempt':
    case 'deferred':
    case 'unlimited':
    case 'no_enrollment_requirement':
    case 'allowed':
    case 'ineligible':
      return { type: 'state', state: entry.state };
    default: {
      const unreachable: never = entry;
      return unreachable;
    }
  }
}

const isSelectable = (value: unknown): value is SelectableSituation => SELECTABLE_SITUATIONS.some((situation) => situation === value);
const isChoice = (value: unknown): value is SelectableSituation | undefined => value === undefined || isSelectable(value);

const INVALID_SITUATION: QueryProblem = {
  code: 'invalid_argument',
  key: 'situation',
  expected: 'situation',
  message: `situation must be absent or one of ${SELECTABLE_SITUATIONS.map((situation) => JSON.stringify(situation)).join(', ')}`,
};

/**
 * Runs `read` once and checks the situation. One `QueryError` carries the problems of `read` first and the
 * problem of the situation last.
 */
function readInSituation<T>(situation: unknown, read: () => T): readonly [T, SelectableSituation | undefined] {
  try {
    const answer = read();
    if (isChoice(situation)) return [answer, situation];
  } catch (error) {
    if (!(error instanceof QueryError) || isChoice(situation)) throw error;
    throw new QueryError([...error.problems, INVALID_SITUATION]);
  }
  throw new QueryError([INVALID_SITUATION]);
}

type Attempt<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: QueryError };

function attempt<T>(run: () => T): Attempt<T> {
  try {
    return { ok: true, value: run() };
  } catch (error) {
    if (!(error instanceof QueryError)) throw error;
    return { ok: false, error };
  }
}

/**
 * Runs `read` and `check` both. When only one fails its `QueryError` comes out as it is; when both fail one
 * `QueryError` carries the problems of `read` first and those of `check` last.
 */
function readBoth<A, B>(read: () => A, check: () => B): readonly [A, B] {
  const first = attempt(read);
  const second = attempt(check);
  if (!first.ok) throw second.ok ? first.error : new QueryError([...first.error.problems, ...second.error.problems]);
  if (!second.ok) throw second.error;
  return [first.value, second.value];
}

/** Reads a taxonomy once, and each entry's rule when a cell is asked. */
export function createView(source: ViewSource): View {
  const componentNames = new Map(source.taxonomy.components.map((component) => [component.id, component.name]));
  const taxonomy = source.taxonomy;
  const memberNames = {
    account: new Map(taxonomy.accounts.map(({ id, name }) => [id, name])),
    product: new Map(taxonomy.products.map(({ id, name }) => [id, name])),
    metric: new Map(taxonomy.metrics.map(({ id, name }) => [id, name])),
  };

  const toItem = (entry: Entry): Item => {
    const rule = source.rule(entry.rule_id);
    return {
      ...(entry.component !== undefined && { component: { id: entry.component, name: componentNames.get(entry.component) ?? entry.component } }),
      ...(entry.conditions !== undefined && { conditions: entry.conditions }),
      ...(rule.situation !== undefined && { situation: rule.situation }),
      pending: isPending(rule.legal_status),
      value: toItemValue(entry),
    };
  };

  const toInput = (result: CellResult): CellInput => {
    if (result.status === 'unknown') return { status: 'unknown' };
    if (result.status === 'ineligible') return { status: 'ineligible', pending: isPending(source.rule(result.eligibility_rule).legal_status) };
    const [first, ...rest] = result.entries;
    return { status: 'resolved', items: [toItem(first), ...rest.map(toItem)] };
  };

  const readGrid = ({ date, accounts, include_pending }: Pick<CubeQuery, 'date' | 'accounts' | 'include_pending'>) =>
    source.grid({ date, ...(accounts !== undefined && { accounts }), ...(include_pending !== undefined && { include_pending }) });

  type Compared<Diff> = { readonly grid: GridResult<CellResult>; readonly diff: Diff };

  /**
   * The grid, and with a comparison date the two-date answer for the same accounts. When the grid fails, the
   * comparison date is still checked, so one `QueryError` carries the problems of the grid first and then those of `compare`.
   */
  function readCompared(query: Pick<CubeQuery, 'date' | 'accounts' | 'include_pending'> & { readonly compare: string }): Compared<GridResult<DiffResult>>;
  function readCompared(query: Pick<CubeQuery, 'date' | 'accounts' | 'include_pending' | 'compare'>): Compared<GridResult<DiffResult> | undefined>;
  function readCompared(query: Pick<CubeQuery, 'date' | 'accounts' | 'include_pending' | 'compare'>): Compared<GridResult<DiffResult> | undefined> {
    const { date, include_pending, compare } = query;
    const read = attempt(() => readGrid(query));
    if (compare === undefined) {
      if (!read.ok) throw read.error;
      return { grid: read.value, diff: undefined };
    }
    if (!read.ok) {
      const own = attempt(() => source.diffGrid({ from: compare, to: compare, accounts: [] }));
      throw new QueryError([...read.error.problems, ...(own.ok ? [] : own.error.problems.filter((problem) => 'key' in problem && problem.key === 'from'))]);
    }
    return { grid: read.value, diff: source.diffGrid({ from: compare, to: date, accounts: read.value.accounts, ...(include_pending !== undefined && { include_pending }) }) };
  }

  const changedIn = (diff: GridResult<DiffResult> | undefined): ReadonlySet<string> | undefined =>
    diff && new Set([...diff.combination, ...diff.account].filter(({ result }) => result.changes.length > 0).map((cell) => coordinateKey(cell)));

  return {
    get situations() {
      return [...SELECTABLE_SITUATIONS];
    },
    display({ situation, ...cell }) {
      const [answer, chosen] = readInSituation(situation, () => source.cell(cell));
      return reduceCell(toInput(answer), chosen);
    },
    displayTable(table) {
      const { cells, situation } = table;
      const shared = Object.fromEntries(SHARED_KEYS.flatMap((key) => (table[key] === undefined ? [] : [[key, table[key]]]))) as Pick<CellQuery, (typeof SHARED_KEYS)[number]>;
      const [answers, chosen] = readInSituation(situation, () => cells.map((cell) => source.cell({ ...shared, account: cell?.account, ...(cell?.product !== undefined && { product: cell.product }), metric: cell?.metric })));
      return numberFootnotes(answers.map((answer) => reduceCell(toInput(answer), chosen)));
    },
    slice({ situation, axis, id, date, accounts, include_pending, compare }) {
      const [{ grid, plan, changed }, chosen] = readInSituation(situation, () => {
        const [{ grid: read, diff }, shown] = readBoth(() => readCompared({ date, accounts, include_pending, compare }), () => readSlicing({ mode: 'slice', axis, id }));
        const changed = changedIn(diff);
        const slot = (cell: Coordinate & { result: CellResult }) => ({ metric: cell.metric, unknown: cell.result.status === 'unknown', changed: changed?.has(coordinateKey(cell)) ?? false });
        const combination = keepRuled(read.combination.map(slot)).metrics;
        const plate = keepRuled(read.account.map(slot)).metrics;
        const products = source.taxonomy.products.map((product) => product.id);
        return { grid: read, changed, plan: planSlice(shown.axis, shown.id, { accounts: read.accounts, products, combination, plate }) };
      });
      const results = new Map([...grid.combination, ...grid.account].map(({ result, ...at }) => [coordinateKey(at), result]));
      const display = (at: Coordinate): CellDisplay => reduceCell(toInput(results.get(coordinateKey(at))!), chosen);
      return fillSlice(plan, display, memberNames, changed && ((at) => changed.has(coordinateKey(at))));
    },
    changes(query) {
      const { diff } = readCompared(query);
      return [
        ...diff.combination.map(({ account, product, metric, result }): ChangedCell => ({ account, product, metric, diff: result })),
        ...diff.account.map(({ account, metric, result }): ChangedCell => ({ account, metric, diff: result })),
      ].filter((cell) => cell.diff.changes.length > 0);
    },
    cube({ date, accounts, include_pending, compare, view }) {
      const [{ grid, diff }, shown] = readBoth(() => readCompared({ date, accounts, include_pending, compare }), () => readView(view));
      const changed = changedIn(diff);
      const slot = ({ result, ...at }: { account: string; product?: string; metric: string; result: CellResult }) => ({
        ...at,
        display: reduceCell(toInput(result), undefined),
        unknown: result.status === 'unknown',
        changed: changed?.has(coordinateKey(at)) ?? false,
      });
      return layoutCube({
        accounts: grid.accounts,
        products: source.taxonomy.products.map(({ id }) => id),
        combination: grid.combination.map(slot),
        plate: grid.account.map(slot),
        names: memberNames,
      }, shown);
    },
  };
}

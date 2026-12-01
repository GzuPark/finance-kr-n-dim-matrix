import { isPending, QueryError } from '../query/index.ts';
import type { CellQuery, CellResult, Entry, GridQuery, Matrix, QueryProblem } from '../query/index.ts';
import { parseDecimal } from './decimal.ts';
import type { CellDisplay, CellInput, CellRef, CubeAxisName, CubeModel, CubeView, DisplayTable, Item, ItemValue, Slice } from './model.ts';
import { layoutCube } from './cube.ts';
import { readSliceAt, readView } from './cube-view.ts';
import { keepRuled, ruledMetrics } from './input.ts';
import { markSelected } from './selection.ts';
import { coordinateKey, fillSlice, planSlice } from './slice-table.ts';
import type { Coordinate } from './slice-table.ts';
import { reduceCell } from './reduce.ts';
import { numberFootnotes } from './table.ts';
import { SELECTABLE_SITUATIONS } from './vocabulary.ts';
import type { SelectableSituation } from './vocabulary.ts';

/** What a view reads. A `Matrix` satisfies it, and so does a fake in a test. */
export type ViewSource = Pick<Matrix, 'cell' | 'grid' | 'rule' | 'ruled' | 'taxonomy'>;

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
  /** Absent means the whole cube. */
  readonly view?: CubeView;
  /** The cell to mark `selected`. One that no undimmed cell of the model has is selected nowhere, and is not an error. */
  readonly selection?: CellRef;
};

/** The values of one slice of the cube, read for the same grid as `CubeQuery` and in a situation. */
export type SliceQuery = Pick<CubeQuery, 'date' | 'accounts' | 'include_pending'> & {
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
  expected: 'SelectableSituation',
  message: `situation must be absent or one of ${SELECTABLE_SITUATIONS.map((situation) => JSON.stringify(situation)).join(', ')}`,
};

const wrongType = (key: 'date' | 'cells' | 'account' | 'metric' | 'product' | 'include_pending' | 'include_unverified', expected: 'string' | 'boolean' | 'TableCell[]'): QueryProblem => ({
  code: 'invalid_argument',
  key,
  expected,
  message: `${key} must be a ${expected}`,
});

/**
 * The keys of a table query of the wrong type, in the order date, cells, the flags, and the situation. A list of cells
 * is checked cell by cell before any is read, and the first cell of the wrong shape is told by its keys; a cell that is
 * not an object has neither `account` nor `metric`.
 */
function tableShapeProblems(table: TableQuery): QueryProblem[] {
  const raw = table as unknown as Record<string, unknown>;
  const problems: QueryProblem[] = [];
  if (typeof raw.date !== 'string') problems.push(wrongType('date', 'string'));
  if (!Array.isArray(raw.cells)) {
    problems.push(wrongType('cells', 'TableCell[]'));
  } else {
    for (const given of raw.cells as unknown[]) {
      const cell = (typeof given === 'object' && given !== null ? given : {}) as Record<string, unknown>;
      const wrong: QueryProblem[] = [];
      if (typeof cell.account !== 'string') wrong.push(wrongType('account', 'string'));
      if (typeof cell.metric !== 'string') wrong.push(wrongType('metric', 'string'));
      if (cell.product !== undefined && typeof cell.product !== 'string') wrong.push(wrongType('product', 'string'));
      if (wrong.length) {
        problems.push(...wrong);
        break;
      }
    }
  }
  for (const key of ['include_pending', 'include_unverified'] as const) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') problems.push(wrongType(key, 'boolean'));
  }
  if (!isChoice(raw.situation)) problems.push(INVALID_SITUATION);
  return problems;
}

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

  /** The grid, and the metrics some rule of their own answers in it. */
  const readGrid = ({ date, accounts, include_pending }: Pick<CubeQuery, 'date' | 'accounts' | 'include_pending'>) => {
    const pending = include_pending !== undefined && { include_pending };
    const grid = source.grid({ date, ...(accounts !== undefined && { accounts }), ...pending });
    const ruled = ruledMetrics([...grid.combination, ...grid.account], ({ account, product, metric }) =>
      source.ruled({ date, account, ...(product !== undefined && { product }), metric, ...pending }),
    );
    return { ...grid, ruled };
  };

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
      const [firstShape, ...otherShapes] = tableShapeProblems(table);
      if (firstShape) throw new QueryError([firstShape, ...otherShapes]);
      const shared = Object.fromEntries(SHARED_KEYS.flatMap((key) => (table[key] === undefined ? [] : [[key, table[key]]]))) as Pick<CellQuery, (typeof SHARED_KEYS)[number]>;
      const [answers, chosen] = readInSituation(situation, () => cells.map((cell) => source.cell({ ...shared, account: cell?.account, ...(cell?.product !== undefined && { product: cell.product }), metric: cell?.metric })));
      return numberFootnotes(answers.map((answer) => reduceCell(toInput(answer), chosen)));
    },
    slice({ situation, axis, id, date, accounts, include_pending }) {
      const [{ grid, plan }, chosen] = readInSituation(situation, () => {
        const [read, shown] = readBoth(() => readGrid({ date, accounts, include_pending }), () => readSliceAt(axis, id));
        const combination = keepRuled(read.combination.map(({ metric }) => ({ metric, ruled: read.ruled.has(metric) }))).metrics;
        const plate = keepRuled(read.account.map(({ metric }) => ({ metric, ruled: read.ruled.has(metric) }))).metrics;
        const products = source.taxonomy.products.map((product) => product.id);
        return { grid: read, plan: planSlice(shown.axis, shown.id, { accounts: read.accounts, products, combination, plate }) };
      });
      const results = new Map([...grid.combination, ...grid.account].map(({ result, ...at }) => [coordinateKey(at), result]));
      const display = (at: Coordinate): CellDisplay => reduceCell(toInput(results.get(coordinateKey(at))!), chosen);
      return fillSlice(plan, display, memberNames);
    },
    cube({ date, accounts, include_pending, view, selection }) {
      const [grid, shown] = readBoth(() => readGrid({ date, accounts, include_pending }), () => readView(view));
      const slot = ({ result, ...at }: { account: string; product?: string; metric: string; result: CellResult }) => ({
        ...at,
        display: reduceCell(toInput(result), undefined),
        ruled: grid.ruled.has(at.metric),
      });
      const model = layoutCube({
        accounts: grid.accounts,
        products: source.taxonomy.products.map(({ id }) => id),
        combination: grid.combination.map(slot),
        plate: grid.account.map(slot),
        names: memberNames,
      }, shown);
      return { ...model, cells: markSelected(model.cells, selection) };
    },
  };
}

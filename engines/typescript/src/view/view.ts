import { isPending, QueryError } from '../query/index.ts';
import type { CellQuery, CellResult, Entry, Matrix, QueryProblem, Value } from '../query/index.ts';
import { parseDecimal } from './decimal.ts';
import type { CellDisplay, CellInput, DisplayTable, Item, ItemValue } from './model.ts';
import { reduceCell } from './reduce.ts';
import { numberFootnotes } from './table.ts';
import { SELECTABLE_SITUATIONS } from './vocabulary.ts';
import type { SelectableSituation } from './vocabulary.ts';

/** What a view reads. A `Matrix` satisfies it, and so does a fake in a test. */
export type ViewSource = Pick<Matrix, 'cell' | 'rule' | 'taxonomy'>;

/** A cell query and the situation the table is read in. */
export type DisplayQuery = CellQuery & {
  /** Absent means the default assumption. */
  readonly situation?: SelectableSituation;
};

/** The cells of a table, in reading order, under the fields they share. */
export type TableQuery = Pick<DisplayQuery, 'date' | 'situation' | 'include_pending' | 'include_unverified'> & {
  readonly cells: readonly { readonly account: string; readonly product?: string; readonly metric: string }[];
};

export type View = {
  /** The situations a screen can offer, for a picker. Each read is a new copy. */
  readonly situations: readonly SelectableSituation[];
  /** The one value of a cell, with its footnotes. CELL_VALUE.md. Throws `QueryError` for arguments the caller can fix, a `situation` among them. */
  display(query: DisplayQuery): CellDisplay;
  /** The cells with their footnotes numbered for one table. Throws `QueryError` for arguments the caller can fix. */
  displayTable(query: TableQuery): DisplayTable;
};

function toValue(value: Value): ItemValue {
  switch (value.type) {
    case 'rate':
      return { type: 'rate', rate: parseDecimal(value.rate), base: value.base };
    case 'amount':
      return { type: 'amount', amount: value.amount };
    case 'duration':
      return { type: 'duration', years: value.years };
    case 'text':
      return { type: 'text', text: value.text };
  }
}

function toItemValue(entry: Entry): ItemValue {
  switch (entry.state) {
    case 'value':
      return toValue(entry.value);
    case 'unknown':
      return { type: 'unknown' };
    case 'not_applicable':
      return { type: 'not_applicable' };
    default:
      return { type: 'state', state: entry.state };
  }
}

const isSelectable = (value: unknown): value is SelectableSituation => SELECTABLE_SITUATIONS.some((situation) => situation === value);

const invalidSituation: QueryProblem = {
  code: 'invalid_argument',
  key: 'situation',
  expected: 'situation',
  message: `situation must be absent or one of ${SELECTABLE_SITUATIONS.map((situation) => JSON.stringify(situation)).join(', ')}`,
};

/**
 * Runs `fetch`, then rejects a situation a screen cannot offer. One `QueryError` carries the problems of the
 * cells first and the problem of the situation last.
 */
function fetchIn<T>(situation: unknown, fetch: () => T): readonly [T, SelectableSituation | undefined] {
  if (situation === undefined || isSelectable(situation)) return [fetch(), situation];
  try {
    fetch();
  } catch (error) {
    if (error instanceof QueryError) throw new QueryError([...error.problems, invalidSituation]);
    throw error;
  }
  throw new QueryError([invalidSituation]);
}

/** Reads a taxonomy once, and each entry's rule when a cell is asked. */
export function createView(source: ViewSource): View {
  const names = new Map(source.taxonomy.components.map((component) => [component.id, component.name]));

  const toItem = (entry: Entry): Item => {
    const rule = source.rule(entry.rule_id);
    return {
      ...(entry.component !== undefined && { component: { id: entry.component, name: names.get(entry.component) ?? entry.component } }),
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

  return {
    get situations() {
      return [...SELECTABLE_SITUATIONS];
    },
    display({ situation, ...cell }) {
      const [answer, chosen] = fetchIn(situation, () => source.cell(cell));
      return reduceCell(toInput(answer), chosen);
    },
    displayTable({ cells, situation, ...shared }) {
      const [answers, chosen] = fetchIn(situation, () => cells.map(({ account, product, metric }) => source.cell({ ...shared, account, ...(product !== undefined && { product }), metric })));
      return numberFootnotes(answers.map((answer) => reduceCell(toInput(answer), chosen)));
    },
  };
}

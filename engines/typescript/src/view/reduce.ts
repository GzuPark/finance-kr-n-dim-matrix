import { add, compare, multiply, parseDecimal, ZERO } from './decimal.ts';
import type { Decimal } from './decimal.ts';
import type { CellDisplay, CellInput, DisplayKind, Item, LiveValue } from './model.ts';
import { amountText, durationText, footnoteSentence, percentRangeText, percentText } from './text.ts';
import { BASES, FOREIGN_COMPONENTS, NOT_APPLICABLE_TEXT, PENDING_FOOTNOTE, REQUIREMENT_TEXT, STATE_WORDS } from './vocabulary.ts';
import type { BaseRole, SelectableSituation } from './vocabulary.ts';

type NotApplicable = { readonly type: 'not_applicable' };
type Live = Item<LiveValue>;
type Known = Item<LiveValue | NotApplicable>;
type RateItem = Item<Extract<LiveValue, { readonly type: 'rate' }>>;

type Shown = { readonly kind: Exclude<DisplayKind, 'blank'>; readonly text: string };

/** What a cell shows and which entries its footnotes name, in listing order. */
type Outcome = { readonly shown: Shown; readonly footnoted: readonly Live[] };

const blank = (): CellDisplay => ({ kind: 'blank', text: '' });
const NOT_APPLICABLE: Shown = { kind: 'not_applicable', text: NOT_APPLICABLE_TEXT };
const ONE = parseDecimal('1');
const NONE: Range = { low: ZERO, high: ZERO };

const isKnown = (item: Item): item is Known => item.value.type !== 'unknown';
const isLive = (item: Known): item is Live => item.value.type !== 'not_applicable';
const isForeign = (item: Item): boolean => item.component !== undefined && FOREIGN_COMPONENTS.has(item.component.id);
const isRate = (item: Live): item is RateItem => item.value.type === 'rate';

/** CELL_VALUE.md 계산 순서 2. Drops the entries of a situation that was not chosen. */
const inChosenSituation = (items: readonly Item[], situation: SelectableSituation | undefined): Item[] =>
  items.filter((item) => item.situation === undefined || item.situation === situation);

/** CELL_VALUE.md 계산 순서 3. Entries in force hide the proposed ones. A cell of proposed entries only is pending. */
function preferCurrent(items: readonly Item[]): { readonly items: readonly Item[]; readonly pending: boolean } {
  const current = items.filter((item) => !item.pending);
  return current.length > 0 ? { items: current, pending: false } : { items, pending: items.length > 0 };
}

const rateBase = (item: Item) => (item.value.type === 'rate' ? item.value.base : undefined);

/** CELL_VALUE.md 계산 순서 4. A chosen situation replaces the default entries of the same component and base. */
function replaceDefaults(items: readonly Item[]): Item[] {
  const chosen = items.filter((item) => item.situation !== undefined);
  const replaces = (other: Item, item: Item) =>
    other.component?.id === item.component?.id && rateBase(other) !== undefined && rateBase(other) === rateBase(item);
  return items.filter((item) => item.situation !== undefined || !chosen.some((other) => replaces(other, item)));
}

const onFirstBase = (rates: readonly RateItem[]): RateItem[] => {
  const [first] = rates;
  return first === undefined ? [] : rates.filter((rate) => rate.value.base === first.value.base);
};

const withRole = (rates: readonly RateItem[], role: BaseRole): RateItem[] => rates.filter((rate) => BASES[rate.value.base].role === role);

type Range = { readonly low: Decimal; readonly high: Decimal };

/** Per component the smallest and the largest rate, then each end added over the components. */
function rangeOf(rates: readonly RateItem[]): Range {
  const perComponent = new Map<string | undefined, Range>();
  for (const { component, value } of rates) {
    const seen = perComponent.get(component?.id);
    perComponent.set(
      component?.id,
      seen === undefined
        ? { low: value.rate, high: value.rate }
        : { low: compare(value.rate, seen.low) < 0 ? value.rate : seen.low, high: compare(value.rate, seen.high) > 0 ? value.rate : seen.high },
    );
  }
  return [...perComponent.values()].reduce((sum, range) => ({ low: add(sum.low, range.low), high: add(sum.high, range.high) }), NONE);
}

/** CELL_VALUE.md 계산 순서 7. Undefined when no domestic entry is a rate on an amount. */
function sumRates(alive: readonly Live[], domestic: readonly Live[]): Outcome | undefined {
  const rates = domestic.filter(isRate);
  const primary = onFirstBase(withRole(rates, 'amount'));
  if (primary.length === 0) return undefined;
  const stacked = onFirstBase(withRole(rates, 'stacked'));
  const base = rangeOf(primary);
  const lift = rangeOf(stacked);
  const low = multiply(base.low, add(ONE, lift.low));
  const high = multiply(base.high, add(ONE, lift.high));
  const used = new Set<Live>([...primary, ...stacked]);
  return { shown: { kind: 'rate', text: percentRangeText(low, high) }, footnoted: alive.filter((item) => !used.has(item)) };
}

/** The entry step 8 shows, the entries it counts as shown too, and whether the shown ones still go to the footnotes. */
type Pick = { readonly shown: Shown; readonly counted: readonly Live[]; readonly footnoteShown: boolean };

const pickState = (items: readonly Live[]): Pick | undefined => {
  const states = items.filter((item): item is Item<Extract<LiveValue, { readonly type: 'state' }>> => item.value.type === 'state');
  const [first] = states;
  if (first === undefined) return undefined;
  const { state } = first.value;
  return {
    shown: { kind: state, text: STATE_WORDS[state] },
    counted: states.filter((item) => item.value.state === state),
    footnoteShown: false,
  };
};

type PlainValue = Extract<LiveValue, { readonly type: 'amount' | 'duration' | 'text' }>;
const isPlainValue = (item: Live): item is Item<PlainValue> => ['amount', 'duration', 'text'].includes(item.value.type);

function showPlain(value: PlainValue): Shown {
  switch (value.type) {
    case 'amount':
      return { kind: 'amount', text: amountText(value.amount) };
    case 'duration':
      return { kind: 'duration', text: durationText(value.years) };
    case 'text':
      return { kind: 'requirement', text: REQUIREMENT_TEXT };
  }
}

const pickValue = (items: readonly Live[]): Pick | undefined => {
  const first = items.find(isPlainValue);
  return first === undefined ? undefined : { shown: showPlain(first.value), counted: [first], footnoteShown: false };
};

const pickRate = (items: readonly Live[]): Pick | undefined => {
  const first = items.find(isRate);
  return first === undefined ? undefined : { shown: { kind: 'rate', text: percentText(first.value.rate) }, counted: [first], footnoteShown: true };
};

/** CELL_VALUE.md 계산 순서 8. States come before amounts, durations and sentences, and those before a rate that cannot be summed. */
function showFirst(items: readonly Live[]): Pick {
  const pick = pickState(items) ?? pickValue(items) ?? pickRate(items);
  if (pick === undefined) throw new Error('a live entry is neither a state, a value, nor a rate');
  return pick;
}

/** CELL_VALUE.md 계산 순서 6 to 8. */
function settle(known: readonly Known[]): Outcome {
  const domestic = known.filter((item) => !isForeign(item));
  if (domestic.length > 0 && domestic.every((item) => !isLive(item))) {
    return { shown: NOT_APPLICABLE, footnoted: known.filter(isLive) };
  }
  const alive = known.filter(isLive);
  if (alive.length === 0) return { shown: NOT_APPLICABLE, footnoted: [] };
  const aliveDomestic = alive.filter((item) => !isForeign(item));
  const summed = sumRates(alive, aliveDomestic);
  if (summed !== undefined) return summed;
  const foreignOnly = aliveDomestic.length === 0;
  const { shown, counted, footnoteShown } = showFirst(foreignOnly ? alive : aliveDomestic);
  const footnoteAll = foreignOnly || footnoteShown;
  return { shown, footnoted: footnoteAll ? alive : alive.filter((item) => !counted.includes(item)) };
}

function present(outcome: Outcome, pending: boolean): CellDisplay {
  const sentences = [...(pending ? [PENDING_FOOTNOTE] : []), ...outcome.footnoted.map(footnoteSentence)];
  const footnotes = [...new Set(sentences)];
  return { ...outcome.shown, ...(footnotes.length > 0 && { footnotes }), ...(pending && { pending: true as const }) };
}

/** CELL_VALUE.md "계산 순서". The one value a cell shows, and its footnotes. */
export function reduceCell(cell: CellInput, situation: SelectableSituation | undefined): CellDisplay {
  if (cell.status === 'unknown') return blank();
  if (cell.status === 'ineligible') return present({ shown: { kind: 'ineligible', text: STATE_WORDS.ineligible }, footnoted: [] }, cell.pending);
  const { items, pending } = preferCurrent(inChosenSituation(cell.items, situation));
  const known = replaceDefaults(items).filter(isKnown);
  return known.length === 0 ? blank() : present(settle(known), pending);
}

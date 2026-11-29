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

type RateRange = { readonly low: Decimal; readonly high: Decimal };

const blank = (): CellDisplay => ({ kind: 'blank', text: '' });
const NOT_APPLICABLE: Shown = { kind: 'not_applicable', text: NOT_APPLICABLE_TEXT };
const ONE = parseDecimal('1');
const ZERO_RANGE: RateRange = { low: ZERO, high: ZERO };

const isKnown = (item: Item): item is Known => item.value.type !== 'unknown';
const isLive = (item: Known): item is Live => item.value.type !== 'not_applicable';
const isForeign = (item: Item): boolean => item.component !== undefined && FOREIGN_COMPONENTS.has(item.component.id);
const isRate = (item: Live): item is RateItem => item.value.type === 'rate';

/** CELL_VALUE.md 계산 순서 2. */
const inChosenSituation = (items: readonly Item[], situation: SelectableSituation | undefined): Item[] =>
  items.filter((item) => item.situation === undefined || item.situation === situation);

/** CELL_VALUE.md 계산 순서 3. A cell of proposed entries only is pending. */
function preferCurrent(items: readonly Item[]): { readonly items: readonly Item[]; readonly pending: boolean } {
  const current = items.filter((item) => !item.pending);
  return current.length > 0 ? { items: current, pending: false } : { items, pending: items.length > 0 };
}

const rateBase = (item: Item) => (item.value.type === 'rate' ? item.value.base : undefined);

/** CELL_VALUE.md 계산 순서 4. */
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

/** CELL_VALUE.md 계산 순서 7, 더하기. */
function rangeOf(rates: readonly RateItem[]): RateRange {
  const perComponent = new Map<string | undefined, RateRange>();
  for (const { component, value } of rates) {
    const seen = perComponent.get(component?.id);
    perComponent.set(
      component?.id,
      seen === undefined
        ? { low: value.rate, high: value.rate }
        : { low: compare(value.rate, seen.low) < 0 ? value.rate : seen.low, high: compare(value.rate, seen.high) > 0 ? value.rate : seen.high },
    );
  }
  return [...perComponent.values()].reduce((sum, range) => ({ low: add(sum.low, range.low), high: add(sum.high, range.high) }), ZERO_RANGE);
}

/** CELL_VALUE.md 계산 순서 7. Undefined when no domestic entry is a rate on an amount. */
function sumRates(alive: readonly Live[], domestic: readonly Live[]): Outcome | undefined {
  const rates = domestic.filter(isRate);
  const primary = onFirstBase(withRole(rates, 'amount'));
  if (primary.length === 0) return undefined;
  const stacked = onFirstBase(withRole(rates, 'stacked'));
  const primaryRange = rangeOf(primary);
  const stackedRange = rangeOf(stacked);
  const low = multiply(primaryRange.low, add(ONE, stackedRange.low));
  const high = multiply(primaryRange.high, add(ONE, stackedRange.high));
  const used = new Set<Live>([...primary, ...stacked]);
  return { shown: { kind: 'rate', text: percentRangeText(low, high) }, footnoted: alive.filter((item) => !used.has(item)) };
}

/** The entry step 8 shows, the entries it counts as shown too, and whether the shown ones still go to the footnotes. */
type Choice = { readonly shown: Shown; readonly counted: readonly Live[]; readonly footnoteShown: boolean };

/** Step 8 order. A state comes first, then an amount, a duration or a sentence, then a rate. */
const SHOW_RANK: Readonly<Record<LiveValue['type'], number>> = { state: 0, amount: 1, duration: 1, text: 1, rate: 2 };

/** CELL_VALUE.md 계산 순서 8. The earliest entry of the best rank wins, and `first` is the earliest of `items`. */
function choose(first: Live, items: readonly Live[]): Choice {
  const winner = items.reduce((best, item) => (SHOW_RANK[item.value.type] < SHOW_RANK[best.value.type] ? item : best), first);
  const { value } = winner;
  switch (value.type) {
    case 'state': {
      const sameState = items.filter((item) => item.value.type === 'state' && item.value.state === value.state);
      return { shown: { kind: value.state, text: STATE_WORDS[value.state] }, counted: sameState, footnoteShown: false };
    }
    case 'amount':
      return { shown: { kind: 'amount', text: amountText(value.amount) }, counted: [winner], footnoteShown: false };
    case 'duration':
      return { shown: { kind: 'duration', text: durationText(value.years) }, counted: [winner], footnoteShown: false };
    case 'text':
      return { shown: { kind: 'requirement', text: REQUIREMENT_TEXT }, counted: [winner], footnoteShown: false };
    case 'rate':
      return { shown: { kind: 'rate', text: percentText(value.rate) }, counted: [winner], footnoteShown: true };
    default: {
      const unreachable: never = value;
      return unreachable;
    }
  }
}

/** CELL_VALUE.md 계산 순서 6 to 8. */
function settle(known: readonly Known[]): Outcome {
  const domestic = known.filter((item) => !isForeign(item));
  if (domestic.length > 0 && domestic.every((item) => !isLive(item))) {
    return { shown: NOT_APPLICABLE, footnoted: known.filter(isLive) };
  }
  const alive = known.filter(isLive);
  const [firstAlive] = alive;
  if (firstAlive === undefined) return { shown: NOT_APPLICABLE, footnoted: [] };
  const aliveDomestic = alive.filter((item) => !isForeign(item));
  const summed = sumRates(alive, aliveDomestic);
  if (summed !== undefined) return summed;
  const [firstDomestic] = aliveDomestic;
  const foreignOnly = firstDomestic === undefined;
  const { shown, counted, footnoteShown } = foreignOnly ? choose(firstAlive, alive) : choose(firstDomestic, aliveDomestic);
  return { shown, footnoted: foreignOnly || footnoteShown ? alive : alive.filter((item) => !counted.includes(item)) };
}

function toDisplay(outcome: Outcome, pending: boolean): CellDisplay {
  const sentences = [...(pending ? [PENDING_FOOTNOTE] : []), ...outcome.footnoted.map(footnoteSentence)];
  const footnotes = [...new Set(sentences)];
  return { ...outcome.shown, ...(footnotes.length > 0 && { footnotes }), ...(pending && { pending: true as const }) };
}

/** CELL_VALUE.md "계산 순서". */
export function reduceCell(cell: CellInput, situation: SelectableSituation | undefined): CellDisplay {
  if (cell.status === 'unknown') return blank();
  if (cell.status === 'ineligible') return toDisplay({ shown: { kind: 'ineligible', text: STATE_WORDS.ineligible }, footnoted: [] }, cell.pending);
  const { items, pending } = preferCurrent(inChosenSituation(cell.items, situation));
  const known = replaceDefaults(items).filter(isKnown);
  return known.length === 0 ? blank() : toDisplay(settle(known), pending);
}

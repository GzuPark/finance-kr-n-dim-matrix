import { multiply, parseDecimal, roundHalfUp, toText } from './decimal.ts';
import type { Decimal } from './decimal.ts';
import type { Item, LiveValue } from './model.ts';
import { BASES, STATE_WORDS } from './vocabulary.ts';

const HUNDRED = parseDecimal('100');
const PERCENT_DIGITS = 3;

const percentDigits = (rate: Decimal): string => toText(roundHalfUp(multiply(rate, HUNDRED), PERCENT_DIGITS));

/** CELL_VALUE.md "비율". Rounded once, from the exact value. */
export const percentText = (rate: Decimal): string => `${percentDigits(rate)}%`;

/** Two ends joined by `~` with one `%`. Ends that read the same after rounding collapse to one value. */
export function percentRangeText(low: Decimal, high: Decimal): string {
  const [from, to] = [percentDigits(low), percentDigits(high)];
  return from === to ? `${from}%` : `${from}~${to}%`;
}

const LARGE_AMOUNT_UNITS = [
  { size: 100_000_000, word: '억원' },
  { size: 10_000, word: '만원' },
] as const;
const WON = { size: 1, word: '원' } as const;

const withCommas = (count: number): string => count.toString().replace(/\B(?=(\d{3})+$)/g, ',');

/** CELL_VALUE.md "금액". The largest unit that divides the amount exactly. */
export function amountText(amount: number): string {
  if (amount === 0) return '0원';
  const unit = LARGE_AMOUNT_UNITS.find(({ size }) => amount % size === 0) ?? WON;
  return `${withCommas(amount / unit.size)}${unit.word}`;
}

export const durationText = (years: number): string => `${years}년`;

function valueText(value: LiveValue): string {
  switch (value.type) {
    case 'rate':
      return `${BASES[value.base].word} ${percentText(value.rate)}`;
    case 'amount':
      return amountText(value.amount);
    case 'duration':
      return durationText(value.years);
    case 'text':
      return value.text;
    case 'state':
      return STATE_WORDS[value.state];
  }
}

/** CELL_VALUE.md "각주". `[세목의 이름 ]<값>[ (<조건>, <조건>)]`. */
export function footnoteSentence(item: Item<LiveValue>): string {
  const name = item.component === undefined ? '' : `${item.component.name} `;
  const conditions = item.conditions === undefined ? '' : ` (${item.conditions.join(', ')})`;
  return `${name}${valueText(item.value)}${conditions}`;
}

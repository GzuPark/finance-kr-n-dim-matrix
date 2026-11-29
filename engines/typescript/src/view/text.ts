import { multiply, parseDecimal, roundHalfUp, toText } from './decimal.ts';
import type { Decimal } from './decimal.ts';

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

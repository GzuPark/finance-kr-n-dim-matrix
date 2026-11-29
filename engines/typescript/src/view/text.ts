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

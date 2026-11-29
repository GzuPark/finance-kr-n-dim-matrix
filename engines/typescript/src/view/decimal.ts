/** A non-negative decimal held exactly as `units` times 10 to the power of minus `scale`. */
export type Decimal = { readonly units: bigint; readonly scale: number };

export const ZERO: Decimal = { units: 0n, scale: 0 };

const pow10 = (exponent: number): bigint => 10n ** BigInt(exponent);

/** Reads a rate as `schemas/rules.schema.json` writes it: digits, and at most a fraction. */
export function parseDecimal(text: string): Decimal {
  const [whole = '', fraction = ''] = text.split('.');
  return { units: BigInt(whole + fraction), scale: fraction.length };
}

function align(a: Decimal, b: Decimal): readonly [bigint, bigint, number] {
  const scale = Math.max(a.scale, b.scale);
  return [a.units * pow10(scale - a.scale), b.units * pow10(scale - b.scale), scale];
}

export function add(a: Decimal, b: Decimal): Decimal {
  const [x, y, scale] = align(a, b);
  return { units: x + y, scale };
}

export function multiply(a: Decimal, b: Decimal): Decimal {
  return { units: a.units * b.units, scale: a.scale + b.scale };
}

/** Negative when `a` is smaller, zero when equal, positive when larger. */
export function compare(a: Decimal, b: Decimal): number {
  const [x, y] = align(a, b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Rounds to `digits` places after the point. Exactly half goes up. */
export function roundHalfUp(value: Decimal, digits: number): Decimal {
  if (value.scale <= digits) return value;
  const divisor = pow10(value.scale - digits);
  const rest = value.units % divisor;
  const units = value.units / divisor + (rest * 2n >= divisor ? 1n : 0n);
  return { units, scale: digits };
}

/** Plain digits with no trailing zero after the point, and no point when nothing follows it. */
export function toText(value: Decimal): string {
  const digits = value.units.toString().padStart(value.scale + 1, '0');
  const point = digits.length - value.scale;
  const fraction = digits.slice(point).replace(/0+$/, '');
  return fraction === '' ? digits.slice(0, point) : `${digits.slice(0, point)}.${fraction}`;
}

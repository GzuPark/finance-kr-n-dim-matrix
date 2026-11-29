/** What `JSON.parse` can produce. An optional key may be absent. */
export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json | undefined };

export function jsonCopy<T extends Json>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

const isList = (value: Json): value is readonly Json[] => Array.isArray(value);

export function equalIgnoringKeyOrder(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (isList(a) || isList(b)) {
    return isList(a) && isList(b) && a.length === b.length && a.every((item, index) => equalIgnoringKeyOrder(item, b[index]));
  }
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && equalIgnoringKeyOrder(a[key], b[key]));
}

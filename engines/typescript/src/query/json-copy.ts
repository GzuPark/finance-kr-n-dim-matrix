/** What `JSON.parse` can produce. An optional key may be absent. */
export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json | undefined };

export function jsonCopy<T extends Json>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

type JsonObject = { readonly [key: string]: Json | undefined };

const isList = (value: Json): value is readonly Json[] => Array.isArray(value);

const definedKeys = (object: JsonObject): string[] => Object.keys(object).filter((key) => object[key] !== undefined);

/** Same content, whatever the order of an object's keys. An absent key and one that is `undefined` are the same. */
export function jsonEqual(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (isList(a) || isList(b)) {
    return isList(a) && isList(b) && a.length === b.length && a.every((item, index) => jsonEqual(item, b[index]));
  }
  const keys = definedKeys(a);
  return keys.length === definedKeys(b).length && keys.every((key) => jsonEqual(a[key], b[key]));
}

/** What `JSON.parse` can produce. An optional key may be absent. */
export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json | undefined };

export function jsonCopy<T extends Json>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

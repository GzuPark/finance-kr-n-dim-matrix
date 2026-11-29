/** A deep copy of parsed JSON. Everything a caller receives goes through it, so no object is shared with the matrix. */
export function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

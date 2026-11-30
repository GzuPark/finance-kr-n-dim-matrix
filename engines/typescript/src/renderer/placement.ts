/**
 * The index of the place a label takes. The place it took last time comes first, so a label stays where it is
 * while that place is free. After that the places go in the order the model gave them. `undefined` when none is free.
 */
export function choosePlace(count: number, isFree: (index: number) => boolean, previous: number | undefined): number | undefined {
  if (previous !== undefined && previous < count && isFree(previous)) return previous;
  for (let index = 0; index < count; index += 1) {
    if (index !== previous && isFree(index)) return index;
  }
  return undefined;
}

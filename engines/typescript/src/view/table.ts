import type { CellDisplay, DisplayTable, DisplayTableCell } from './model.ts';

/**
 * CELL_VALUE.md "표의 각주 번호". `displays` come in reading order.
 * A sentence gets its number the first time it appears, and equal sentences share one.
 */
export function numberFootnotes(displays: readonly CellDisplay[]): DisplayTable {
  const numbers = new Map<string, number>();
  const cells = displays.map((display): DisplayTableCell => {
    if (display.kind === 'blank') return display;
    const { footnotes, ...rest } = display;
    const marks = (footnotes ?? []).map((sentence) => {
      const known = numbers.get(sentence);
      if (known !== undefined) return known;
      numbers.set(sentence, numbers.size + 1);
      return numbers.size;
    });
    return { ...rest, ...(marks.length > 0 && { marks }) };
  });
  return { cells, footnotes: [...numbers.keys()] };
}

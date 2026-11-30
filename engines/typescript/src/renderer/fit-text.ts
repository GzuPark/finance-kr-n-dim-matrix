/** The text height a label has when the cell has room, in cube units. */
export const PREFERRED = 0.22;
/** Two lines have to make the text this much larger than one line to be worth it. */
const GAIN = 1.25;
/** A text with no number is cut in the middle only from this length, so a short word stays whole. */
const CUTTABLE_LENGTH = 4;
const LINE_HEIGHT = 1.15;
/** The size of the footnote numbers next to the text, as a share of the text. */
export const MARK_SCALE = 0.55;

const NUMERIC = /[0-9.,%]/;

/**
 * Where `text` may be cut in two. At a space when it has one, otherwise between a number and what follows it,
 * or after a range's tilde. A text with a number and none of those stays whole, so a figure is never torn. A text with no number
 * may be cut anywhere.
 */
function breakpoints(text: string): number[] {
  const all = Array.from({ length: text.length - 1 }, (_, index) => index + 1);
  const spaces = all.filter((cut) => text[cut] === ' ' || text[cut - 1] === ' ');
  if (spaces.length > 0) return spaces;
  if (!NUMERIC.test(text)) return text.length >= CUTTABLE_LENGTH ? all : [];
  return all.filter((cut) => text[cut - 1] === '~' || NUMERIC.test(text[cut - 1] ?? '') !== NUMERIC.test(text[cut] ?? ''));
}

export type TextFit = { readonly lines: readonly string[]; readonly size: number };

/**
 * How to write `text` in a cell of `box`. `measure` is the width of a string at a size of one. One line, as large
 * as the width and height allow up to `PREFERRED`. When that is not comfortable and two lines would be larger,
 * two lines, split at the space that balances them, or the best place when there is none. `marks` are the footnote numbers that follow the last line.
 */
export function fitLabel(text: string, marks: string | undefined, measure: (text: string) => number, box: { readonly width: number; readonly height: number }): TextFit {
  const markWidth = marks === undefined ? 0 : measure(marks) * MARK_SCALE;
  const sizeFor = (widest: number, lines: number) => Math.min(PREFERRED, box.width / widest, box.height / (lines * LINE_HEIGHT));
  const oneSize = sizeFor(measure(text) + markWidth, 1);
  const one: TextFit = { lines: [text], size: oneSize };
  if (oneSize >= PREFERRED || text.length < 2) return one;
  const cuts = breakpoints(text);
  let best: readonly [string, string] | undefined;
  let bestWidth = Infinity;
  for (const cut of cuts) {
    const first = text.slice(0, cut).trimEnd();
    const second = text.slice(cut).trimStart();
    if (first === '' || second === '') continue;
    const widest = Math.max(measure(first), measure(second) + markWidth);
    if (widest < bestWidth) {
      bestWidth = widest;
      best = [first, second];
    }
  }
  if (best === undefined) return one;
  const size = sizeFor(Math.max(measure(best[0]), measure(best[1]) + markWidth), 2);
  return size > oneSize * GAIN ? { lines: best, size } : one;
}

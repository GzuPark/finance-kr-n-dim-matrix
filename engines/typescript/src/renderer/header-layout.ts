import type { ViewBox } from './camera.ts';

/** How far the slanted column names lean. */
export const SLANT = Math.PI / 4;

/** A text starts this far from its `at`, toward the slice, so it stands a little off the cells. */
const INSET = 0.45;
/** Columns are one unit apart, and a name wider than this share of it would touch the next one. */
const COLUMN_ROOM = 0.9;

/** A header in the plane of the view, `x` toward the viewer's right and `y` up. `away` is the unit direction from the slice. */
export type HeaderBox = { readonly width: number; readonly height: number; readonly at: readonly [number, number]; readonly away: readonly [number, number] };

export type HeaderLayout = {
  /** The point of the text, as a share of its width and height from its lower left, that sits on `origin`. */
  readonly anchor: readonly [number, number];
  readonly origin: readonly [number, number];
  /** Counterclockwise as the viewer sees it. */
  readonly angle: number;
  readonly box: ViewBox;
};

function boxOf(header: HeaderBox, anchor: readonly [number, number], origin: readonly [number, number], angle: number): ViewBox {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      const dx = (x - anchor[0]) * header.width;
      const dy = (y - anchor[1]) * header.height;
      xs.push(origin[0] + dx * cos - dy * sin);
      ys.push(origin[1] + dx * sin + dy * cos);
    }
  }
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/**
 * Where each header's text goes. A row's name, whose `away` is sideways, ends at the slice and grows away from it.
 * A column's name is centred above or below its column, or, when any of them is wider than its column, all
 * start at their column and lean 45 degrees away from the slice, so they stay one style. `bounds` covers every
 * text, `undefined` with none.
 */
export function layoutHeaders(headers: readonly HeaderBox[]): { readonly items: readonly HeaderLayout[]; readonly bounds: ViewBox | undefined } {
  const isRow = (header: HeaderBox) => Math.abs(header.away[0]) > Math.abs(header.away[1]);
  const lean = headers.some((header) => !isRow(header) && header.width > COLUMN_ROOM);
  const items = headers.map((header): HeaderLayout => {
    const origin: [number, number] = [header.at[0] - header.away[0] * INSET, header.at[1] - header.away[1] * INSET];
    const up = header.away[1] > 0;
    const [anchor, angle]: [[number, number], number] = isRow(header)
      ? [[header.away[0] < 0 ? 1 : 0, 0.5], 0]
      : lean
        ? [[0, 0.5], up ? SLANT : -SLANT]
        : [[0.5, up ? 0 : 1], 0];
    return { anchor, origin, angle, box: boxOf(header, anchor, origin, angle) };
  });
  const bounds = items.length === 0 ? undefined : {
    minX: Math.min(...items.map(({ box }) => box.minX)),
    maxX: Math.max(...items.map(({ box }) => box.maxX)),
    minY: Math.min(...items.map(({ box }) => box.minY)),
    maxY: Math.max(...items.map(({ box }) => box.maxY)),
  };
  return { items, bounds };
}

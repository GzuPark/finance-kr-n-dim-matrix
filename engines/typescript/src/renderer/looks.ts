import type { CubeCell, CubeModel } from '../view/index.ts';
import { cellKey } from './cells.ts';

/**
 * What differs between two models of the same cells. When every cell is at the same place, with the same
 * dimming, and the view, axes, headers and focus are the same, only the looks of single cells can differ,
 * and `cells` lists their indices in the new model. `blocks` is whether a block appeared, went, or changed tone.
 */
export type Looks = { readonly layout: 'differs' } | { readonly layout: 'same'; readonly cells: readonly number[]; readonly blocks: boolean };

const sameAs = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const sameBlock = (a: CubeCell, b: CubeCell): boolean => a.shape === b.shape && (a.shape === 'empty' || (b.shape === 'block' && a.tone === b.tone));

const sameLook = (a: CubeCell, b: CubeCell): boolean => sameBlock(a, b) && a.changed === b.changed && sameAs(a.label, b.label);

const sameSpot = (a: CubeCell, b: CubeCell): boolean => cellKey(a) === cellKey(b) && sameAs(a.at, b.at) && a.dimmed === b.dimmed;

export function changedLooks(previous: CubeModel, next: CubeModel): Looks {
  if (previous.cells.length !== next.cells.length) return { layout: 'differs' };
  if (!sameAs([previous.view, previous.axes, previous.headers, previous.focus], [next.view, next.axes, next.headers, next.focus])) return { layout: 'differs' };
  const cells: number[] = [];
  let blocks = false;
  for (const [index, cell] of next.cells.entries()) {
    const old = previous.cells[index]!;
    if (!sameSpot(old, cell)) return { layout: 'differs' };
    if (sameLook(old, cell)) continue;
    cells.push(index);
    if (!sameBlock(old, cell)) blocks = true;
  }
  return { layout: 'same', cells, blocks };
}

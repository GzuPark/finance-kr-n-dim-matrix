import type { Taxonomy } from '../query/index.ts';
import type { Hit } from '../renderer/index.ts';
import type { CellRef, View } from '../view/index.ts';

type Named = { readonly id: string; readonly name: string };

export type CubeHover = {
  readonly account: Named;
  /** Absent on the plate. */
  readonly product?: Named;
  readonly metric: Named;
  /** The cell's one value as the 2D table writes it, with no source, condition or period. Empty for a blank cell. */
  readonly text: string;
  /** Where the pointer is, in CSS pixels from the canvas's top-left. */
  readonly x: number;
  readonly y: number;
};

/** The text of a cell on `date` in the default situation, which is what the 2D table shows. */
export const valueText =
  (view: Pick<View, 'display'>, date: string) =>
  ({ account, product, metric }: CellRef): string =>
    view.display({ date, account, ...(product !== undefined && { product }), metric }).text;

/** Reads the names once. An id the taxonomy lacks stands for its own name. `text` gives a cell's value. */
export function hoverNamer(taxonomy: Pick<Taxonomy, 'accounts' | 'products' | 'metrics'>, text: (cell: CellRef) => string): (hit: Hit) => CubeHover {
  const lookup = (items: readonly Named[]) => {
    const names = new Map(items.map(({ id, name }) => [id, name]));
    return (id: string): Named => ({ id, name: names.get(id) ?? id });
  };
  const account = lookup(taxonomy.accounts);
  const product = lookup(taxonomy.products);
  const metric = lookup(taxonomy.metrics);
  return ({ cell, x, y }) => ({
    account: account(cell.account),
    ...(cell.product !== undefined && { product: product(cell.product) }),
    metric: metric(cell.metric),
    text: text(cell),
    x,
    y,
  });
}

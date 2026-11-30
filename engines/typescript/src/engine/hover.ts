import type { Taxonomy } from '../query/index.ts';
import type { Hit } from '../renderer/index.ts';

type Named = { readonly id: string; readonly name: string };

export type CubeHover = {
  readonly account: Named;
  /** Absent on the plate. */
  readonly product?: Named;
  readonly metric: Named;
  /** Where the pointer is, in CSS pixels from the canvas's top-left. */
  readonly x: number;
  readonly y: number;
};

/** Reads the names once. An id the taxonomy lacks stands for its own name. */
export function hoverNamer(taxonomy: Pick<Taxonomy, 'accounts' | 'products' | 'metrics'>): (hit: Hit) => CubeHover {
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
    x,
    y,
  });
}

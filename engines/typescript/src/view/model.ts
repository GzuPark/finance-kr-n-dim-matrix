import type { RateBase, Situation } from '../query/index.ts';
import type { Decimal } from './decimal.ts';
import type { ShownState } from './vocabulary.ts';

/** The value of one entry that can still change what a cell shows. */
export type LiveValue =
  | { readonly type: 'state'; readonly state: ShownState }
  | { readonly type: 'rate'; readonly rate: Decimal; readonly base: RateBase }
  | { readonly type: 'amount'; readonly amount: number }
  | { readonly type: 'duration'; readonly years: number }
  | { readonly type: 'text'; readonly text: string };

export type ItemValue = LiveValue | { readonly type: 'unknown' } | { readonly type: 'not_applicable' };

/** One entry of a cell, with only what the reduction reads. A key an entry lacks is absent. */
export type Item<Value extends ItemValue = ItemValue> = {
  readonly component?: { readonly id: string; readonly name: string };
  readonly conditions?: readonly string[];
  readonly situation?: Situation;
  /** Its rule's legal status is `proposed` or `passed`. */
  readonly pending: boolean;
  readonly value: Value;
};

/** What a cell query answered, in listing order, with each entry's rule already read. */
export type CellInput =
  | { readonly status: 'unknown' }
  | { readonly status: 'ineligible'; readonly pending: boolean }
  | { readonly status: 'resolved'; readonly items: readonly [Item, ...Item[]] };

export type DisplayKind =
  | 'blank'
  | 'ineligible'
  | 'not_applicable'
  | 'exempt'
  | 'deferred'
  | 'unlimited'
  | 'no_enrollment_requirement'
  | 'allowed'
  | 'rate'
  | 'amount'
  | 'duration'
  | 'requirement';

/** CELL_VALUE.md "결과". A key that does not apply is absent, never `undefined`. */
export type CellDisplay =
  | { readonly kind: 'blank'; readonly text: '' }
  | {
      readonly kind: Exclude<DisplayKind, 'blank'>;
      readonly text: string;
      /** Never empty when present. */
      readonly footnotes?: readonly string[];
      /** The value comes from a rule that is not in force yet. */
      readonly pending?: true;
    };

/** CELL_VALUE.md "표의 각주 번호". */
export type DisplayTableCell =
  | { readonly kind: 'blank'; readonly text: '' }
  | {
      readonly kind: Exclude<DisplayKind, 'blank'>;
      readonly text: string;
      readonly pending?: true;
      /** Numbers into `DisplayTable.footnotes`, in the cell's footnote order. Never empty when present. */
      readonly marks?: readonly number[];
    };

export type DisplayTable = {
  readonly cells: readonly DisplayTableCell[];
  /** Numbered from 1 in order, so the first sentence is mark 1. */
  readonly footnotes: readonly string[];
};

/** A point in cube units. Neighbouring cells are one unit apart and the cube is centred on the origin. x runs along accounts, y along products, z along metrics. */
export type Point = readonly [x: number, y: number, z: number];

export type CubeTone = 'value' | 'exempt' | 'deferred' | 'allowed' | 'pending';

export type CubeCell = {
  readonly account: string;
  /** Absent on the plate of account-scope metrics. */
  readonly product?: string;
  readonly metric: string;
  readonly at: Point;
} & ({ readonly shape: 'block'; readonly tone: CubeTone } | { readonly shape: 'empty' });

/** One edge an axis title may sit on. */
export type AxisEdge = {
  /** The arrow runs from the first member's row to the last member's row, parallel to the axis, outside the cells. */
  readonly from: Point;
  readonly to: Point;
  /** Unit vector along another axis, pointing away from the cells. The title sits on this side of the arrow. */
  readonly away: Point;
};

export type CubeAxis = {
  readonly axis: 'account' | 'product' | 'metric';
  /** The plate's axis of account-scope metrics, as opposed to the cube's. */
  readonly plate: boolean;
  /** The title, a fixed word. */
  readonly text: string;
  /** Most preferred first. Never empty. */
  readonly edges: readonly [AxisEdge, ...AxisEdge[]];
};

export type CubeModel = {
  /** The accounts in the cube, in taxonomy order. */
  readonly accounts: readonly string[];
  readonly cells: readonly CubeCell[];
  /** In the order account, product, cube metric, plate metric. An axis with no members is absent. */
  readonly axes: readonly CubeAxis[];
};

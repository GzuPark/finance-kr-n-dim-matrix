import type { DiffResult, RateBase, Situation } from '../query/index.ts';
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

export type CubeAxisName = 'account' | 'product' | 'metric';

/** What part of the cube is looked at. One value, so "front without a slice" cannot be written. */
export type CubeView =
  | { readonly mode: 'full' }
  | { readonly mode: 'slice' | 'front'; readonly axis: CubeAxisName; readonly id: string };

export type CubeCell = {
  readonly account: string;
  /** Absent on a cell of an account-scope metric, which stands on a plate under the cube. The plate is only in a slice of its account or of its metric. */
  readonly product?: string;
  readonly metric: string;
  readonly at: Point;
  /** Left in place while another slice is pulled out. */
  readonly dimmed: boolean;
  /** The two-date query found a change in this cell between the comparison date and the date. Always false without a comparison date. */
  readonly changed: boolean;
  /** Front mode only, on the cells of the slice that show something. Absent on dimmed cells. */
  readonly label?: { readonly text: string; readonly marks?: readonly number[] };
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
  readonly axis: CubeAxisName;
  /** The title, a fixed word. */
  readonly text: string;
  /** Most preferred first. Never empty. */
  readonly edges: readonly [AxisEdge, ...AxisEdge[]];
};

/** Where to stand to face the slice. Present only in front mode. */
export type CubeFocus = {
  readonly center: Point;
  /** Unit vector from the slice toward the viewer. */
  readonly toward: Point;
  readonly up: Point;
  /** Extent of the slice's cells across the view and along `up`, in cube units. */
  readonly width: number;
  readonly height: number;
};

/** The name of one row or column of the slice. Present only in front mode. */
export type CubeHeader = {
  readonly axis: CubeAxisName;
  readonly id: string;
  readonly text: string;
  readonly at: Point;
  /** Unit vector away from the slice's cells. The text grows this way. */
  readonly away: Point;
};

export type CubeModel = {
  /** The accounts in the cube, in taxonomy order. */
  readonly accounts: readonly string[];
  readonly cells: readonly CubeCell[];
  /** In the order account, product, metric. Empty when the cube has no combination metric, and in front mode. */
  readonly axes: readonly CubeAxis[];
  readonly view: CubeView;
  /** The ids a slice can be taken at, per axis, in taxonomy order. `metric` lists the cube's metrics and then the account-scope ones; a metric with no rule is in neither. */
  readonly sliceable: { readonly account: readonly string[]; readonly product: readonly string[]; readonly metric: readonly string[] };
  readonly focus?: CubeFocus;
  /** Empty outside front mode. */
  readonly headers: readonly CubeHeader[];
};

export type SliceMember = { readonly id: string; readonly name: string };

/** One rectangular table of a slice. `cells[r][c]` belongs to `rows[r]` and `columns[c]`. */
export type SliceTable = {
  readonly rowAxis: CubeAxisName;
  readonly columnAxis: CubeAxisName;
  readonly rows: readonly SliceMember[];
  readonly columns: readonly SliceMember[];
  readonly cells: readonly (readonly DisplayTableCell[])[];
  /** The same shape as `cells`. Present exactly when the query has a comparison date. */
  readonly changed?: readonly (readonly boolean[])[];
};

/** The values of one slice of the cube, for a table that needs no 3D. */
export type Slice = {
  readonly axis: CubeAxisName;
  readonly id: string;
  /** The cells of product-scope metrics. Absent when the slice has none. */
  readonly combination?: SliceTable;
  /** The cells of account-scope metrics. Absent when the slice has none. */
  readonly account?: SliceTable;
  /** One numbering over both tables, the combination one first, each in row-major reading order. */
  readonly footnotes: readonly string[];
};

/** A cell of the grid that changed between the comparison date and the date. */
export type ChangedCell = {
  readonly account: string;
  /** Absent for an account-scope metric. */
  readonly product?: string;
  readonly metric: string;
  /** What `Matrix.diff` answers for this cell from the comparison date to the date. */
  readonly diff: DiffResult;
};

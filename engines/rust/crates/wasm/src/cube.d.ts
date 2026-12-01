export type EngineOptions = { date: string, };

export type SliceOptions = { situation?: SelectableSituation, };

export type SelectableSituation = "pension_over_threshold_separate";

export type EngineState = { date: string, accounts: Array<string>, view: CubeView, 
/**
 * Only a cell the model can pick: in the cube and not dimmed.
 */
selection?: CellRef, };

export type CubeView = { "mode": "full" } | { "mode": "slice" } & SliceRef | { "mode": "front" } & SliceRef;

export type SliceRef = { "axis": "account", "id": string } | { "axis": "product", "id": string } | { "axis": "metric", "id": string };

export type CellRef = { account: string, product?: string, metric: string, };

export type CubeModel = { accounts: Array<string>, cells: Array<CubeCell>, sliceable: Sliceable, focus?: Focus, headers: Array<Header>, frame?: Frame, 
/**
 * The axes drawn along the frame, kept with the frame they follow.
 */
axes: Array<Axis>, };

export type CubeCell = { account: string, product?: string, metric: string, at: [number, number, number], look: Look, dimmed: boolean, 
/**
 * The one cell the query's selection names. Never a dimmed cell.
 */
selected: boolean, label?: MarkedCell, };

export type Look = { "shape": "empty" } | { "shape": "block", "tone": Tone };

export type Tone = "value" | "exempt" | "deferred" | "allowed" | "pending";

export type Sliceable = { account: Array<string>, product: Array<string>, metric: Array<string>, };

export type Focus = { low: [number, number, number], high: [number, number, number], toward: [number, number, number], up: [number, number, number], width: number, height: number, };

export type Header = { axis: Axis, id: string, name: string, at: [number, number, number], away: [number, number, number], };

export type Frame = { low: [number, number, number], high: [number, number, number], };

export type Axis = "account" | "product" | "metric";

export type Slice = { axis: Axis, id: string, 
/**
 * The cells of metrics asked per account and product.
 */
combination?: SliceTable, 
/**
 * The cells of metrics asked per account.
 */
account?: SliceTable, 
/**
 * One numbering over both tables, the combination one first, each read
 * row by row.
 */
footnotes: Array<string>, };

export type SliceTable = { rowAxis: Axis, columnAxis: Axis, rows: Array<SliceMember>, columns: Array<SliceMember>, cells: Array<Array<MarkedCell>>, };

export type SliceMember = { id: string, name: string, };

export type MarkedCell = { kind: string, text: string, pending?: boolean, marks?: Array<number>, };


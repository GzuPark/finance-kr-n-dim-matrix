export type EngineOptions = { date: string, };

export type SliceOptions = { situation?: SelectableSituation, };

export type CubeQuery = { date: string, accounts?: Array<string>, include_pending?: boolean, view?: CubeView, selection?: CellRef, };

export type AttachReason = "webgl_unavailable";

export type Appearance = { theme?: Theme, background?: Background, };

export type Theme = "dark" | "light";

export type Background = "transparent" | "filled";

export type EngineState = { date: string, accounts: Array<string>, view: CubeView, 
/**
 * Only a cell the model can pick: in the cube and not dimmed.
 */
selection?: CellRef, 
/**
 * Named as the TypeScript engine names it in JS.
 */
autoRotate: boolean, 
/**
 * Named as the TypeScript engine names it in JS.
 */
frontLocked: boolean, };

export type CubeView = { "mode": "full" } | { "mode": "slice" } & SliceRef | { "mode": "front" } & SliceRef;

export type SliceRef = { "axis": "account", "id": string } | { "axis": "product", "id": string } | { "axis": "metric", "id": string };

export type CellRef = { account: string, product?: string, metric: string, };

export type CubeModel = { accounts: Array<string>, cells: Array<CubeCell>, sliceable: Sliceable, focus?: Focus, headers: Array<Header>, frame?: Frame, 
/**
 * The axes drawn along the frame, kept with the frame they follow.
 */
axes: Array<Axis>, 
/**
 * The view the model was made for.
 */
view: CubeView, };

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

export type CubeHover = { account: Named, 
/**
 * Absent on a cell of an account metric.
 */
product?: Named, metric: Named, 
/**
 * The cell's one value as the 2D table writes it. Empty for a blank
 * cell.
 */
text: string, 
/**
 * Where the pointer is, in CSS pixels from the canvas's top left.
 */
x: number, y: number, };

export type Named = { id: string, name: string, };

export type AttachResult = { ok: true } | { ok: false, reason: AttachReason };

export type Colors = { tones: Record<Tone, string>, selected: string, };


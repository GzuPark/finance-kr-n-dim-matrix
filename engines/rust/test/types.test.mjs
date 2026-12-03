import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { contractCases } from './support.mjs';

const declarations = await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust/query').replace(/\.js$/, '.d.ts')), 'utf8');

/** The declarations without `InitOutput`, the raw wasm exports wasm-bindgen writes for `init()`. */
const api = declarations.replace(/export interface InitOutput \{[^}]*\}/, '');

test('the declarations of the API have no any', () => {
  assert.match(declarations, /export interface InitOutput \{/);
  assert.doesNotMatch(api, /\bany\b/);
});

test('createMatrix takes a Dataset and gives a Matrix whose cell takes a CellQuery and gives a CellResult', () => {
  assert.match(declarations, /export function createMatrix\(input: Dataset\): Matrix;/);
  assert.match(declarations, /ruled\(query: CellQuery\): boolean;/);
  assert.match(declarations, /export class Matrix \{\n\s*private constructor\(\);/, 'no public constructor');
  assert.match(declarations, /cell\(query: CellQuery\): CellResult;/);
});

test('the taxonomy is declared with the scope of a metric as a union', () => {
  assert.match(declarations, /readonly taxonomy: Taxonomy;/);
  assert.match(declarations, /type Scope = "combination" \| "account";/);
});

test('a rule and a source are read by a string ID', () => {
  assert.match(declarations, /rule\(id: string\): Recorded;/);
  assert.match(declarations, /source\(id: string\): Recorded;/);
  assert.match(declarations, /type Recorded = \{ \[key in string\]\?: JsonValue \};/);
});

test('the situations are declared as a list of SelectableSituation', () => {
  assert.match(declarations, /readonly situations: SelectableSituation\[\];/);
  assert.match(declarations, /type SelectableSituation = "pension_over_threshold_separate";/);
});

test('display gives a CellDisplay whose blank kind has no other keys', async () => {
  assert.match(declarations, /display\(query: DisplayQuery\): CellDisplay;/);
  assert.match(declarations, /type CellDisplay = \{ kind: "blank", text: "" \} \| \{ kind: Exclude<DisplayKind, "blank">, text: string, footnotes\?: Array<string>, pending\?: true \};/);
  const kinds = new Set((await contractCases('display')).map((one) => one.expected.kind));
  const declared = declarations.match(/type DisplayKind = ([^;]*);/)[1];
  for (const kind of kinds) assert.match(declared, new RegExp(`"${kind}"`), kind);
});

test('displayTable gives a DisplayTable whose blank cell has no other keys', () => {
  assert.match(declarations, /displayTable\(query: TableQuery\): DisplayTable;/);
  assert.match(declarations, /type DisplayTable = \{ cells: Array<MarkedCell>, footnotes: Array<string>, \}/);
  assert.match(declarations, /type MarkedCell = \{ kind: "blank", text: "" \} \| \{ kind: Exclude<DisplayKind, "blank">, text: string, pending\?: true, marks\?: Array<number> \};/);
});

test('slice takes a SliceQuery and gives a Slice', () => {
  assert.match(declarations, /slice\(query: SliceQuery\): Slice;/);
  assert.match(declarations, /type SliceQuery = \{ date: string, accounts\?: Array<string>, include_pending\?: boolean, axis: Axis, id: string, situation\?: SelectableSituation, \}/);
});

test('the taxonomy declares its members as the TypeScript engine does', () => {
  assert.match(declarations, /export type Taxonomy = \{ accounts: Array<Account>, products: Array<Product>, metrics: Array<Metric>, components: Array<Member>, \};/);
  assert.match(declarations, /export type Product = Member & \{ kind: string, listing: string, exposure\?: string \};/);
});

test('grid and diffGrid give a GridResult of what each cell holds, as in the TypeScript engine', () => {
  assert.match(declarations, /grid\(query: GridQuery\): GridResult<CellResult>;/);
  assert.match(declarations, /diffGrid\(query: DiffGridQuery\): GridResult<DiffResult>;/);
  assert.match(declarations, /export type GridResult<R> = /);
  assert.match(declarations, /type GridSlice = \{ axis: "account" \| "product" \| "metric", id: string, \}/);
});

test('diff takes a DiffQuery and gives a DiffResult whose status and change kind are unions', () => {
  assert.match(declarations, /diff\(query: DiffQuery\): DiffResult;/);
  assert.match(declarations, /type DiffStatus = "resolved" \| "unknown" \| "ineligible";/);
  assert.match(declarations, /\{ "kind": "added", to: Side, \}/);
  assert.match(declarations, /\{ "kind": "state_changed", from: Side, to: Side, \}/);
});

test('the result and the two errors have declared types', () => {
  for (const name of ['Dataset', 'CellQuery', 'CellResult', 'Entry', 'DataProblem', 'QueryProblem']) {
    assert.match(declarations, new RegExp(`(type|interface) ${name}\\b`), name);
  }
  for (const name of ['DataError', 'QueryError']) {
    assert.match(declarations, new RegExp(`export class ${name} extends Error \\{`), name);
  }
});

test('the data module is declared as the Dataset createMatrix takes', async () => {
  const data = await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust/data').replace(/\.js$/, '.d.ts')), 'utf8');

  assert.match(data, /import type \{ Dataset \} from '\.\.\/query\/matrix_wasm\.js';/);
  assert.match(data, /declare const data: Dataset;/);
});

const main = (await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust').replace(/\.js$/, '.d.ts')), 'utf8')).replace(
  /export interface InitOutput \{[^}]*\}/,
  '',
);

test('the declarations of the main entry have no any', () => {
  assert.doesNotMatch(main, /\bany\b/);
});

test('createView takes a Matrix and gives a View with the methods of the TypeScript engine', () => {
  assert.match(declarations, /export function createView\(matrix: Matrix\): View;/);
  assert.match(declarations, /display\(query: DisplayQuery\): CellDisplay;/);
  assert.match(declarations, /displayTable\(query: TableQuery\): DisplayTable;/);
  assert.match(declarations, /slice\(query: SliceQuery\): Slice;/);
  assert.match(declarations, /readonly situations: SelectableSituation\[\];/);
  assert.doesNotMatch(declarations, /cube\(query: CubeQuery\)/, 'the cube is in the main entry only');
  assert.match(main, /cube\(query: CubeQuery\): CubeModel;/);
  assert.match(main, /export type CubeQuery = \{ date: string, accounts\?: Array<string>, include_pending\?: boolean, view\?: CubeView, selection\?: CellRef, \};/);
});

test('the engine declares its options, state, cube, and listener by type', () => {
  assert.match(main, /export function createEngine\(matrix: Matrix, options: EngineOptions\): Engine;/);
  assert.match(main, /export class Engine \{\n\s*private constructor\(\);/, 'no public constructor');
  assert.match(main, /readonly state: EngineState;/);
  assert.match(main, /readonly cube: CubeModel;/);
  assert.match(main, /setAccounts\(accounts: string\[\]\): void;/);
  assert.match(main, /setView\(view: CubeView\): void;/);
  assert.match(main, /back\(\): void;/);
  assert.match(main, /attach\(canvas: HTMLCanvasElement, appearance\?: Appearance \| null\): AttachResult;/);
  assert.match(main, /type Appearance = \{ theme\?: Theme, background\?: Background, \};/);
  assert.match(main, /type Theme = "dark" \| "light";/);
  assert.match(main, /type Background = "transparent" \| "filled";/);
  assert.match(main, /type AttachResult = \{ ok: true \} \| \{ ok: false, reason: AttachReason \};/);
  assert.match(main, /type AttachReason = "webgl_unavailable";/);
  assert.match(main, /export function colors\(theme\?: Theme \| null\): Colors;/);
  assert.match(main, /export type Colors = \{ tones: Record<Tone, string>, selected: string, \};/);
  assert.doesNotMatch(main, /detach\(/, 'dispose lets go of drawing, as in the TypeScript engine');
  assert.match(main, /resetCamera\(\): void;/);
  assert.match(main, /setAutoRotate\(on: boolean\): void;/);
  assert.match(main, /autoRotate: boolean/);
  assert.match(main, /setFrontLocked\(on: boolean\): void;/);
  assert.match(main, /frontLocked: boolean/);
  assert.match(main, /select\(cell: CellRef \| null \| undefined\): void;/);
  assert.match(main, /slice\(options\?: SliceOptions \| null\): Slice \| undefined;/);
  assert.match(main, /subscribe\(listener: \(state: EngineState\) => void\): \(\) => void;/);
  assert.match(main, /dispose\(\): void;/);
});

test('the engine declares the hover listener and what it hears by type', () => {
  assert.match(main, /subscribeHover\(listener: \(hover: CubeHover \| undefined\) => void\): \(\) => void;/);
  assert.match(main, /type CubeHover = \{ account: Named,[^}]*product\?: Named, metric: Named,[^}]*text: string,[^}]*x: number, y: number, \};/);
  assert.match(main, /type Named = \{ id: string, name: string, \};/);
});

import { colors, createEngine, createMatrix, createView, QueryError } from 'matrix-engine-typescript';
import type { CellRef, CubeAxisName, CubeHover, CubeTone, CubeView } from 'matrix-engine-typescript';

import { AXIS_NAME, moveFocus, tableOnlyView, tableView, tabStop } from './table.ts';
import type { Position, TablePart, TableView } from './table.ts';

const taxonomy = import.meta.glob('../../../data/taxonomy.json', { eager: true, import: 'default' });
const sources = import.meta.glob('../../../data/sources.json', { eager: true, import: 'default' });
const ruleFiles = import.meta.glob('../../../data/rules/*.json', { eager: true, import: 'default' });

const only = (modules: Record<string, unknown>) => Object.values(modules)[0];
const rules = Object.fromEntries(Object.entries(ruleFiles).map(([path, value]) => [path.split('/').pop() ?? path, value]));

const TONE_NAME: Record<CubeTone, string> = { value: '값 있음', exempt: '비과세', deferred: '과세이연', allowed: '거래 가능', pending: '정부안' };
const PART_NAME: Record<TablePart, string> = { combination: '조합 항목', account: '계좌 단위 항목' };

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const matrix = createMatrix({ taxonomy: only(taxonomy), sources: only(sources), rules });
const date = today();
const engine = createEngine(matrix, { date });
const values = createView(matrix);

element('date').textContent = `${date} 기준`;

const names = {
  account: new Map(matrix.taxonomy.accounts.map(({ id, name }) => [id, name])),
  product: new Map(matrix.taxonomy.products.map(({ id, name }) => [id, name])),
  metric: new Map(matrix.taxonomy.metrics.map(({ id, name }) => [id, name])),
};
const nameOf = (axis: CubeAxisName, id: string) => names[axis].get(id) ?? id;

const lightScheme = matchMedia('(prefers-color-scheme: light)');

/** Whether the cube is drawn. Without it the page shows only the tables. */
let has3d = false;

/** Paints the page in the system's light or dark, and draws the cube in it when the browser can. */
function applyTheme(): void {
  const theme = lightScheme.matches ? 'light' : 'dark';
  const palette = colors(theme);
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty('--selected', palette.selected);
  element('legend').replaceChildren(
    ...(Object.entries(TONE_NAME) as [CubeTone, string][]).map(([tone, name]) => {
      const item = document.createElement('span');
      const swatch = Object.assign(document.createElement('span'), { className: 'swatch' });
      swatch.style.background = palette.tones[tone];
      item.append(swatch, name);
      return item;
    }),
  );
  has3d = engine.attach(element<HTMLCanvasElement>('canvas'), { theme }).ok;
  element('stage').hidden = !has3d;
  element('no-3d').hidden = has3d;
  element<HTMLFieldSetElement>('camera').disabled = !has3d;
}

applyTheme();
lightScheme.addEventListener('change', () => {
  applyTheme();
  syncView();
});

const checked = new Set(engine.state.accounts);
for (const { id, name } of matrix.taxonomy.accounts) {
  const input = Object.assign(document.createElement('input'), { type: 'checkbox', checked: checked.has(id) });
  input.addEventListener('change', () => {
    if (input.checked) checked.add(id);
    else checked.delete(id);
    engine.setAccounts([...checked]);
  });
  const label = Object.assign(document.createElement('label'), { className: 'check' });
  label.append(input, ` ${name}`);
  element('accounts').append(label);
}

const rotate = element<HTMLInputElement>('rotate');
rotate.addEventListener('change', () => engine.setAutoRotate(rotate.checked));
element('reset').addEventListener('click', () => engine.resetCamera());

const tip = element('tip');
const TIP_OFFSET = 14;

function showHover(hover: CubeHover | undefined): void {
  tip.classList.toggle('shown', hover !== undefined);
  if (hover === undefined) return;
  const rows: [string, string][] = [
    ['계좌', hover.account.name],
    ...(hover.product === undefined ? [] : [['상품', hover.product.name] as [string, string]]),
    ['항목', hover.metric.name],
    ...(hover.text === '' ? [] : [['값', hover.text] as [string, string]]),
  ];
  tip.replaceChildren(
    ...rows.map(([term, description]) => {
      const row = document.createElement('div');
      row.append(Object.assign(document.createElement('dt'), { textContent: term }), Object.assign(document.createElement('dd'), { textContent: description }));
      return row;
    }),
  );
  const stage = element('stage');
  const { offsetWidth: width, offsetHeight: height } = tip;
  const left = hover.x + TIP_OFFSET + width > stage.clientWidth ? hover.x - TIP_OFFSET - width : hover.x + TIP_OFFSET;
  const top = hover.y + TIP_OFFSET + height > stage.clientHeight ? hover.y - TIP_OFFSET - height : hover.y + TIP_OFFSET;
  tip.style.left = `${Math.max(0, left)}px`;
  tip.style.top = `${Math.max(0, top)}px`;
}
engine.subscribeHover(showHover);

const axisBox = element<HTMLSelectElement>('axis');
const memberBox = element<HTMLSelectElement>('member');
const frontBox = element<HTMLInputElement>('front');
const backButton = element<HTMLButtonElement>('back');
const transposeButton = element<HTMLButtonElement>('transpose');

axisBox.append(...(has3d ? [new Option('전체', '')] : []), ...(Object.entries(AXIS_NAME) as [CubeAxisName, string][]).map(([axis, name]) => new Option(name, axis)));

/** The places a slice can be taken at on `axis`: those in the cube, named from the taxonomy. */
const membersOf = (axis: CubeAxisName) => engine.cube.sliceable[axis].map((id) => new Option(nameOf(axis, id), id));

const sameRef = (a: CellRef | undefined, b: CellRef) => a !== undefined && a.account === b.account && a.product === b.product && a.metric === b.metric;

/** The engine refuses a dimmed cell, and the page keeps the selection as it was. */
function pick(ref: CellRef): void {
  try {
    engine.select(ref);
  } catch (error) {
    if (!(error instanceof QueryError)) throw error;
  }
}

/** The table cell the keyboard is on, kept across redraws so the focus does not jump. */
let focus: { part: TablePart; at: Position } | undefined;

function tableElement(part: TablePart, table: TableView): HTMLElement {
  const grid = document.createElement('table');
  grid.setAttribute('role', 'grid');
  const head = grid.createTHead().insertRow();
  head.append(Object.assign(document.createElement('th'), { className: 'corner', textContent: table.corner, scope: 'col' }));
  for (const name of table.columns) head.append(Object.assign(document.createElement('th'), { textContent: name, scope: 'col' }));
  const body = grid.createTBody();
  const size = { rows: table.rows.length, columns: table.columns.length };
  const at = tabStop(focus?.part === part ? focus.at : undefined, size);
  table.rows.forEach(({ name, cells }, row) => {
    const line = body.insertRow();
    line.append(Object.assign(document.createElement('th'), { textContent: name, scope: 'row' }));
    cells.forEach(({ text, marks, ref }, column) => {
      const cell = line.insertCell();
      cell.textContent = text;
      if (marks !== '') cell.append(Object.assign(document.createElement('sup'), { textContent: marks }));
      cell.dataset.row = String(row);
      cell.dataset.column = String(column);
      cell.tabIndex = row === at.row && column === at.column ? 0 : -1;
      cell.classList.toggle('picked', sameRef(engine.state.selection, ref));
      cell.setAttribute('aria-selected', String(cell.classList.contains('picked')));
      cell.addEventListener('click', () => {
        focus = { part, at: { row, column } };
        pick(ref);
      });
      cell.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          focus = { part, at: { row, column } };
          pick(ref);
          return;
        }
        const next = moveFocus({ row, column }, event.key, size);
        if (next === undefined) return;
        event.preventDefault();
        focus = { part, at: next };
        const target = grid.querySelector<HTMLElement>(`td[data-row="${next.row}"][data-column="${next.column}"]`);
        grid.querySelectorAll('td').forEach((other) => (other.tabIndex = -1));
        if (target !== null) {
          target.tabIndex = 0;
          target.focus();
        }
      });
    });
  });
  const box = document.createElement('div');
  box.dataset.part = part;
  const scroll = Object.assign(document.createElement('div'), { className: 'scroll' });
  scroll.append(grid);
  box.append(Object.assign(document.createElement('h3'), { textContent: PART_NAME[part] }), scroll);
  return box;
}

let transposed = false;
transposeButton.addEventListener('click', () => {
  transposed = !transposed;
  if (focus !== undefined) focus = { part: focus.part, at: { row: focus.at.column, column: focus.at.row } };
  transposeButton.setAttribute('aria-pressed', String(transposed));
  showTables();
});

function showTables(): void {
  const slice = engine.slice();
  const title = element('panel-title');
  const hint = element('hint');
  transposeButton.hidden = slice === undefined;
  const hadFocus = element('tables').contains(document.activeElement);
  if (slice === undefined) {
    title.textContent = '전체 보기';
    hint.textContent = '축과 자리를 고르면 그 단면의 값이 표로 보입니다.';
    element('tables').replaceChildren();
    element('footnotes').replaceChildren();
    return;
  }
  title.textContent = `${AXIS_NAME[slice.axis]}: ${nameOf(slice.axis, slice.id)}`;
  hint.textContent = '';
  const parts = (['combination', 'account'] as const).flatMap((part) => {
    const table = tableView(slice, part, transposed);
    return table === undefined ? [] : [tableElement(part, table)];
  });
  element('tables').replaceChildren(...parts);
  element('footnotes').replaceChildren(...slice.footnotes.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  if (hadFocus) element('tables').querySelector<HTMLElement>(`[data-part="${focus?.part ?? 'combination'}"] td[tabindex="0"]`)?.focus();
}

function showPicked(): void {
  const cell = engine.state.selection;
  const box = element('picked');
  if (cell === undefined) {
    box.textContent = has3d ? '블록이나 표의 칸을 누르면 그 칸의 값이 여기에 보입니다.' : '표의 칸을 누르면 그 칸의 값이 여기에 보입니다.';
    return;
  }
  const { text } = values.display({ date, account: cell.account, ...(cell.product !== undefined && { product: cell.product }), metric: cell.metric });
  const parts = [nameOf('account', cell.account), ...(cell.product === undefined ? [] : [nameOf('product', cell.product)]), nameOf('metric', cell.metric)];
  box.textContent = `고른 칸: ${parts.join(' / ')}${text === '' ? '' : ` = ${text}`}`;
}

function syncView(): void {
  const { view } = engine.state;
  // Without 3D the whole cube has no table to show, so the page asks for a slice, and the engine calls this again.
  const instead = has3d ? undefined : tableOnlyView(view, engine.cube.sliceable);
  if (instead !== undefined) return engine.setView(instead);
  axisBox.value = view.mode === 'full' ? '' : view.axis;
  memberBox.replaceChildren(...(view.mode === 'full' ? [] : membersOf(view.axis)));
  memberBox.disabled = view.mode === 'full';
  if (view.mode !== 'full') memberBox.value = view.id;
  frontBox.disabled = view.mode === 'full' || !has3d;
  frontBox.checked = view.mode === 'front';
  backButton.disabled = view.mode === 'full' || !has3d;
  showTables();
  showPicked();
}

/** A change reaches `syncView` through `subscribe`. A refused or unchanged view does not, so the controls are put back here. */
function request(view: CubeView): void {
  const before = engine.state;
  try {
    engine.setView(view);
  } catch (error) {
    if (!(error instanceof QueryError)) throw error;
  }
  if (engine.state === before) syncView();
}

function chosen(): CubeView {
  const axis = axisBox.value as CubeAxisName | '';
  if (axis === '') return { mode: 'full' };
  const id = memberBox.value || engine.cube.sliceable[axis][0];
  return id === undefined ? { mode: 'full' } : { mode: frontBox.checked ? 'front' : 'slice', axis, id };
}

axisBox.addEventListener('change', () => {
  memberBox.replaceChildren(...(axisBox.value === '' ? [] : membersOf(axisBox.value as CubeAxisName)));
  request(chosen());
});
memberBox.addEventListener('change', () => request(chosen()));
frontBox.addEventListener('change', () => request(chosen()));
backButton.addEventListener('click', () => engine.back());
engine.subscribe(syncView);

syncView();

import { createEngine, createMatrix, createView, QueryError } from '../src/index.ts';
// The one non-public import. The example (#55) will need a public way to get these colours.
import { THEME_COLORS, TONE_COLOR } from '../src/renderer/palette.ts';
import type { CellRef, CubeAxisName, CubeHover, CubeTone, CubeView, Slice, SliceTable } from '../src/index.ts';

const TONE_NAME: Record<CubeTone, string> = {
  value: '값 있음',
  exempt: '비과세',
  deferred: '과세이연',
  allowed: '거래 가능',
  pending: '정부안',
};

const taxonomy = import.meta.glob('../../../data/taxonomy.json', { eager: true, import: 'default' });
const sources = import.meta.glob('../../../data/sources.json', { eager: true, import: 'default' });
const ruleFiles = import.meta.glob('../../../data/rules/*.json', { eager: true, import: 'default' });

const only = (modules: Record<string, unknown>) => Object.values(modules)[0];
const rules = Object.fromEntries(Object.entries(ruleFiles).map(([path, value]) => [path.split('/').pop() ?? path, value]));

function todayLocal(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const params = new URLSearchParams(location.search);
const requested = params.get('date');
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const matrix = createMatrix({ taxonomy: only(taxonomy), sources: only(sources), rules });

function engineOn(date: string | null) {
  if (date === null) return createEngine(matrix, { date: todayLocal() });
  try {
    return createEngine(matrix, { date });
  } catch (error) {
    if (!(error instanceof QueryError)) throw error;
    const note = element('note');
    note.textContent = `?date=${date} 는 올바른 날짜가 아니어서 오늘로 봅니다`;
    note.hidden = false;
    return createEngine(matrix, { date: todayLocal() });
  }
}
const engine = engineOn(requested);
const canvas = element<HTMLCanvasElement>('canvas');
const accountBox = element('accounts');
const rotate = element<HTMLInputElement>('rotate');
const reset = element<HTMLButtonElement>('reset');

element('legend').innerHTML = [
  ...Object.entries(TONE_NAME).map(([tone, name]) => {
    const hex = TONE_COLOR[tone as CubeTone].toString(16).padStart(6, '0');
    return `<span><span class="swatch" style="background:#${hex}"></span>${name}</span>`;
  }),
].join(' ');

const theme = params.get('theme') === 'light' ? 'light' : 'dark';
const background = params.get('background') === 'filled' ? 'filled' : 'transparent';
document.documentElement.dataset.theme = theme;
if (params.get('backdrop') === 'stripes') document.documentElement.dataset.backdrop = 'stripes';
document.documentElement.style.setProperty('--selected', THEME_COLORS[theme].selected);

const result = engine.attach(canvas, { theme, background });
if (!result.ok) element('message').classList.add('shown');

const checked = new Set(engine.state.accounts);

for (const { id, name } of matrix.taxonomy.accounts) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked.has(id);
  input.addEventListener('change', () => {
    if (input.checked) checked.add(id);
    else checked.delete(id);
    engine.setAccounts([...checked]);
  });
  label.append(input, ` ${name}`);
  accountBox.append(label, ' ');
}

rotate.addEventListener('change', () => engine.setAutoRotate(rotate.checked));
reset.addEventListener('click', () => engine.resetCamera());

const tip = element<HTMLElement>('tip');
const stage = element('stage');
const TIP_OFFSET = 14;

function showHover(hover: CubeHover | undefined): void {
  tip.classList.toggle('shown', hover !== undefined);
  if (hover === undefined) return;
  const rows: readonly [string, string][] = [
    ['계좌', hover.account.name],
    ...(hover.product === undefined ? [] : [['상품', hover.product.name] as [string, string]]),
    ['항목', hover.metric.name],
    ...(hover.text === '' ? [] : [['값', hover.text] as [string, string]]),
  ];
  tip.replaceChildren(
    ...rows.map(([title, name]) => {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = title;
      description.textContent = name;
      row.append(term, description);
      return row;
    }),
  );
  const { offsetWidth: width, offsetHeight: height } = tip;
  const left = hover.x + TIP_OFFSET + width > stage.clientWidth ? hover.x - TIP_OFFSET - width : hover.x + TIP_OFFSET;
  const top = hover.y + TIP_OFFSET + height > stage.clientHeight ? hover.y - TIP_OFFSET - height : hover.y + TIP_OFFSET;
  tip.style.left = `${Math.max(0, left)}px`;
  tip.style.top = `${Math.max(0, top)}px`;
}

engine.subscribeHover(showHover);

const AXIS_NAME: Record<CubeAxisName, string> = { account: '계좌', product: '상품', metric: '항목' };
const axisBox = element<HTMLSelectElement>('axis');
const memberBox = element<HTMLSelectElement>('member');
const frontBox = element<HTMLInputElement>('front');
const lockBox = element<HTMLInputElement>('front-locked');
const tables = element('tables');

axisBox.append(new Option('전체', ''), ...(Object.entries(AXIS_NAME) as [CubeAxisName, string][]).map(([axis, name]) => new Option(name, axis)));

/** The members a slice can be taken at on the axis, named from the taxonomy. */
function membersOf(axis: CubeAxisName): { id: string; name: string }[] {
  const names = new Map(matrix.taxonomy[`${axis}s` as 'accounts' | 'products' | 'metrics'].map(({ id, name }) => [id, name]));
  return engine.cube.sliceable[axis].map((id) => ({ id, name: names.get(id) ?? id }));
}

const values = createView(matrix);
const names = {
  account: new Map(matrix.taxonomy.accounts.map(({ id, name }) => [id, name])),
  product: new Map(matrix.taxonomy.products.map(({ id, name }) => [id, name])),
  metric: new Map(matrix.taxonomy.metrics.map(({ id, name }) => [id, name])),
};
const pickedBox = element('picked');

function showPicked(): void {
  const cell = engine.state.selection;
  if (cell === undefined) {
    pickedBox.textContent = '선택한 칸 없음';
    return;
  }
  const { text } = values.display({ date: engine.state.date, account: cell.account, ...(cell.product !== undefined && { product: cell.product }), metric: cell.metric });
  const parts = [names.account.get(cell.account) ?? cell.account, ...(cell.product === undefined ? [] : [names.product.get(cell.product) ?? cell.product]), names.metric.get(cell.metric) ?? cell.metric];
  pickedBox.textContent = `선택한 칸: ${parts.join(' / ')}${text === '' ? '' : ` = ${text}`}`;
}

const sameRef = (a: CellRef | undefined, b: CellRef): boolean => a !== undefined && a.account === b.account && a.product === b.product && a.metric === b.metric;

/** What a table cell stands for: its row, its column and the slice's own axis. The plate has no product. */
function refOf(slice: Slice, table: SliceTable, row: number, column: number, plate: boolean): CellRef {
  const at: Partial<Record<CubeAxisName, string>> = { [slice.axis]: slice.id, [table.rowAxis]: table.rows[row]?.id, [table.columnAxis]: table.columns[column]?.id };
  return { account: at.account ?? '', ...(!plate && at.product !== undefined && { product: at.product }), metric: at.metric ?? '' };
}

function tableOf(title: string, slice: Slice, table: SliceTable, plate: boolean, footnote: (marks: readonly number[]) => string): HTMLElement {
  const box = document.createElement('div');
  const heading = document.createElement('h2');
  heading.textContent = title;
  const grid = document.createElement('table');
  const head = grid.insertRow();
  head.append(document.createElement('th'), ...table.columns.map(({ name }) => Object.assign(document.createElement('th'), { textContent: name })));
  table.rows.forEach(({ name }, row) => {
    const line = grid.insertRow();
    line.append(Object.assign(document.createElement('th'), { textContent: name }));
    (table.cells[row] ?? []).forEach((cell, column) => {
      const entry = line.insertCell();
      entry.textContent = cell.text;
      const ref = refOf(slice, table, row, column, plate);
      entry.classList.toggle('picked', sameRef(engine.state.selection, ref));
      entry.addEventListener('click', () => pick(ref));
      if (cell.kind !== 'blank' && cell.marks !== undefined) entry.append(Object.assign(document.createElement('sup'), { textContent: footnote(cell.marks) }));
    });
  });
  box.append(heading, grid);
  return box;
}

/** The engine refuses a cell that is dimmed or not in the cube, and the page leaves the selection as it was. */
function pick(ref: CellRef): void {
  try {
    engine.select(ref);
  } catch (error) {
    if (!(error instanceof QueryError)) throw error;
  }
}

function showSlice(slice: Slice | undefined): void {
  tables.hidden = slice === undefined;
  if (slice === undefined) return tables.replaceChildren();
  const mark = (marks: readonly number[]) => marks.join(',');
  const notes = document.createElement('ol');
  for (const text of slice.footnotes) notes.append(Object.assign(document.createElement('li'), { textContent: text }));
  tables.replaceChildren(
    ...(slice.combination === undefined ? [] : [tableOf('조합 항목', slice, slice.combination, false, mark)]),
    ...(slice.account === undefined ? [] : [tableOf('계좌 단위 항목', slice, slice.account, true, mark)]),
    notes,
  );
}

function syncView(): void {
  const { view } = engine.state;
  axisBox.value = view.mode === 'full' ? '' : view.axis;
  memberBox.replaceChildren(...(view.mode === 'full' ? [] : membersOf(view.axis).map(({ id, name }) => new Option(name, id))));
  memberBox.disabled = view.mode === 'full';
  if (view.mode !== 'full') memberBox.value = view.id;
  frontBox.disabled = view.mode === 'full';
  frontBox.checked = view.mode === 'front';
  lockBox.checked = engine.state.frontLocked;
  element<HTMLButtonElement>('back').disabled = view.mode === 'full';
  showSlice(engine.slice());
  showPicked();
}

function request(view: CubeView): void {
  try {
    engine.setView(view);
  } catch (error) {
    if (!(error instanceof QueryError)) throw error;
  }
  syncView();
}

const chosen = (): CubeView => {
  const axis = axisBox.value as CubeAxisName | '';
  if (axis === '') return { mode: 'full' };
  const id = memberBox.value || membersOf(axis)[0]?.id;
  return id === undefined ? { mode: 'full' } : { mode: frontBox.checked ? 'front' : 'slice', axis, id };
};

axisBox.addEventListener('change', () => {
  memberBox.replaceChildren(...(axisBox.value === '' ? [] : membersOf(axisBox.value as CubeAxisName).map(({ id, name }) => new Option(name, id))));
  request(chosen());
});
memberBox.addEventListener('change', () => request(chosen()));
frontBox.addEventListener('change', () => request(chosen()));
lockBox.addEventListener('change', () => engine.setFrontLocked(lockBox.checked));
element('back').addEventListener('click', () => engine.back());
engine.subscribe(syncView);

const wanted = { mode: params.get('view'), axis: params.get('axis'), id: params.get('id') };
if ((wanted.mode === 'slice' || wanted.mode === 'front') && (wanted.axis === 'account' || wanted.axis === 'product' || wanted.axis === 'metric') && wanted.id !== null) {
  request({ mode: wanted.mode, axis: wanted.axis, id: wanted.id });
}
syncView();

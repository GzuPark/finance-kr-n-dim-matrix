import { createEngine, createMatrix, QueryError } from '../src/index.ts';
// The one non-public import. The example (#55) will need a public way to get these colours.
import { TONE_COLOR } from '../src/renderer/palette.ts';
import type { CubeHover, CubeTone } from '../src/index.ts';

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
const background = params.get('background') === 'transparent' ? 'transparent' : 'filled';
document.documentElement.dataset.theme = theme;
document.documentElement.dataset.background = background;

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
  const rows: readonly [string, string][] = [['계좌', hover.account.name], ...(hover.product === undefined ? [] : [['상품', hover.product.name] as [string, string]]), ['항목', hover.metric.name]];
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

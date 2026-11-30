import { createMatrix, createView } from '../src/index.ts';
import { TONE_COLOR } from '../src/renderer/palette.ts';
import { createRenderer } from '../src/renderer/index.ts';
import type { CubeTone } from '../src/index.ts';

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

const requested = new URLSearchParams(location.search).get('date');
const date = requested !== null && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : todayLocal();

const matrix = createMatrix({ taxonomy: only(taxonomy), sources: only(sources), rules });
const view = createView(matrix);

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = element<HTMLCanvasElement>('canvas');
const accountBox = element('accounts');
const rotate = element<HTMLInputElement>('rotate');
const reset = element<HTMLButtonElement>('reset');

element('legend').innerHTML = [
  ...Object.entries(TONE_NAME).map(([tone, name]) => {
    const hex = TONE_COLOR[tone as CubeTone].toString(16).padStart(6, '0');
    return `<span><span class="swatch" style="background:#${hex}"></span>${name}</span>`;
  }),
  '<span><span class="swatch frame"></span>빈 틀</span>',
].join(' ');

const result = createRenderer(canvas);
const first = view.cube({ date });
const checked = new Set(first.accounts);

for (const { id, name } of matrix.taxonomy.accounts) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked.has(id);
  input.addEventListener('change', () => {
    if (input.checked) checked.add(id);
    else checked.delete(id);
    draw();
  });
  label.append(input, ` ${name}`);
  accountBox.append(label, ' ');
}

function draw(): void {
  if (!result.ok) return;
  const accounts = matrix.taxonomy.accounts.map(({ id }) => id).filter((id) => checked.has(id));
  result.renderer.show(view.cube({ date, accounts }));
}

if (result.ok) {
  rotate.addEventListener('change', () => result.renderer.setAutoRotate(rotate.checked));
  reset.addEventListener('click', () => result.renderer.resetCamera());
  draw();
} else {
  element('message').classList.add('shown');
}

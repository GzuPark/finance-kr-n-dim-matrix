import { createEngine, createMatrix } from '../src/index.ts';
import type { Engine } from '../src/index.ts';

const KINDS = ['Texture', 'Framebuffer', 'Renderbuffer', 'Buffer', 'VertexArray', 'Program'] as const;
const live: Record<string, number> = Object.fromEntries(KINDS.map((kind) => [kind, 0]));
const gl2 = WebGL2RenderingContext.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
for (const kind of KINDS) {
  const create = gl2[`create${kind}`]!;
  const remove = gl2[`delete${kind}`]!;
  gl2[`create${kind}`] = function (this: unknown, ...args: unknown[]) {
    live[kind]! += 1;
    return create.apply(this, args);
  };
  gl2[`delete${kind}`] = function (this: unknown, ...args: unknown[]) {
    if (args[0] !== null && args[0] !== undefined) live[kind]! -= 1;
    return remove.apply(this, args);
  };
}

const taxonomy = import.meta.glob('../../../data/taxonomy.json', { eager: true, import: 'default' });
const sources = import.meta.glob('../../../data/sources.json', { eager: true, import: 'default' });
const ruleFiles = import.meta.glob('../../../data/rules/*.json', { eager: true, import: 'default' });
const only = (modules: Record<string, unknown>) => Object.values(modules)[0];
const rules = Object.fromEntries(Object.entries(ruleFiles).map(([path, value]) => [path.split('/').pop() ?? path, value]));
const matrix = createMatrix({ taxonomy: only(taxonomy), sources: only(sources), rules });
const date = new URLSearchParams(location.search).get('date') ?? '2026-06-01';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const on = (id: string, action: () => void) => element(id).addEventListener('click', action);

const bare = element<HTMLCanvasElement>('bare');
const bareEngine = createEngine(matrix, { date });
on('bare-attach', () => bareEngine.attach(bare));
const showBareSize = () => {
  element('bare-size').textContent = `attribute ${bare.width}x${bare.height}, CSS ${bare.clientWidth}x${bare.clientHeight}, devicePixelRatio ${devicePixelRatio}`;
};
setInterval(showBareSize, 250);
showBareSize();

const hiddenEngine = createEngine(matrix, { date });
on('hidden-attach', () => hiddenEngine.attach(element('hidden')));
on('hidden-show', () => element('hidden-box').classList.add('shown'));
on('hidden-wide', () => element('hidden-box').classList.toggle('wide'));

const hover = element<HTMLCanvasElement>('hover');
const hoverEngine: Engine = createEngine(matrix, { date });
let notices = 0;
hoverEngine.subscribeHover((hit) => {
  notices += 1;
  element('hover-state').textContent = `${hit === undefined ? '가리킨 칸 없음' : `가리킨 칸 ${hit.account.name} / ${hit.product?.name ?? '판'} / ${hit.metric.name}`} (알림 ${notices}번)`;
});
element('hover-state').textContent = '가리킨 칸 없음';
element<HTMLInputElement>('hover-rotate').addEventListener('change', (event) => hoverEngine.setAutoRotate((event.target as HTMLInputElement).checked));
hoverEngine.attach(hover);
on('hover-dispose', () => hoverEngine.dispose());
on('hover-attach', () => hoverEngine.attach(hover));
on('hover-cycle', () => {
  for (let round = 0; round < 10; round += 1) hoverEngine.attach(hover);
});
const showCount = () => {
  element('gl-count').textContent = `live WebGL objects ${KINDS.map((kind) => `${kind} ${live[kind]}`).join(', ')}`;
};
setInterval(showCount, 250);
showCount();

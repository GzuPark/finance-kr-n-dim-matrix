import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createEngine, createMatrix, createView } from '../src/index.ts';
import { hoverNamer, hoverRelay, valueText } from '../src/engine/hover.ts';
import type { CellRef } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

const matrix = createMatrix(await readContractInput());
const { accounts, products, metrics } = matrix.taxonomy;
const name = hoverNamer(matrix.taxonomy, ({ metric }) => `값 ${metric}`);

const block = (account: string, product: string | undefined, metric: string): CellRef => ({ account, ...(product !== undefined && { product }), metric });

test('가리킨 칸은 계좌, 상품, 항목의 ID 와 분류의 이름을 담고 포인터의 자리를 그대로 담는다', () => {
  const [account, product, metric] = [accounts[0]!, products[0]!, metrics[0]!];

  assert.deepEqual(name({ cell: block(account.id, product.id, metric.id), x: 12, y: 34 }), {
    account: { id: account.id, name: account.name },
    product: { id: product.id, name: product.name },
    metric: { id: metric.id, name: metric.name },
    text: `값 ${metric.id}`,
    x: 12,
    y: 34,
  });
});

test('판의 칸은 상품 키가 없다', () => {
  const hover = name({ cell: block(accounts[0]!.id, undefined, metrics[0]!.id), x: 0, y: 0 });

  assert.equal('product' in hover, false);
});

test('분류에 없는 ID 는 ID 를 이름으로 쓴다', () => {
  assert.deepEqual(name({ cell: block('nope', 'gone', 'lost'), x: 0, y: 0 }).metric, { id: 'lost', name: 'lost' });
});

test('붙이지 않은 엔진에서 가리킴을 구독해도 아무도 부르지 않고 구독은 멈출 수 있다', () => {
  const engine = createEngine(matrix, { date: '2026-06-01' });
  const heard: unknown[] = [];
  const stop = engine.subscribeHover((hover) => heard.push(hover));

  engine.setAccounts([accounts[0]!.id]);
  stop();
  stop();

  assert.deepEqual(heard, []);
});

test('가리킴은 상태가 아니고 상태 구독자에게 알리지 않는다', () => {
  const engine = createEngine(matrix, { date: '2026-06-01' });

  assert.equal('hover' in engine.state, false);
});

test('가리킨 칸의 값은 표가 쓰는 글과 같다', () => {
  const view = createView(matrix);
  const date = '2026-06-01';
  const cells = createEngine(matrix, { date }).cube.cells;
  const text = valueText(view, date);

  assert.ok(cells.some((cell) => cell.shape === 'block'));
  for (const cell of cells) {
    const { account, product, metric } = cell;
    assert.equal(text(cell), view.display({ date, account, ...(product !== undefined && { product }), metric }).text);
  }
});

test('한 칸을 여러 번 가리켜도 그 칸의 값은 한 번만 조회한다', () => {
  const view = createView(matrix);
  let queries = 0;
  const counting = { display: (query: Parameters<typeof view.display>[0]) => ((queries += 1), view.display(query)) };
  const text = valueText(counting, '2026-06-01');
  const cell = block(accounts[0]!.id, products[0]!.id, metrics[0]!.id);

  for (let i = 0; i < 5; i += 1) text({ ...cell });
  text(block(accounts[0]!.id, products[0]!.id, metrics[1]!.id));

  assert.equal(queries, 2);
});

test('가리킴을 듣는 쪽이 없으면 칸에 이름을 붙이지 않는다', () => {
  let named = 0;
  const relay = hoverRelay((hit) => ((named += 1), name(hit)), new Set());

  relay({ cell: block(accounts[0]!.id, products[0]!.id, metrics[0]!.id), x: 0, y: 0 });

  assert.equal(named, 0);
});

test('가리킴을 듣는 쪽마다 같은 이름을 알리고 떠나면 undefined를 알린다', () => {
  const heard: unknown[] = [];
  const relay = hoverRelay(name, new Set([(hover: unknown) => heard.push(hover), (hover: unknown) => heard.push(hover)]));
  const hit = { cell: block(accounts[0]!.id, products[0]!.id, metrics[0]!.id), x: 1, y: 2 };

  relay(hit);
  relay(undefined);

  assert.deepEqual(heard, [name(hit), name(hit), undefined, undefined]);
});

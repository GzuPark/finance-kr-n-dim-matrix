// Reads files for `fetch`, as a server would, so `init()` with no argument
// looks for the wasm next to the glue the way a browser does.
import { readFile } from 'node:fs/promises';

globalThis.fetch = async (url) =>
  new Response(await readFile(new URL(url)), { headers: { 'content-type': 'application/wasm' } });

const query = await import('@gzupark/matrix-engine-rust/query');
const main = await import('@gzupark/matrix-engine-rust');
const { default: data } = await import('@gzupark/matrix-engine-rust/data');

await query.default();
const cell = query.createMatrix(data).cell({ date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' });

await main.default();
const engine = main.createEngine(main.createMatrix(data), { date: '2026-01-01' });
const { accounts } = engine.state;
engine.dispose();

process.stdout.write(JSON.stringify({ cell, accounts }));

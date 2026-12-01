// Reads files for `fetch`, as a server would, so `init()` with no argument
// looks for the wasm next to the glue the way a browser does.
import { readFile } from 'node:fs/promises';

globalThis.fetch = async (url) =>
  new Response(await readFile(new URL(url)), { headers: { 'content-type': 'application/wasm' } });

const { default: init, Matrix } = await import('@gzupark/matrix-engine-rust/query');
const { default: data } = await import('@gzupark/matrix-engine-rust/data');

await init();
const result = new Matrix(data).cell({ date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' });
process.stdout.write(JSON.stringify(result));

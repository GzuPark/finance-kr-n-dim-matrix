// What the README examples take from a browser, for Node: `fetch` reads files as
// a server would, so `init()` with no argument finds the wasm next to the glue,
// and every element is a canvas the browser gives no WebGL2 for.
import { readFile } from 'node:fs/promises';

globalThis.fetch = async (url) =>
  new Response(await readFile(new URL(url)), { headers: { 'content-type': 'application/wasm' } });

globalThis.document = { querySelector: () => ({ getContext: () => null }) };

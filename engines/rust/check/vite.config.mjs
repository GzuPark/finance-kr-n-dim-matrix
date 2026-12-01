// The check page imports the package by its name, from the build in
// target/package, as an installed project would. RUST_ENGINE.md "렌더러".
import { fileURLToPath } from 'node:url';

const built = fileURLToPath(new URL('../target/package/', import.meta.url));

export default {
  resolve: {
    alias: [
      { find: '@gzupark/matrix-engine-rust/data', replacement: `${built}data/index.js` },
      { find: '@gzupark/matrix-engine-rust', replacement: `${built}matrix_wasm.js` },
    ],
  },
  server: { fs: { allow: [built, fileURLToPath(new URL('./', import.meta.url))] } },
};

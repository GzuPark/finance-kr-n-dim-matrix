import { defineConfig } from 'vite';

// The engine is linked from engines/rust/target/package, outside this folder, so the dev server may serve files two levels up.
export default defineConfig({
  server: { fs: { allow: ['../..'] } },
});

import { defineConfig } from 'vite';

// The page reads the repository's data/ when it is built, so the dev server may serve files two levels up.
export default defineConfig({
  server: { fs: { allow: ['../..'] } },
});

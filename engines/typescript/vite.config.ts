import { defineConfig } from 'vite';

export default defineConfig({
  root: 'check',
  server: { fs: { allow: ['..', '../..'] } },
});

import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false },
  server: { port: 5173 },
});

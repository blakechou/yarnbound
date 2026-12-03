import { defineConfig } from 'vite';
// The game's files live in public/ (index.html, main.js, shared/…).
// base './' lets the build run from GitHub Pages' sub-path.
export default defineConfig({
  root: 'public',
  publicDir: false,
  base: './',
  server: { port: 5179, host: true },
  build: { outDir: '../dist', emptyOutDir: true },
  worker: { format: 'es' },
});

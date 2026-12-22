import { defineConfig } from 'vite';

// Relative base keeps every asset URL valid at:
// https://theprabhanshu-dev.github.io/stickman-vector/ and on localhost.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
});

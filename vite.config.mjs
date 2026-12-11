import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: resolve(root, 'src/renderer'),
  base: './',
  build: {
    outDir: resolve(root, 'dist/renderer'),
    emptyOutDir: true,
    assetsDir: 'assets',
    modulePreload: false,
    sourcemap: true,
    target: 'chrome140',
    rollupOptions: {
      input: resolve(root, 'src/renderer/index.html'),
    },
  },
});

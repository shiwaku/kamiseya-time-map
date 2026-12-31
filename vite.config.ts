import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // The offline inference environment and local checks contain thousands of
  // files (including unrelated HTML). Only the map is a dev entry point.
  optimizeDeps: { entries: ['index.html'] },
  server: { watch: { ignored: ['**/data/work/**', '**/data/raw/**', '**/test-results/**'] } },
  build: {
    target: 'es2022',
    license: { fileName: 'licenses.md' },
    chunkSizeWarningLimit: 1200,
  },
})

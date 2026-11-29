import { defineConfig } from 'vite';
// base './' so the build works from any static host or sub-path (GitHub Pages, Netlify, a USB stick).
// three.js goes in its own chunk: it changes rarely, so browsers keep it cached between our releases.
export default defineConfig({
  base: './',
  build: { rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build` makes the app the server hands out. `vite build --mode solo` makes one self-contained page for playing
// the computer, with the engine running in the page and nothing fetched from anywhere.
export default defineConfig(({ mode }) =>
  mode === 'solo'
    ? {
        plugins: [react(), viteSingleFile()],
        build: { outDir: 'dist-solo', emptyOutDir: true, rollupOptions: { input: 'solo.html' } },
      }
    : {
        plugins: [react()],
        build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
        server: { proxy: { '/api': 'http://localhost:8080', '/live': { target: 'ws://localhost:8080', ws: true } } },
      },
);

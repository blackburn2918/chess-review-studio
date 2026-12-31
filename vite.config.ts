import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** Multi-threaded WASM needs a cross-origin isolated page. Without these the app falls back to one thread. */
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

export default defineConfig({
  // All addresses are relative, because GitHub Pages serves the app from a folder.
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias },
  // Loaded on demand by the app. Without this list the development server would discover them late and
  // reload the page in the middle of an export.
  optimizeDeps: { include: ['pdf-lib', 'recharts'] },
  // The browser keeps the library per address. Moving to another free port would make it look empty, so a
  // taken port is an error instead.
  server: { port: 5273, strictPort: true, headers: isolation },
  preview: { port: 5274, strictPort: true, headers: isolation },
  build: { target: 'es2023', chunkSizeWarningLimit: 900 },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['tests/unit/**/*.test.{ts,tsx}'], environment: 'node' },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
          testTimeout: 120_000,
          hookTimeout: 60_000,
          // Each file may start several 500 MB engines, so files run one at a time.
          fileParallelism: false,
        },
      },
    ],
  },
});

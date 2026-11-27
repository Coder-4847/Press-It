import { defineConfig } from 'vite';

// Relative base so the static build works on GitHub Pages under any repo path.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'] },
});

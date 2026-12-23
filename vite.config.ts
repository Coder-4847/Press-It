import { defineConfig } from 'vitest/config';

// Relative base so the static build works on GitHub Pages under any repo path.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  // shown in the pause menu, to tell which version a browser is really running
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  test: { include: ['tests/**/*.test.ts'] },
});

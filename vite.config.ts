import { defineConfig } from 'vitest/config';

// Relative base so the static build works on GitHub Pages under any repo path.
export default defineConfig(({ mode }) => ({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  plugins: [
    {
      // the CrazyGames bundle carries no links to other sites
      name: 'no-outside-links',
      transformIndexHtml: (html: string) => (mode === 'crazygames' ? html.replace(/^.*(?:property="og:|name="twitter:).*\n/gm, '') : html),
    },
  ],
  test: { include: ['tests/**/*.test.ts'] },
}));

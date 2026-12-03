import { strictCspPlugin } from '@specforge/skeleton-ui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset URLs so the build works from any static host or sub-path.
  base: './',
  plugins: [react(), strictCspPlugin()],
  build: {
    target: 'es2022',
    // The polyfill uses fetch(), which the CSP (connect-src 'none') blocks.
    modulePreload: { polyfill: false },
  },
  worker: { format: 'es' },
  test: { include: ['test/**/*.test.ts'] },
});

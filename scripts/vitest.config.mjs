import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: new URL('.', import.meta.url).pathname,
    include: ['test/**/*.test.mjs'],
    // Tests spawn real servers and ports; keep files sequential.
    fileParallelism: false,
    testTimeout: 30_000,
  },
});

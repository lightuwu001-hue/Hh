import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@gdt/schema': resolve(__dirname, 'packages/schema/src/index.ts'),
      '@gdt/core': resolve(__dirname, 'packages/core/src/index.ts'),
      '@gdt/director': resolve(__dirname, 'packages/director/src/index.ts'),
      '@gdt/renderer-web': resolve(__dirname, 'packages/renderer-web/src/index.ts'),
      '@gdt/handoff': resolve(__dirname, 'packages/handoff/src/index.ts'),
      '@gdt/workspace': resolve(__dirname, 'packages/workspace/src/index.ts'),
    },
  },
  test: {
    include: ['packages/**/*.test.ts', 'studio/**/*.test.ts'],
    environment: 'node',
  },
});

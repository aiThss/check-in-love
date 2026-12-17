import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'apps/pwa/src'),
    },
    extensions: ['.ts', '.tsx', '.mjs', '.js', '.json'],
  },
  test: {
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
});

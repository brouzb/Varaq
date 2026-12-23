import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __APP_NAME__: JSON.stringify('Varaq'),
    __APP_VERSION__: JSON.stringify('0.2.0'),
  },
  test: {
    pool: 'threads',
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
  },
});

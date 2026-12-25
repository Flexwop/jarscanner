import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { ruleList } from './scripts/rule-list';

export default defineConfig({
  plugins: [react(), ruleList()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'netlify/*.test.ts'],
    // Vitest replaces CSS with an empty string otherwise, and tokens.test.ts reads tokens.css?raw
    css: { include: [/tokens\.css/] },
  },
});

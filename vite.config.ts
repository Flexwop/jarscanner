import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { ruleList } from './scripts/rule-list';

export default defineConfig({
  plugins: [react(), ruleList()],
  build: {
    manifest: true,
  },
  worker: {
    format: 'es',
  },
});

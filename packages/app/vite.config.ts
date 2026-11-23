import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Same-origin route to a model service, so the browser needs no cross-origin permission from it.
// Point it somewhere else with LLM_TARGET (default: a FreeLLMAPI on the local network).
const proxy = { '/llm': { target: process.env.LLM_TARGET ?? 'http://freellmapi:3001', changeOrigin: true, rewrite: (p: string) => p.replace(/^\/llm/, '') } };

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  build: { target: 'es2022' },
  server: { proxy },
  preview: { proxy },
});

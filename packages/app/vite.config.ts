import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { httpsOnSamePort } from './https-same-port';

// Same-origin route to a model service, so the browser needs no cross-origin permission from it.
// Set LLM_TARGET (environment or packages/app/.env.local, which is not committed) to your service, for example http://192.168.1.138:3001.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxy = {
    // Gemini's own OpenAI-compatible service, so the browser can reach it from the app's address: use /gemini/v1beta/openai in the model dialog.
    '/gemini': { target: 'https://generativelanguage.googleapis.com', changeOrigin: true, secure: true, rewrite: (p: string) => p.replace(/^\/gemini/, '') },
    '/llm': { target: process.env.LLM_TARGET ?? env.LLM_TARGET ?? 'http://freellmapi:3001', changeOrigin: true, rewrite: (p: string) => p.replace(/^\/llm/, '') },
  };
  return {
    plugins: [react(), httpsOnSamePort(process.env.CERT_DIR ?? resolve(import.meta.dirname, '../../certs'))],
    worker: { format: 'es' },
    // which build a problem report came from
    define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16)) },
    build: { target: 'es2022' },
    server: { proxy },
    preview: { proxy },
  };
});

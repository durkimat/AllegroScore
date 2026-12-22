import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// Same-origin route to a model service, so the browser needs no cross-origin permission from it.
// Set LLM_TARGET (environment or packages/app/.env.local, which is not committed) to your service, for example http://192.168.1.138:3001.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxy = {
    // Gemini's own OpenAI-compatible service, so the browser can reach it from the app's address: use /gemini/v1beta/openai in the model dialog.
    '/gemini': { target: 'https://generativelanguage.googleapis.com', changeOrigin: true, secure: true, rewrite: (p: string) => p.replace(/^\/gemini/, '') },
    '/llm': { target: process.env.LLM_TARGET ?? env.LLM_TARGET ?? 'http://freellmapi:3001', changeOrigin: true, rewrite: (p: string) => p.replace(/^\/llm/, '') },
  };
  // HTTPS_CERT_DIR (see tools/make-cert.sh) serves over https. If it is set and the files are not there, starting fails rather than serving http.
  const certs = process.env.HTTPS_CERT_DIR;
  const https = certs ? { key: readFileSync(join(certs, 'server.key')), cert: readFileSync(join(certs, 'server.crt')) } : undefined;
  return {
    plugins: [react()],
    worker: { format: 'es' },
    build: { target: 'es2022' },
    server: { proxy },
    preview: { proxy, ...(https ? { https } : {}) },
  };
});

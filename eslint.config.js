import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/dist-types/**', '**/.wrangler/**', '**/node_modules/**', 'build/**', 'appdir/**', 'spikes/**', 'e2e/**', 'tools/**', 'packages/app/public/downloads/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);

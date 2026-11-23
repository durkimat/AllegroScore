import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/dist-types/**', '**/node_modules/**', 'build/**', 'appdir/**', 'spikes/**', 'e2e/**', 'tools/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);

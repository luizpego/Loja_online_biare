import js from '@eslint/js';
import security from 'eslint-plugin-security';

export default [
  { ignores: ['node_modules/**','data/**','test-results/**','docs/**'] },
  js.configs.recommended,
  security.configs.recommended,
  {
    files: ['src/**/*.mjs','scripts/**/*.mjs','tests/**/*.mjs','*.mjs'],
    languageOptions: { globals: { process:'readonly',console:'readonly',Buffer:'readonly',fetch:'readonly',URL:'readonly',AbortSignal:'readonly',setImmediate:'readonly',setTimeout:'readonly',clearTimeout:'readonly',crypto:'readonly',TextDecoder:'readonly',FormData:'readonly',Blob:'readonly' } },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_|^next$' }] },
  },
  {
    files: ['public/**/*.js'],
    languageOptions: { globals: { document:'readonly',window:'readonly',location:'readonly',history:'readonly',fetch:'readonly',localStorage:'readonly',sessionStorage:'readonly',crypto:'readonly',Headers:'readonly',FormData:'readonly',URL:'readonly',URLSearchParams:'readonly',CustomEvent:'readonly',setTimeout:'readonly',clearTimeout:'readonly' } },
  },
  { files: ['tests/browser/**'], languageOptions: { globals: { document:'readonly',window:'readonly' } } },
];

// Lint rules for the app's own code. Run: npm run lint (part of npm run ci).
// Only rules that catch real mistakes: unused code, undefined names, accidental globals. Formatting is not linted.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/**', 'starter/**'] },
  js.configs.recommended,
  { rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-cond-assign': ['error', 'except-parens'],
      'no-console': ['error', { allow: ['error', 'warn', 'log'] }],
  } },
  { files: ['*.mjs', 'importers/**', 'test/**'], languageOptions: { globals: globals.node } },
  { files: ['viewer/**'], languageOptions: { globals: globals.browser } },
];

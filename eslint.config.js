// eslint.config.js
//
// Purpose: ESLint flat configuration for the Vesper Reforged TypeScript
// project. Combines recommended ESLint + typescript-eslint rules with
// Prettier formatting compatibility.
//
// TODO:
// - Add project-specific rule overrides as the codebase grows
// - Add React/JSX-specific linting rules for ui/ if needed

import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    // ui/ is a separate Vite/React project with its own tooling.
    ignores: ['dist/', 'node_modules/', 'ui/'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    languageOptions: {
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
    },
    rules: {
      // Placeholder interfaces are intentionally empty pending implementation.
      '@typescript-eslint/no-empty-object-type': ['error', { allowInterfaces: 'always' }],
      // TODO: customize rules further
    },
  },
);

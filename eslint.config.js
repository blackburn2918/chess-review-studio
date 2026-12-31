import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * The module boundaries from docs/ARCHITECTURE.md. Each layer lists what it may not import.
 * Type-only imports are allowed, because they create no runtime dependency.
 */
const layer = (folder, forbidden, packages = ['react', 'react-dom', 'zustand']) => ({
  files: [`src/${folder}/**/*.ts`],
  rules: {
    '@typescript-eslint/no-restricted-imports': [
      'error',
      {
        paths: packages.map((name) => ({ name, message: `src/${folder} must not depend on the UI.` })),
        patterns: [
          {
            group: forbidden.map((name) => `@/${name}/**`),
            message: `src/${folder} must not depend on this layer (see docs/ARCHITECTURE.md).`,
            allowTypeImports: true,
          },
        ],
      },
    ],
  },
});

const ui = ['state', 'ui'];

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'public/engine', 'coverage', 'android'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  { files: ['src/**/*.{ts,tsx}'], ...reactHooks.configs.flat['recommended-latest'] },
  layer('chess', ['engine', 'classification', 'review', 'importers', 'exporters', 'library', ...ui]),
  layer('engine', ['classification', 'review', 'importers', 'exporters', 'library', ...ui]),
  layer('classification', ['engine', 'review', 'importers', 'exporters', 'library', ...ui]),
  layer('review', ['importers', 'exporters', 'library', ...ui]),
  layer('importers', ['engine', 'classification', 'review', 'exporters', 'library', ...ui]),
  layer('exporters', ['engine', 'importers', 'library', ...ui]),
  layer('library', ['engine', 'importers', 'exporters', ...ui]),
  {
    files: ['scripts/**', '*.config.{js,ts}', 'tests/**'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-console': 'off' },
  },
  {
    files: ['public/engine-host.js'],
    languageOptions: { globals: { ...globals.worker }, sourceType: 'script' },
  },
);

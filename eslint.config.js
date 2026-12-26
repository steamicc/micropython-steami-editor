const js = require('@eslint/js');
const globals = require('globals');
const react = require('eslint-plugin-react');
const reactHooks = require('eslint-plugin-react-hooks');

module.exports = [
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs', '**/*.jsx'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['apps/**/*.jsx', 'apps/**/src/**/*.js', 'packages/**/*.jsx'],
    plugins: { react, 'react-hooks': reactHooks },
    languageOptions: {
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        __VERSION_EDITEUR__: 'readonly',
        __FIRMWARE__: 'readonly',
        __BIBLIOTHEQUES__: 'readonly',
        __EXTENSIONS__: 'readonly',
        __EPINGLES_CARTE__: 'readonly',
        __PARTAGE__: 'readonly',
        __TAILLES__: 'readonly',
      },
    },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'error',
    },
  },
  {
    files: ['*.config.js', '.validate-branch-namerc.js', '**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    ignores: [
      'node_modules/**',
      '**/vendor/**',
      'apps/editor/public/simulateur/**',
      'apps/editor/moteur/micropython.mjs',
      'apps/editor/public/pyright/**',
      'apps/editor/pyright/pyright.worker.js',
      'apps/editor/dist/**',
      'apps/editor/dist-partage/**',
      'apps/editor/dist-demo/**',
      'apps/editor/test-results/**',
      'apps/editor/playwright-report/**',
    ],
  },
];

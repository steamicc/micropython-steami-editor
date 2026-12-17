const js = require('@eslint/js');
const globals = require('globals');
const react = require('eslint-plugin-react');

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
    files: ['apps/**/*.jsx'],
    plugins: { react },
    languageOptions: {
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { __VERSION_EDITEUR__: 'readonly' },
    },
    rules: {
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'error',
    },
  },
  {
    files: ['*.config.js', '.validate-branch-namerc.js'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    ignores: [
      'node_modules/**',
      '**/vendor/**',
      'apps/editor/dist/**',
      'apps/editor/test-results/**',
      'apps/editor/playwright-report/**',
    ],
  },
];

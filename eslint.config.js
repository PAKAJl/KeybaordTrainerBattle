const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  {
    ignores: ['node_modules/**', 'public/vendor/**', 'coverage/**']
  },
  js.configs.recommended,
  {
    files: [
      'server/**/*.js',
      'database/**/*.js',
      'scripts/**/*.js',
      'test/**/*.js',
      'test-utils/**/*.js',
      'eslint.config.js'
    ],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node }
    }
  },
  {
    files: ['test/**/*.mjs', 'scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node }
    }
  },
  {
    // Browser ES modules: shared libs, both interfaces.
    files: ['public/**/*.js', 'public/**/*.mjs', 'user/**/*.js', 'admin/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser }
    }
  }
];

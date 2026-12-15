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
    files: ['public/**/*.js', 'user/**/*.js', 'admin/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        io: 'readonly',
        KT: 'readonly'
      }
    }
  }
];

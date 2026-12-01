const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettier = require('eslint-config-prettier/flat');

module.exports = defineConfig([
  expoConfig,
  prettier,
  {
    ignores: [
      'dist/*',
      'dist-e2e/*',
      '.expo/*',
      'coverage/*',
      'playwright-report/*',
      'test-results/*',
      'reports/*',
      '.stryker-tmp/*',
      'node_modules/*',
    ],
  },
]);

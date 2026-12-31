import evstEslintPlugin from '@everestsystems/eslint-plugin';
export default [
  {
    ignores: [
      '**/node_modules',
      '.everest/**',
      '**/*.d.ts',
      '**/__tests__/**/*.upgrade.ts',
      '**/test-env',
      'fuse/src/rep/*/types/',
      '**/*.evertest.ts',
      '**/defaultUIModels.uimodel.json',
    ],
  },
  {
    languageOptions: {
      parserOptions: {
        ecmaVersion: 2022,
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  ...evstEslintPlugin.configs.flatExternalRecommended,
];

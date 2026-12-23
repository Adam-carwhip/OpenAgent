import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'dist-server/**/*',
      'release/**/*',
      'node_modules/**/*',
      'src/**/*',
      'electron/**/*',
      'server.ts',
      'vite.config.ts',
      '*.ts',
      '*.js',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];

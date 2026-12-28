import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'functions/**/*', 'android/**/*', 'exports/**/*', 'backups/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];

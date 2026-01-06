/**
 * Jest E2E 测试配置
 * 运行: pnpm --filter @roomkit/gateway test:e2e
 */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: 'test/e2e/.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': [
      'ts-jest',
      {
        tsconfig: 'tsconfig.test.json',
      },
    ],
  },
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@roomkit/shared$': '<rootDir>/../shared/src',
    '^@roomkit/shared/(.*)$': '<rootDir>/../shared/src/$1',
  },
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
  roots: ['<rootDir>/test/e2e'],
  testTimeout: 30000,  // E2E测试可能需要更长时间
  verbose: true,
};

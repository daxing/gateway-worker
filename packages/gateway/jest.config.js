module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '(test|src)/.*\\.spec\\.ts$',
  testPathIgnorePatterns: ['/node_modules/', '/e2e/'],  // 默认忽略e2e测试
  transformIgnorePatterns: ['/node_modules/(?!@roomkit/)'],
  transform: {
    '^.+\\.(t|j)s$': [
      'ts-jest',
      {
        tsconfig: 'tsconfig.test.json',
      },
    ],
  },
  collectCoverageFrom: ['src/**/*.(t|j)s', '!src/main.ts'],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@roomkit/core$': '<rootDir>/../core/src',
    '^@roomkit/core/(.*)$': '<rootDir>/../core/src/$1',
    '^@roomkit/shared$': '<rootDir>/../shared/src',
    '^@roomkit/shared/(.*)$': '<rootDir>/../shared/src/$1',
  },
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
  roots: ['<rootDir>/src', '<rootDir>/test'],
};

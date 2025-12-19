/// <reference types="jest" />
/**
 * Jest 测试环境设置
 */

// 设置测试超时时间
jest.setTimeout(10000);

// 模拟环境变量
process.env.NODE_ENV = 'test';
process.env.GATEWAY_ID = 'gateway-test';
process.env.REDIS_HOST = 'localhost';
process.env.REDIS_PORT = '16379';

// 全局清理
afterAll(async () => {
  // 确保所有异步操作完成
  await new Promise((resolve) => setTimeout(resolve, 100));
});

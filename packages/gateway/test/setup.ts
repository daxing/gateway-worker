/// <reference types="jest" />
import * as dotenv from 'dotenv';
import * as path from 'path';

/**
 * Jest 测试环境设置
 */

// 加载根目录的 .env 文件
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

// 设置测试超时时间
jest.setTimeout(10000);

// 模拟环境变量（优先使用已有的环境变量）
process.env.NODE_ENV = 'test';
process.env.GATEWAY_ID = process.env.GATEWAY_ID || 'gateway-test';
process.env.REDIS_HOST = process.env.REDIS_HOST || 'localhost';
process.env.REDIS_PORT = process.env.REDIS_PORT || '6379';

// 全局清理
afterAll(async () => {
  // 确保所有异步操作完成
  await new Promise((resolve) => setTimeout(resolve, 100));
});

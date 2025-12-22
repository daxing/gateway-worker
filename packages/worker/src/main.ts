import { config } from 'dotenv';
import { resolve } from 'path';

// 加载根目录的 .env 文件（优先使用 process.cwd()，兼容开发和生产环境）
// 开发时从 packages/worker 运行，路径是 ../../.env
// 生产时从项目根目录运行，路径是 .env
const envPaths = [
  resolve(process.cwd(), '.env'),           // 从根目录运行
  resolve(process.cwd(), '../../.env'),     // 从 packages/worker 运行
  resolve(__dirname, '../../../.env'),      // 编译后相对路径
  resolve(__dirname, '../../../../.env'),   // 编译后备用路径
];

for (const envPath of envPaths) {
  const result = config({ path: envPath });
  if (!result.error) {
    console.log(`[Worker] Loaded env from: ${envPath}`);
    break;
  }
}

import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';
import { ConfigService } from './config/config.service';

async function bootstrap() {
  // 创建 HTTP 应用（用于 Admin API）
  const app = await NestFactory.create(WorkerModule.forRoot());

  const configService = app.get(ConfigService);
  const adminPort = configService.adminPort;

  // 启动 HTTP Admin API
  await app.listen(adminPort);
  console.log(`[Worker] Started, id: ${configService.workerId}`);
  console.log(`[Worker] Admin API started on port ${adminPort}`);

  // 优雅关闭
  process.on('SIGINT', async () => {
    console.log('[Worker] Shutting down...');
    await app.close();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    console.log('[Worker] Shutting down...');
    await app.close();
    process.exit(0);
  });
}

bootstrap();

import { config } from 'dotenv';
import { resolve } from 'path';

// 加载根目录的 .env 文件
config({ path: resolve(__dirname, '../../../.env') });

import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';
import { ConfigService } from './config/config.service';

async function bootstrap() {
  // 创建 HTTP 应用（用于 Admin API）
  const app = await NestFactory.create(WorkerModule);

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

import { config } from 'dotenv';
import { resolve } from 'path';

// 加载根目录的 .env 文件
config({ path: resolve(__dirname, '../../../.env') });

import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';
import { ConfigService } from './config/config.service';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);

  const configService = app.get(ConfigService);
  console.log(`[Worker] Started, id: ${configService.workerId}`);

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

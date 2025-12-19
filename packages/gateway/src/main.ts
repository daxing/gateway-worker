import { config } from 'dotenv';
import { resolve } from 'path';

// 加载根目录的 .env 文件
config({ path: resolve(__dirname, '../../../.env') });

import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { GatewayModule } from './gateway.module';
import { ConfigService } from './config/config.service';

async function bootstrap() {
  // 创建主应用（WebSocket 服务）
  const app = await NestFactory.create(GatewayModule);

  // 使用 WS 适配器
  app.useWebSocketAdapter(new WsAdapter(app));

  const configService = app.get(ConfigService);
  const port = configService.port;
  const adminPort = configService.adminPort;

  // 启动主应用（WebSocket + HTTP Admin API）
  await app.listen(adminPort);
  console.log(`[Gateway] Admin API started on port ${adminPort}`);
  console.log(`[Gateway] WebSocket server started on port ${port}, id: ${configService.gatewayId}`);
}

bootstrap();

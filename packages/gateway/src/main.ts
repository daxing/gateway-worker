import { config } from 'dotenv';
import { resolve } from 'path';

// 加载根目录的 .env 文件（优先使用 process.cwd()，兼容开发和生产环境）
// 开发时从 packages/gateway 运行，路径是 ../../.env
// 生产时从项目根目录运行，路径是 .env
const envPaths = [
  resolve(process.cwd(), '.env'),           // 从根目录运行
  resolve(process.cwd(), '../../.env'),     // 从 packages/gateway 运行
  resolve(__dirname, '../../../.env'),      // 编译后相对路径
  resolve(__dirname, '../../../../.env'),   // 编译后备用路径
];

for (const envPath of envPaths) {
  const result = config({ path: envPath });
  if (!result.error) {
    console.log(`[Gateway] Loaded env from: ${envPath}`);
    break;
  }
}

import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { GatewayModule } from './gateway.module';
import { ConfigService } from './config/config.service';
import { GracefulShutdownService } from './lifecycle/graceful-shutdown.service';

async function bootstrap() {
  // 获取WebSocket端口配置
  const wsPort = parseInt(process.env.GW_GATEWAY_PORT || '18080', 10);
  
  // 创建主应用（WebSocket 服务）
  const app = await NestFactory.create(GatewayModule.forRoot({ wsPort }));

  // 使用 WS 适配器
  app.useWebSocketAdapter(new WsAdapter(app));

  const configService = app.get(ConfigService);
  const shutdownService = app.get(GracefulShutdownService);
  const port = configService.port;
  const adminPort = configService.adminPort;

  // 启动主应用（WebSocket + HTTP Admin API）
  await app.listen(adminPort);
  console.log(`[Gateway] Admin API started on port ${adminPort}`);
  console.log(`[Gateway] WebSocket server started on port ${port}, id: ${configService.gatewayId}`);
  
  // 优雅关闭
  process.on('SIGINT', async () => {
    console.log('[Gateway] Received SIGINT, starting graceful shutdown...');
    await shutdownService.startShutdown({ timeout: 60000 });
    await app.close();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    console.log('[Gateway] Received SIGTERM, starting graceful shutdown...');
    await shutdownService.startShutdown({ timeout: 60000 });
    await app.close();
    process.exit(0);
  });
}

bootstrap();

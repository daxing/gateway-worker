/**
 * @roomkit/gateway - Gateway Server for Gateway-Worker Framework
 * 
 * Creates a WebSocket gateway server that handles client connections
 * and routes messages to workers via Redis.
 * 
 * @example
 * ```typescript
 * import { createGateway } from '@roomkit/gateway';
 * 
 * const gateway = await createGateway({
 *   redis: 'redis://localhost:6379',
 *   ws: { port: 18080 },
 * });
 * 
 * await gateway.listen();
 * ```
 */

import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { GatewayModule } from './gateway.module';
import { ConfigService } from './config/config.service';
import { 
  GatewayConfig, 
  normalizeRedisConfig,
  DEFAULT_WS_CONFIG,
  DEFAULT_RATE_LIMIT_CONFIG,
  DEFAULT_ADMIN_CONFIG,
} from './config/gateway.config';
import { v4 as uuid } from 'uuid';

export interface GatewayInstance {
  /** Start the gateway server */
  listen(): Promise<void>;
  /** Stop the gateway server */
  close(): Promise<void>;
  /** Get gateway ID */
  readonly id: string;
  /** Get WebSocket port */
  readonly wsPort: number;
  /** Get Admin API port */
  readonly adminPort: number;
}

/**
 * Create a Gateway server instance
 */
export async function createGateway(config: GatewayConfig): Promise<GatewayInstance> {
  // Normalize configuration
  const gatewayId = config.id || `gateway-${uuid().slice(0, 8)}`;
  const redisConfig = normalizeRedisConfig(config.redis);
  const wsConfig = { ...DEFAULT_WS_CONFIG, ...config.ws, ...(config.port ? { port: config.port } : {}) };
  const rateLimitConfig = { ...DEFAULT_RATE_LIMIT_CONFIG, ...config.rateLimit };
  const adminConfig = { ...DEFAULT_ADMIN_CONFIG, ...config.admin };

  // 设置环境变量给其他服务使用（使用GW_前缀）
  process.env.GW_GATEWAY_ID = gatewayId;
  process.env.GW_REDIS_HOST = redisConfig.host || 'localhost';
  process.env.GW_REDIS_PORT = String(redisConfig.port || 6379);
  if (redisConfig.password) process.env.GW_REDIS_PASSWORD = redisConfig.password;
  process.env.GW_GATEWAY_PORT = String(wsConfig.port);
  process.env.GW_GATEWAY_ADMIN_PORT = String(adminConfig.port);
  process.env.GW_MAX_CONNECTIONS = String(wsConfig.maxConnections);
  process.env.GW_HEARTBEAT_INTERVAL = String(wsConfig.heartbeatInterval);
  process.env.GW_HEARTBEAT_TIMEOUT = String(wsConfig.heartbeatTimeout);
  process.env.GW_CONNECTION_RATE_LIMIT = String(rateLimitConfig.connections);
  process.env.GW_MESSAGE_RATE_LIMIT = String(rateLimitConfig.messages);
  process.env.GW_MESSAGE_BURST_LIMIT = String(rateLimitConfig.burst);
  process.env.GW_GLOBAL_MESSAGE_RATE_LIMIT = String(rateLimitConfig.global);

  // Create NestJS application with dynamic port configuration
  const app = await NestFactory.create(GatewayModule.forRoot({ wsPort: wsConfig.port }), {
    logger: ['error', 'warn', 'log'],
  });
  
  // 创建WebSocket适配器
  const wsAdapter = new WsAdapter(app);
  app.useWebSocketAdapter(wsAdapter);

  const configService = app.get(ConfigService);

  return {
    id: gatewayId,
    wsPort: wsConfig.port,
    adminPort: adminConfig.port,

    async listen(): Promise<void> {
      if (adminConfig.enabled) {
        await app.listen(adminConfig.port);
        console.log(`[Gateway] Admin API started on port ${adminConfig.port}`);
      }
      console.log(`[Gateway] WebSocket server started on port ${wsConfig.port}, id: ${gatewayId}`);
    },

    async close(): Promise<void> {
      await app.close();
      console.log(`[Gateway] Server stopped`);
    },
  };
}

// Re-export types and utilities
export * from './config/gateway.config';
export { GatewayModule } from './gateway.module';

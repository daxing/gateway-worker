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

  // 构建 ConfigService 的配置对象
  const gatewayConfigOptions = {
    gatewayId,
    port: wsConfig.port,
    adminPort: adminConfig.port,
    redisHost: redisConfig.host || 'localhost',
    redisPort: redisConfig.port || 6379,
    redisPassword: redisConfig.password,
    heartbeatInterval: wsConfig.heartbeatInterval,
    heartbeatTimeout: wsConfig.heartbeatTimeout,
    maxConnections: wsConfig.maxConnections,
    idleConnectionTimeout: wsConfig.idleConnectionTimeout || 60000,
    connectionRateLimit: rateLimitConfig.connections,
    messageRateLimitPerConnection: rateLimitConfig.messages,
    messageBurstLimit: rateLimitConfig.burst,
    globalMessageRateLimit: rateLimitConfig.global,
  };

  // Create NestJS application with dynamic port configuration
  const app = await NestFactory.create(
    GatewayModule.forRoot({ 
      wsPort: wsConfig.port,
      config: gatewayConfigOptions 
    }), 
    {
      logger: ['error', 'warn', 'log'],
    }
  );
  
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

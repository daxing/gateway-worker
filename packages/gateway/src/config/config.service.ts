import { Injectable } from '@nestjs/common';
import { v4 as uuid } from 'uuid';

export interface GatewayConfigOptions {
  gatewayId: string;
  port: number;
  adminPort: number;
  redisHost: string;
  redisPort: number;
  redisPassword?: string;
  heartbeatInterval: number;
  heartbeatTimeout: number;
  maxConnections: number;
  idleConnectionTimeout: number;
  connectionRateLimit: number;
  messageRateLimitPerConnection: number;
  messageBurstLimit: number;
  globalMessageRateLimit: number;
}

@Injectable()
export class ConfigService {
  readonly gatewayId: string;
  readonly port: number;
  readonly adminPort: number;
  readonly redisHost: string;
  readonly redisPort: number;
  readonly redisPassword?: string;
  readonly heartbeatInterval: number;
  readonly heartbeatTimeout: number;
  readonly maxConnections: number;
  
  /** 空闲连接超时（认证后未加入房间的超时时间，默认60秒） */
  readonly idleConnectionTimeout: number;

  // 限流配置
  readonly connectionRateLimit: number;
  readonly messageRateLimitPerConnection: number;
  readonly messageBurstLimit: number;
  readonly globalMessageRateLimit: number;

  constructor(config?: Partial<GatewayConfigOptions>) {
    // 优先使用传入的配置，其次使用环境变量（仅支持 REDIS_* 用于基础设施）
    this.gatewayId = config?.gatewayId || process.env.GATEWAY_ID || `gateway-${uuid().substring(0, 8)}`;
    this.port = config?.port || parseInt(process.env.GATEWAY_PORT || '27100', 10);
    this.adminPort = config?.adminPort || parseInt(process.env.GATEWAY_ADMIN_PORT || '27200', 10);
    this.redisHost = config?.redisHost || process.env.REDIS_HOST || 'localhost';
    this.redisPort = config?.redisPort || parseInt(process.env.REDIS_PORT || '6379', 10);
    this.redisPassword = config?.redisPassword || process.env.REDIS_PASSWORD;
    this.heartbeatInterval = config?.heartbeatInterval || parseInt(process.env.HEARTBEAT_INTERVAL || '30000', 10);
    this.heartbeatTimeout = config?.heartbeatTimeout || parseInt(process.env.HEARTBEAT_TIMEOUT || '90000', 10);
    this.maxConnections = config?.maxConnections || parseInt(process.env.MAX_CONNECTIONS || '10000', 10);
    this.idleConnectionTimeout = config?.idleConnectionTimeout || parseInt(process.env.IDLE_CONNECTION_TIMEOUT || '60000', 10);

    // 限流配置
    this.connectionRateLimit = config?.connectionRateLimit || parseInt(process.env.CONNECTION_RATE_LIMIT || '100', 10);
    this.messageRateLimitPerConnection = config?.messageRateLimitPerConnection || parseInt(process.env.MESSAGE_RATE_LIMIT || '50', 10);
    this.messageBurstLimit = config?.messageBurstLimit || parseInt(process.env.MESSAGE_BURST_LIMIT || '100', 10);
    this.globalMessageRateLimit = config?.globalMessageRateLimit || parseInt(process.env.GLOBAL_MESSAGE_RATE_LIMIT || '50000', 10);
  }
}

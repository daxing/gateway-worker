import { Injectable } from '@nestjs/common';
import { v4 as uuid } from 'uuid';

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

  constructor() {
    this.gatewayId = process.env.GW_GATEWAY_ID || `gateway-${uuid().substring(0, 8)}`;
    this.port = parseInt(process.env.GW_GATEWAY_PORT || '27100', 10);
    this.adminPort = parseInt(process.env.GW_GATEWAY_ADMIN_PORT || '27200', 10);
    this.redisHost = process.env.GW_REDIS_HOST || 'localhost';
    this.redisPort = parseInt(process.env.GW_REDIS_PORT || '6379', 10);
    this.redisPassword = process.env.GW_REDIS_PASSWORD;
    this.heartbeatInterval = parseInt(process.env.GW_HEARTBEAT_INTERVAL || '30000', 10);
    this.heartbeatTimeout = parseInt(process.env.GW_HEARTBEAT_TIMEOUT || '90000', 10);
    this.maxConnections = parseInt(process.env.GW_MAX_CONNECTIONS || '10000', 10);
    this.idleConnectionTimeout = parseInt(process.env.GW_IDLE_CONNECTION_TIMEOUT || '60000', 10);

    // 限流配置
    this.connectionRateLimit = parseInt(process.env.GW_CONNECTION_RATE_LIMIT || '100', 10);
    this.messageRateLimitPerConnection = parseInt(process.env.GW_MESSAGE_RATE_LIMIT || '50', 10);
    this.messageBurstLimit = parseInt(process.env.GW_MESSAGE_BURST_LIMIT || '100', 10);
    this.globalMessageRateLimit = parseInt(process.env.GW_GLOBAL_MESSAGE_RATE_LIMIT || '50000', 10);
  }
}

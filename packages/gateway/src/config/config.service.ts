import { Injectable } from '@nestjs/common';
import { v4 as uuid } from 'uuid';

@Injectable()
export class ConfigService {
  readonly gatewayId: string;
  readonly port: number;
  readonly redisHost: string;
  readonly redisPort: number;
  readonly redisPassword?: string;
  readonly heartbeatInterval: number;
  readonly heartbeatTimeout: number;
  readonly maxConnections: number;

  constructor() {
    this.gatewayId = process.env.GATEWAY_ID || `gateway-${uuid().substring(0, 8)}`;
    this.port = parseInt(process.env.GATEWAY_PORT || '18080', 10);
    this.redisHost = process.env.REDIS_HOST || 'localhost';
    this.redisPort = parseInt(process.env.REDIS_PORT || '16379', 10);
    this.redisPassword = process.env.REDIS_PASSWORD;
    this.heartbeatInterval = parseInt(process.env.HEARTBEAT_INTERVAL || '30000', 10);
    this.heartbeatTimeout = parseInt(process.env.HEARTBEAT_TIMEOUT || '90000', 10);
    this.maxConnections = parseInt(process.env.MAX_CONNECTIONS || '10000', 10);
  }
}

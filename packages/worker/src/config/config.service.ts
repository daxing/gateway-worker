import { Injectable } from '@nestjs/common';
import { v4 as uuid } from 'uuid';

@Injectable()
export class ConfigService {
  readonly workerId: string;
  readonly adminPort: number;
  readonly redisHost: string;
  readonly redisPort: number;
  readonly redisPassword?: string;
  readonly maxRooms: number;

  // 熔断器配置
  readonly circuitFailureThreshold: number;
  readonly circuitSuccessThreshold: number;
  readonly circuitOpenTimeout: number;
  readonly maxPendingRequests: number;

  // 持久化配置
  readonly persistenceEnabled: boolean;
  readonly snapshotInterval: number;
  readonly eventFlushInterval: number;
  readonly snapshotTTL: number;
  readonly eventTTL: number;

  constructor() {
    this.workerId = process.env.GW_WORKER_ID || `worker-${uuid().substring(0, 8)}`;
    this.adminPort = parseInt(process.env.GW_WORKER_ADMIN_PORT || '28200', 10);
    this.redisHost = process.env.GW_REDIS_HOST || 'localhost';
    this.redisPort = parseInt(process.env.GW_REDIS_PORT || '6379', 10);
    this.redisPassword = process.env.GW_REDIS_PASSWORD;
    this.maxRooms = parseInt(process.env.GW_MAX_ROOMS || '500', 10);

    // 熔断器配置
    this.circuitFailureThreshold = parseInt(process.env.GW_CIRCUIT_FAILURE_THRESHOLD || '10', 10);
    this.circuitSuccessThreshold = parseInt(process.env.GW_CIRCUIT_SUCCESS_THRESHOLD || '5', 10);
    this.circuitOpenTimeout = parseInt(process.env.GW_CIRCUIT_OPEN_TIMEOUT || '30000', 10);
    this.maxPendingRequests = parseInt(process.env.GW_MAX_PENDING_REQUESTS || '1000', 10);

    // 持久化配置
    this.persistenceEnabled = process.env.GW_PERSISTENCE_ENABLED !== 'false'; // 默认开启
    this.snapshotInterval = parseInt(process.env.GW_SNAPSHOT_INTERVAL || '10000', 10); // 10秒
    this.eventFlushInterval = parseInt(process.env.GW_EVENT_FLUSH_INTERVAL || '1000', 10); // 1秒
    this.snapshotTTL = parseInt(process.env.GW_SNAPSHOT_TTL || '3600', 10); // 1小时
    this.eventTTL = parseInt(process.env.GW_EVENT_TTL || '3600', 10); // 1小时
  }
}

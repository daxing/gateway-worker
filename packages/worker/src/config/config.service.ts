import { Injectable } from '@nestjs/common';
import { v4 as uuid } from 'uuid';

export interface WorkerConfigOptions {
  workerId: string;
  adminPort: number;
  redisHost: string;
  redisPort: number;
  redisPassword?: string;
  maxRooms: number;
  circuitFailureThreshold: number;
  circuitSuccessThreshold: number;
  circuitOpenTimeout: number;
  maxPendingRequests: number;
  persistenceEnabled: boolean;
  snapshotInterval: number;
  eventFlushInterval: number;
  snapshotTTL: number;
  eventTTL: number;
}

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

  constructor(config?: Partial<WorkerConfigOptions>) {
    // 优先使用传入的配置，其次使用环境变量（仅支持 REDIS_* 用于基础设施）
    this.workerId = config?.workerId || process.env.WORKER_ID || `worker-${uuid().substring(0, 8)}`;
    this.adminPort = config?.adminPort || parseInt(process.env.WORKER_ADMIN_PORT || '28200', 10);
    this.redisHost = config?.redisHost || process.env.REDIS_HOST || 'localhost';
    this.redisPort = config?.redisPort || parseInt(process.env.REDIS_PORT || '6379', 10);
    this.redisPassword = config?.redisPassword || process.env.REDIS_PASSWORD;
    this.maxRooms = config?.maxRooms || parseInt(process.env.MAX_ROOMS || '500', 10);

    // 熔断器配置
    this.circuitFailureThreshold = config?.circuitFailureThreshold || parseInt(process.env.CIRCUIT_FAILURE_THRESHOLD || '10', 10);
    this.circuitSuccessThreshold = config?.circuitSuccessThreshold || parseInt(process.env.CIRCUIT_SUCCESS_THRESHOLD || '5', 10);
    this.circuitOpenTimeout = config?.circuitOpenTimeout || parseInt(process.env.CIRCUIT_OPEN_TIMEOUT || '30000', 10);
    this.maxPendingRequests = config?.maxPendingRequests || parseInt(process.env.MAX_PENDING_REQUESTS || '1000', 10);

    // 持久化配置（默认禁用）
    this.persistenceEnabled = config?.persistenceEnabled ?? (process.env.PERSISTENCE_ENABLED === 'true');
    this.snapshotInterval = config?.snapshotInterval || parseInt(process.env.SNAPSHOT_INTERVAL || '10000', 10);
    this.eventFlushInterval = config?.eventFlushInterval || parseInt(process.env.EVENT_FLUSH_INTERVAL || '1000', 10);
    this.snapshotTTL = config?.snapshotTTL || parseInt(process.env.SNAPSHOT_TTL || '3600', 10);
    this.eventTTL = config?.eventTTL || parseInt(process.env.EVENT_TTL || '3600', 10);
  }
}

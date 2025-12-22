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
  }
}

import { Injectable } from '@nestjs/common';
import { v4 as uuid } from 'uuid';

@Injectable()
export class ConfigService {
  readonly workerId: string;
  readonly redisHost: string;
  readonly redisPort: number;
  readonly redisPassword?: string;
  readonly gameTypes: string[];
  readonly maxRooms: number;

  constructor() {
    this.workerId = process.env.WORKER_ID || `worker-${uuid().substring(0, 8)}`;
    this.redisHost = process.env.REDIS_HOST || 'localhost';
    this.redisPort = parseInt(process.env.REDIS_PORT || '16379', 10);
    this.redisPassword = process.env.REDIS_PASSWORD;
    this.gameTypes = (process.env.GAME_TYPES || 'default').split(',');
    this.maxRooms = parseInt(process.env.MAX_ROOMS || '500', 10);
  }
}

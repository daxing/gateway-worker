/**
 * @roomkit/worker - Worker Server for Gateway-Worker Framework
 * 
 * Creates a game logic worker that handles room management
 * and game state, communicating with gateways via Redis.
 * 
 * @example
 * ```typescript
 * import { createWorker, GameRoom } from '@roomkit/worker';
 * 
 * class PokerRoom extends GameRoom {
 *   onCreate(options) { }
 *   onJoin(client, options) { }
 *   onMessage(client, msgId, payload) { }
 *   onLeave(client, reason) { }
 *   onDispose() { }
 * }
 * 
 * const worker = await createWorker({
 *   redis: 'redis://localhost:6379',
 *   rooms: { 'poker': PokerRoom },
 * });
 * 
 * await worker.listen();
 * ```
 */

import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';
import { RoomManagerService } from './room/room-manager.service';
import { 
  WorkerConfig, 
  normalizeRedisConfig,
  DEFAULT_CIRCUIT_BREAKER_CONFIG,
  DEFAULT_ADMIN_CONFIG,
} from './config/worker.config';
import { v4 as uuid } from 'uuid';

export interface WorkerInstance {
  /** Start the worker server */
  listen(): Promise<void>;
  /** Stop the worker server */
  close(): Promise<void>;
  /** Get worker ID */
  readonly id: string;
  /** Get Admin API port */
  readonly adminPort: number;
  /** Get registered game types */
  readonly gameTypes: string[];
}

/**
 * Create a Worker server instance
 */
export async function createWorker(config: WorkerConfig): Promise<WorkerInstance> {
  // Normalize configuration
  const workerId = config.id || `worker-${uuid().slice(0, 8)}`;
  const redisConfig = normalizeRedisConfig(config.redis);
  const circuitBreakerConfig = { ...DEFAULT_CIRCUIT_BREAKER_CONFIG, ...config.circuitBreaker };
  const adminConfig = { ...DEFAULT_ADMIN_CONFIG, ...config.admin };

  // Set environment variables for the module
  // 使用 GW_ 前缀，与 ConfigService 保持一致
  process.env.GW_WORKER_ID = workerId;
  process.env.GW_REDIS_HOST = redisConfig.host || 'localhost';
  process.env.GW_REDIS_PORT = String(redisConfig.port || 6379);
  if (redisConfig.password) process.env.GW_REDIS_PASSWORD = redisConfig.password;
  process.env.GW_WORKER_ADMIN_PORT = String(adminConfig.port);
  process.env.GW_CIRCUIT_FAILURE_THRESHOLD = String(circuitBreakerConfig.failureThreshold);
  process.env.GW_CIRCUIT_SUCCESS_THRESHOLD = String(circuitBreakerConfig.successThreshold);
  process.env.GW_CIRCUIT_OPEN_TIMEOUT = String(circuitBreakerConfig.openTimeout);

  // Create NestJS application with custom auth handler
  const app = await NestFactory.create(WorkerModule.forRoot(config.auth), {
    logger: ['error', 'warn', 'log', 'debug'],
  });

  // Register custom room types
  const roomManager = app.get(RoomManagerService);
  if (config.rooms) {
    for (const [gameType, RoomClass] of Object.entries(config.rooms)) {
      roomManager.registerRoomType(gameType, RoomClass);
    }
  }

  const registeredTypes = roomManager.getRegisteredGameTypes();

  return {
    id: workerId,
    adminPort: adminConfig.port,
    gameTypes: registeredTypes,

    async listen(): Promise<void> {
      if (adminConfig.enabled) {
        await app.listen(adminConfig.port);
        console.log(`[Worker] Admin API started on port ${adminConfig.port}`);
      }
      console.log(`[Worker] Started, id: ${workerId}`);
      console.log(`[Worker] Registered game types: ${registeredTypes.join(', ')}`);
    },

    async close(): Promise<void> {
      await app.close();
      console.log(`[Worker] Server stopped`);
    },
  };
}

// Re-export core classes for user extension
export { GameRoom } from './room/game-room';
export { ClientProxy } from './room/client-proxy';
export * from './config/worker.config';
export { WorkerModule } from './worker.module';

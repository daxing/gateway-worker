/**
 * 房间迁移服务
 * 
 * 功能：
 * 1. 主动迁移：Worker 主动将房间迁移到另一个 Worker
 * 2. 被动接管：Worker 故障时，其他 Worker 接管孤儿房间
 * 3. 迁移协调：确保迁移过程中的数据一致性
 * 4. 路由更新：通知 Gateway 更新房间路由
 * 
 * 设计：
 * - 迁移过程：暂停房间 → 保存快照 → 通知 Gateway → 新 Worker 加载 → 确认完成
 * - 容错机制：超时重试、回滚、失败通知
 */

import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service.js';
import { ConfigService } from '../config/config.service.js';
import { RoomPersistenceService } from '../room/room-persistence.service.js';
import { RedisChannels } from '@roomkit/core';

// 使用 TYPE import 避免循环依赖
import type { RoomManagerService } from '../room/room-manager.service.js';

export interface MigrationRequest {
  roomId: string;
  sourceWorkerId: string;
  targetWorkerId: string;
  reason: 'manual' | 'load-balance' | 'shutdown';
  timestamp: number;
}

export interface MigrationResult {
  success: boolean;
  roomId: string;
  sourceWorkerId: string;
  targetWorkerId?: string;
  error?: string;
  duration: number;
}

export interface TakeoverRequest {
  roomId: string;
  originalWorkerId: string;
  reason: 'worker-failed' | 'timeout';
  timestamp: number;
}

@Injectable()
export class RoomMigrationService {
  private readonly logger = new Logger(RoomMigrationService.name);

  // 正在迁移的房间
  private migratingRooms = new Set<string>();

  // 迁移超时（默认 30 秒）
  private readonly MIGRATION_TIMEOUT = 30000;

  constructor(
    private readonly redis: RedisService,
    private readonly config: ConfigService,
    private readonly persistence: RoomPersistenceService,
  ) {}

  /**
   * 设置 RoomManager（避免循环依赖）
   */
  setRoomManager(roomManager: RoomManagerService): void {
    this.roomManager = roomManager;
  }

  private roomManager: RoomManagerService | null = null;

  /**
   * 初始化迁移服务
   */
  async initialize(): Promise<void> {
    // 订阅迁移请求频道
    await this.redis.subscribe(
      RedisChannels.migrationRequest(this.config.workerId),
      (message: string) => {
        const request = JSON.parse(message) as MigrationRequest;
        this.handleMigrationRequest(request);
      },
    );

    // 订阅接管请求频道（广播到所有 Worker）
    await this.redis.subscribe(
      RedisChannels.takeoverRequest(),
      (message: string) => {
        const request = JSON.parse(message) as TakeoverRequest;
        this.handleTakeoverRequest(request);
      },
    );

    this.logger.log('Migration service initialized');
  }

  /**
   * 主动迁移房间到指定 Worker
   */
  async migrateRoom(
    roomId: string,
    targetWorkerId: string,
    reason: 'manual' | 'load-balance' | 'shutdown' = 'manual',
  ): Promise<MigrationResult> {
    const startTime = Date.now();
    
    if (this.migratingRooms.has(roomId)) {
      return {
        success: false,
        roomId,
        sourceWorkerId: this.config.workerId,
        error: 'Migration already in progress',
        duration: 0,
      };
    }

    this.migratingRooms.add(roomId);
    this.logger.log(`Starting migration for room ${roomId} to ${targetWorkerId}`);

    try {
      // 1. 保存最终快照
      await this.persistence.saveSnapshot(roomId);
      await this.persistence.flushEvents(roomId);

      // 2. 发送迁移请求到目标 Worker
      const request: MigrationRequest = {
        roomId,
        sourceWorkerId: this.config.workerId,
        targetWorkerId,
        reason,
        timestamp: Date.now(),
      };

      await this.redis.publish(
        RedisChannels.migrationRequest(targetWorkerId),
        request,
      );

      // 3. 等待确认（通过 Redis 状态检查）
      const confirmed = await this.waitForMigrationConfirmation(
        roomId,
        targetWorkerId,
      );

      if (!confirmed) {
        throw new Error('Migration confirmation timeout');
      }

      // 4. 通知 Gateway 更新路由
      await this.notifyGatewayRouteChange(roomId, targetWorkerId);

      const duration = Date.now() - startTime;
      this.logger.log(
        `Migration completed for room ${roomId} in ${duration}ms`,
      );

      return {
        success: true,
        roomId,
        sourceWorkerId: this.config.workerId,
        targetWorkerId,
        duration,
      };
    } catch (error) {
      const err = error as Error;
      this.logger.error(
        `Migration failed for room ${roomId}: ${err.message}`,
      );

      return {
        success: false,
        roomId,
        sourceWorkerId: this.config.workerId,
        targetWorkerId,
        error: err.message,
        duration: Date.now() - startTime,
      };
    } finally {
      this.migratingRooms.delete(roomId);
    }
  }

  /**
   * 处理迁移请求（作为目标 Worker）
   */
  private async handleMigrationRequest(request: MigrationRequest): Promise<void> {
    this.logger.log(
      `Received migration request for room ${request.roomId} from ${request.sourceWorkerId}`,
    );

    try {
      // 1. 从持久化恢复房间
      const snapshot = await this.persistence.recoverRoom(request.roomId);
      if (!snapshot) {
        throw new Error('Failed to recover room from persistence');
      }

      // 2. 重建房间（需要 RoomManager 支持，这里先标记）
      if (!this.roomManager) {
        throw new Error('RoomManager not set');
      }
      await this.roomManager.restoreRoom(snapshot);

      // 3. 更新 Redis 中的房间所有权
      await this.redis.client.hset(
        `gw:room:${request.roomId}:worker`,
        {
          workerId: this.config.workerId,
          migratedFrom: request.sourceWorkerId,
          migratedAt: Date.now().toString(),
        },
      );

      // 4. 发布确认消息
      await this.redis.publish(
        RedisChannels.migrationConfirm(request.roomId),
        {
          roomId: request.roomId,
          targetWorkerId: this.config.workerId,
          success: true,
          timestamp: Date.now(),
        },
      );

      this.logger.log(`Successfully migrated room ${request.roomId}`);
    } catch (error) {
      const err = error as Error;
      this.logger.error(
        `Failed to handle migration request for room ${request.roomId}: ${err.message}`,
      );

      // 发布失败消息
      await this.redis.publish(
        RedisChannels.migrationConfirm(request.roomId),
        {
          roomId: request.roomId,
          targetWorkerId: this.config.workerId,
          success: false,
          error: err.message,
          timestamp: Date.now(),
        },
      );
    }
  }

  /**
   * 处理接管请求（孤儿房间）
   */
  private async handleTakeoverRequest(request: TakeoverRequest): Promise<void> {
    this.logger.log(
      `Received takeover request for room ${request.roomId} (original worker: ${request.originalWorkerId})`,
    );

    // 简单策略：第一个响应的 Worker 接管
    // 生产环境应该有更复杂的选择算法（负载、地理位置等）

    try {
      // 1. 尝试获取接管锁
      const lockKey = `gw:room:${request.roomId}:takeover-lock`;
      const acquired = await this.redis.client.set(
        lockKey,
        this.config.workerId,
        'EX',
        60, // 60秒过期
        'NX',
      );

      if (!acquired) {
        this.logger.debug(
          `Another worker is taking over room ${request.roomId}`,
        );
        return;
      }

      // 2. 从持久化恢复房间
      const snapshot = await this.persistence.recoverRoom(request.roomId);
      if (!snapshot) {
        this.logger.warn(
          `No snapshot found for room ${request.roomId}, cannot takeover`,
        );
        await this.redis.client.del(lockKey);
        return;
      }

      // 3. 重建房间
      if (!this.roomManager) {
        this.logger.warn('RoomManager not set, cannot takeover');
        await this.redis.client.del(lockKey);
        return;
      }
      await this.roomManager.restoreRoom(snapshot);

      // 4. 更新所有权
      await this.redis.client.hset(
        `gw:room:${request.roomId}:worker`,
        {
          workerId: this.config.workerId,
          takenOverFrom: request.originalWorkerId,
          takenOverAt: Date.now().toString(),
        },
      );

      // 5. 通知 Gateway
      await this.notifyGatewayRouteChange(request.roomId, this.config.workerId);

      this.logger.log(
        `Successfully took over room ${request.roomId} from ${request.originalWorkerId}`,
      );
    } catch (error) {
      const err = error as Error;
      this.logger.error(
        `Failed to takeover room ${request.roomId}: ${err.message}`,
      );
    }
  }

  /**
   * 等待迁移确认
   */
  private async waitForMigrationConfirmation(
    roomId: string,
    targetWorkerId: string,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const channel = RedisChannels.migrationConfirm(roomId);
      let confirmed = false;

      const handler = (message: any) => {
        if (message.targetWorkerId === targetWorkerId) {
          confirmed = message.success;
          cleanup();
          resolve(confirmed);
        }
      };

      const cleanup = () => {
        // Redis 订阅没有 unsubscribe 方法，需要手动实现
        // 这里简单处理，生产环境可以使用更复杂的订阅管理
        clearTimeout(timeoutHandle);
      };

      const timeoutHandle = setTimeout(() => {
        if (!confirmed) {
          cleanup();
          resolve(false);
        }
      }, this.MIGRATION_TIMEOUT);

      this.redis.subscribe(channel, handler);
    });
  }

  /**
   * 通知 Gateway 更新路由
   */
  private async notifyGatewayRouteChange(
    roomId: string,
    newWorkerId: string,
  ): Promise<void> {
    await this.redis.publish(RedisChannels.routeUpdate(), {
      type: 'room-migrated',
      roomId,
      oldWorkerId: this.config.workerId,
      newWorkerId,
      timestamp: Date.now(),
    });
  }

  /**
   * 请求其他 Worker 接管孤儿房间
   */
  async requestTakeover(
    roomId: string,
    originalWorkerId: string,
    reason: 'worker-failed' | 'timeout' = 'worker-failed',
  ): Promise<void> {
    const request: TakeoverRequest = {
      roomId,
      originalWorkerId,
      reason,
      timestamp: Date.now(),
    };

    await this.redis.publish(RedisChannels.takeoverRequest(), request);
    this.logger.log(`Requested takeover for room ${roomId}`);
  }

  /**
   * 获取迁移统计
   */
  getStats(): {
    migratingRooms: number;
    activeRooms: string[];
  } {
    return {
      migratingRooms: this.migratingRooms.size,
      activeRooms: Array.from(this.migratingRooms),
    };
  }

  /**
   * 模块销毁时清理
   */
  async onModuleDestroy(): Promise<void> {
    this.logger.log('Shutting down migration service...');
    this.migratingRooms.clear();
  }
}

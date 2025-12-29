/**
 * Worker优雅关闭服务
 * 
 * 功能：
 * 1. 标记节点为draining状态
 * 2. 等待现有房间处理完成
 * 3. 保存房间快照
 * 4. 清理资源
 */

import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { RedisService } from '../redis/redis.service.js';
import { RoomManagerService } from '../room/room-manager.service.js';
import { ConfigService } from '../config/config.service.js';

export interface GracefulShutdownOptions {
  /** 优雅关闭超时时间（毫秒） */
  timeout?: number;
  /** 是否保存房间快照 */
  saveSnapshots?: boolean;
  /** 是否强制关闭 */
  force?: boolean;
}

@Injectable()
export class GracefulShutdownService implements OnModuleDestroy {
  private readonly logger = new Logger(GracefulShutdownService.name);
  private isShuttingDown = false;
  private shutdownPromise?: Promise<void>;

  constructor(
    private readonly redis: RedisService,
    private readonly roomManager: RoomManagerService,
    private readonly config: ConfigService,
  ) {}

  /**
   * 检查是否正在关闭
   */
  get isInShutdown(): boolean {
    return this.isShuttingDown;
  }

  /**
   * 开始优雅关闭流程
   */
  async startShutdown(options: GracefulShutdownOptions = {}): Promise<void> {
    if (this.isShuttingDown) {
      this.logger.warn('Shutdown already in progress');
      return this.shutdownPromise;
    }

    this.isShuttingDown = true;
    const {
      timeout = 60000,
      saveSnapshots = true,
      force = false,
    } = options;

    this.shutdownPromise = this._executeShutdown(timeout, saveSnapshots, force);
    return this.shutdownPromise;
  }

  /**
   * 执行关闭流程
   */
  private async _executeShutdown(
    timeout: number,
    saveSnapshots: boolean,
    force: boolean,
  ): Promise<void> {
    const workerId = this.config.workerId;
    this.logger.log(`Starting graceful shutdown for worker ${workerId}`);

    try {
      // 1. 标记为draining状态（不接受新房间）
      await this.setDrainingStatus();

      if (force) {
        // 强制关闭：直接保存并退出
        this.logger.warn('Force shutdown requested');
        if (saveSnapshots) {
          await this.saveAllRoomSnapshots();
        }
        await this.cleanup();
        return;
      }

      // 2. 等待现有房间结束（带超时）
      const roomsFinished = await this.waitForRoomsToFinish(timeout);

      if (!roomsFinished) {
        this.logger.warn(`Shutdown timeout after ${timeout}ms, ${this.roomManager.getRoomCount()} rooms remaining`);
      }

      // 3. 保存剩余房间快照
      if (saveSnapshots) {
        await this.saveAllRoomSnapshots();
      }

      // 4. 清理资源
      await this.cleanup();

      this.logger.log('Graceful shutdown completed');
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Error during graceful shutdown: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * 设置节点为draining状态
   */
  private async setDrainingStatus(): Promise<void> {
    const workerId = this.config.workerId;
    
    try {
      // 更新Worker状态为draining
      await this.redis.client.hset(
        `gw:worker:${workerId}`,
        'status',
        'draining',
      );
      await this.redis.client.hset(
        `gw:worker:${workerId}`,
        'drainingStartedAt',
        Date.now().toString(),
      );
      
      // 延长TTL，确保draining期间不会过期
      await this.redis.client.expire(`gw:worker:${workerId}`, 120);

      this.logger.log(`Worker ${workerId} marked as draining`);
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Failed to set draining status: ${err.message}`);
      throw error;
    }
  }

  /**
   * 等待所有房间结束
   */
  private async waitForRoomsToFinish(timeout: number): Promise<boolean> {
    const startTime = Date.now();
    const checkInterval = 1000; // 每秒检查一次

    while (this.roomManager.getRoomCount() > 0) {
      const elapsed = Date.now() - startTime;
      
      if (elapsed >= timeout) {
        return false; // 超时
      }

      const remainingRooms = this.roomManager.getRoomCount();
      this.logger.log(`Waiting for ${remainingRooms} rooms to finish... (${Math.floor(elapsed / 1000)}s elapsed)`);

      await this.sleep(checkInterval);
    }

    return true; // 所有房间已结束
  }

  /**
   * 保存所有房间快照
   */
  private async saveAllRoomSnapshots(): Promise<void> {
    const rooms = this.roomManager.getAllRooms();
    const roomCount = rooms.size;

    if (roomCount === 0) {
      this.logger.log('No rooms to save');
      return;
    }

    this.logger.log(`Saving snapshots for ${roomCount} rooms...`);

    const savePromises = Array.from(rooms.entries()).map(async ([roomId, room]) => {
      try {
        await this.saveRoomSnapshot(roomId);
      } catch (error) {
        const err = error as Error;
        this.logger.error(`Failed to save snapshot for room ${roomId}: ${err.message}`);
      }
    });

    await Promise.allSettled(savePromises);
    this.logger.log(`Saved snapshots for ${roomCount} rooms`);
  }

  /**
   * 保存单个房间快照
   */
  private async saveRoomSnapshot(roomId: string): Promise<void> {
    const room = this.roomManager.getRoom(roomId);
    if (!room) {
      return;
    }

    const snapshot = {
      roomId,
      state: JSON.stringify(room),
      timestamp: Date.now().toString(),
      workerId: this.config.workerId,
    };

    await this.redis.client.hset(`gw:room:${roomId}:snapshot`, snapshot);
    await this.redis.client.expire(`gw:room:${roomId}:snapshot`, 3600); // 1小时

    this.logger.debug(`Saved snapshot for room ${roomId}`);
  }

  /**
   * 清理资源
   */
  private async cleanup(): Promise<void> {
    const workerId = this.config.workerId;

    try {
      // 关闭所有房间
      const rooms = this.roomManager.getAllRooms();
      for (const [roomId, room] of rooms.entries()) {
        try {
          // TODO: 实现closeRoom方法
          this.logger.log(`Closing room ${roomId}`);
        } catch (error) {
          const err = error as Error;
          this.logger.error(`Error closing room ${roomId}: ${err.message}`);
        }
      }

      // 删除Worker注册信息
      await this.redis.client.del(`gw:worker:${workerId}`);

      this.logger.log('Cleanup completed');
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Error during cleanup: ${err.message}`);
    }
  }

  /**
   * 模块销毁时的钩子
   */
  async onModuleDestroy(): Promise<void> {
    if (!this.isShuttingDown) {
      await this.startShutdown({ timeout: 30000, saveSnapshots: true });
    }
  }

  /**
   * 工具：Sleep
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

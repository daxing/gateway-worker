/**
 * 房间持久化服务
 * 
 * 功能：
 * 1. 定期保存房间快照到Redis
 * 2. 记录增量状态变更事件
 * 3. 从Redis恢复房间状态
 * 4. 管理持久化任务生命周期
 * 
 * 设计：
 * - 快照：每10秒保存完整状态
 * - 事件：每1秒批量写入增量事件
 * - 恢复：快照 + 增量事件 = 完整状态
 */

import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service.js';
import { ConfigService } from '../config/config.service.js';

export interface StateChangeEvent {
  type: string;
  version: number;
  data: any;
  timestamp: number;
}

export interface RoomSnapshot {
  roomId: string;
  state: any;
  version: number;
  timestamp: number;
  workerId: string;
}

export interface PersistenceOptions {
  /** 快照间隔（毫秒） */
  snapshotInterval?: number;
  /** 事件批量写入间隔（毫秒） */
  eventFlushInterval?: number;
  /** 快照TTL（秒） */
  snapshotTTL?: number;
  /** 事件TTL（秒） */
  eventTTL?: number;
  /** 是否启用持久化 */
  enabled?: boolean;
}

interface PersistenceTask {
  snapshotTimer: NodeJS.Timeout;
  eventTimer: NodeJS.Timeout;
}

@Injectable()
export class RoomPersistenceService {
  private readonly logger = new Logger(RoomPersistenceService.name);

  // 默认配置
  private readonly DEFAULT_OPTIONS: Required<PersistenceOptions> = {
    snapshotInterval: 10000,      // 10秒
    eventFlushInterval: 1000,     // 1秒
    snapshotTTL: 3600,            // 1小时
    eventTTL: 3600,               // 1小时
    enabled: true,
  };

  private options: Required<PersistenceOptions>;

  // 事件缓冲区
  private eventBuffer = new Map<string, StateChangeEvent[]>();

  // 持久化任务
  private persistenceTasks = new Map<string, PersistenceTask>();

  // 房间状态获取函数（由外部注入）
  private roomStateGetters = new Map<string, () => any>();

  constructor(
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {
    // 从配置服务读取持久化选项
    this.options = {
      ...this.DEFAULT_OPTIONS,
      enabled: this.config.persistenceEnabled,
      snapshotInterval: this.config.snapshotInterval,
      eventFlushInterval: this.config.eventFlushInterval,
      snapshotTTL: this.config.snapshotTTL,
      eventTTL: this.config.eventTTL,
    };
  }

  /**
   * 配置持久化选项
   */
  configure(options: PersistenceOptions): void {
    this.options = { ...this.options, ...options };
    this.logger.log(`Persistence configured: ${JSON.stringify(this.options)}`);
  }

  /**
   * 启动房间持久化
   */
  async startPersistence(
    roomId: string,
    stateGetter: () => any,
  ): Promise<void> {
    if (!this.options.enabled) {
      this.logger.debug(`Persistence disabled, skipping room ${roomId}`);
      return;
    }

    if (this.persistenceTasks.has(roomId)) {
      this.logger.warn(`Persistence already started for room ${roomId}`);
      return;
    }

    this.logger.log(`Starting persistence for room ${roomId}`);

    // 保存状态获取函数
    this.roomStateGetters.set(roomId, stateGetter);

    // 初始化事件缓冲区
    this.eventBuffer.set(roomId, []);

    // 1. 定期快照
    const snapshotTimer = setInterval(async () => {
      try {
        await this.saveSnapshot(roomId);
      } catch (error) {
        const err = error as Error;
        this.logger.error(
          `Failed to save snapshot for room ${roomId}: ${err.message}`,
        );
      }
    }, this.options.snapshotInterval);

    // 2. 定期批量写入事件
    const eventTimer = setInterval(async () => {
      try {
        await this.flushEvents(roomId);
      } catch (error) {
        const err = error as Error;
        this.logger.error(
          `Failed to flush events for room ${roomId}: ${err.message}`,
        );
      }
    }, this.options.eventFlushInterval);

    // 保存定时器引用
    this.persistenceTasks.set(roomId, { snapshotTimer, eventTimer });

    // 立即保存一次初始快照
    await this.saveSnapshot(roomId);
  }

  /**
   * 停止房间持久化
   */
  async stopPersistence(roomId: string): Promise<void> {
    const tasks = this.persistenceTasks.get(roomId);
    if (!tasks) {
      this.logger.debug(`No persistence task found for room ${roomId}`);
      return;
    }

    this.logger.log(`Stopping persistence for room ${roomId}`);

    // 停止定时器
    clearInterval(tasks.snapshotTimer);
    clearInterval(tasks.eventTimer);

    // 最后一次保存
    try {
      await this.flushEvents(roomId);
      await this.saveSnapshot(roomId);
    } catch (error) {
      const err = error as Error;
      this.logger.error(
        `Failed to save final state for room ${roomId}: ${err.message}`,
      );
    }

    // 清理
    this.persistenceTasks.delete(roomId);
    this.roomStateGetters.delete(roomId);
    this.eventBuffer.delete(roomId);

    this.logger.log(`Persistence stopped for room ${roomId}`);
  }

  /**
   * 记录状态变更事件
   */
  recordEvent(roomId: string, event: StateChangeEvent): void {
    if (!this.options.enabled) {
      return;
    }

    const buffer = this.eventBuffer.get(roomId);
    if (!buffer) {
      this.logger.warn(`No event buffer for room ${roomId}, event dropped`);
      return;
    }

    buffer.push({
      ...event,
      timestamp: event.timestamp || Date.now(),
    });

    this.logger.debug(
      `Event recorded for room ${roomId}: ${event.type} v${event.version}`,
    );
  }

  /**
   * 保存房间快照
   */
  async saveSnapshot(roomId: string): Promise<void> {
    const stateGetter = this.roomStateGetters.get(roomId);
    if (!stateGetter) {
      this.logger.warn(`No state getter for room ${roomId}, skipping snapshot`);
      return;
    }

    try {
      const state = stateGetter();
      
      const snapshot: Record<string, string> = {
        roomId,
        state: JSON.stringify(state),
        version: state.version?.toString() || '0',
        timestamp: Date.now().toString(),
        workerId: this.config.workerId,
      };

      await this.redis.client.hset(
        `gw:room:${roomId}:snapshot`,
        snapshot,
      );

      await this.redis.client.expire(
        `gw:room:${roomId}:snapshot`,
        this.options.snapshotTTL,
      );

      this.logger.debug(
        `Saved snapshot for room ${roomId}, version ${snapshot.version}`,
      );
    } catch (error) {
      const err = error as Error;
      throw new Error(`Failed to save snapshot: ${err.message}`);
    }
  }

  /**
   * 批量写入事件
   */
  async flushEvents(roomId: string): Promise<void> {
    const buffer = this.eventBuffer.get(roomId);
    if (!buffer || buffer.length === 0) {
      return;
    }

    try {
      // 序列化事件
      const serialized = buffer.map((event) => JSON.stringify(event));

      // 批量写入Redis List
      await this.redis.client.rpush(
        `gw:room:${roomId}:events`,
        ...serialized,
      );

      // 设置TTL
      await this.redis.client.expire(
        `gw:room:${roomId}:events`,
        this.options.eventTTL,
      );

      this.logger.debug(
        `Flushed ${buffer.length} events for room ${roomId}`,
      );

      // 清空缓冲区
      this.eventBuffer.set(roomId, []);
    } catch (error) {
      const err = error as Error;
      throw new Error(`Failed to flush events: ${err.message}`);
    }
  }

  /**
   * 恢复房间状态
   */
  async recoverRoom(roomId: string): Promise<RoomSnapshot | null> {
    try {
      // 1. 加载快照
      const snapshotData = await this.redis.client.hgetall(
        `gw:room:${roomId}:snapshot`,
      );

      if (!snapshotData || !snapshotData.state) {
        this.logger.warn(`No snapshot found for room ${roomId}`);
        return null;
      }

      let state = JSON.parse(snapshotData.state);
      let version = parseInt(snapshotData.version || '0');

      this.logger.log(
        `Loaded snapshot for room ${roomId}, version ${version}`,
      );

      // 2. 应用增量事件
      const eventStrings = await this.redis.client.lrange(
        `gw:room:${roomId}:events`,
        0,
        -1,
      );

      if (eventStrings.length > 0) {
        this.logger.log(
          `Applying ${eventStrings.length} incremental events for room ${roomId}`,
        );

        for (const eventStr of eventStrings) {
          const event: StateChangeEvent = JSON.parse(eventStr);

          // 只应用快照之后的事件
          if (event.version > version) {
            state = this.applyEvent(state, event);
            version = event.version;
          }
        }

        this.logger.log(
          `Applied events, final version ${version} for room ${roomId}`,
        );
      }

      return {
        roomId,
        state,
        version,
        timestamp: parseInt(snapshotData.timestamp || Date.now().toString()),
        workerId: snapshotData.workerId || 'unknown',
      };
    } catch (error) {
      const err = error as Error;
      this.logger.error(
        `Failed to recover room ${roomId}: ${err.message}`,
        err.stack,
      );
      return null;
    }
  }

  /**
   * 应用事件到状态
   */
  private applyEvent(state: any, event: StateChangeEvent): any {
    // 根据事件类型应用状态变更
    // 这里需要根据具体的游戏逻辑实现
    // 默认：如果事件有data字段，直接合并到state
    if (event.data) {
      return { ...state, ...event.data };
    }
    return state;
  }

  /**
   * 清理房间持久化数据
   */
  async cleanupRoomData(roomId: string): Promise<void> {
    try {
      await this.redis.client.del(`gw:room:${roomId}:snapshot`);
      await this.redis.client.del(`gw:room:${roomId}:events`);
      
      this.logger.log(`Cleaned up persistence data for room ${roomId}`);
    } catch (error) {
      const err = error as Error;
      this.logger.error(
        `Failed to cleanup room data ${roomId}: ${err.message}`,
      );
    }
  }

  /**
   * 获取持久化统计信息
   */
  getStats(): {
    activeRooms: number;
    bufferedEvents: number;
    options: Required<PersistenceOptions>;
  } {
    const bufferedEvents = Array.from(this.eventBuffer.values()).reduce(
      (sum, buffer) => sum + buffer.length,
      0,
    );

    return {
      activeRooms: this.persistenceTasks.size,
      bufferedEvents,
      options: this.options,
    };
  }

  /**
   * 模块销毁时清理
   */
  async onModuleDestroy(): Promise<void> {
    this.logger.log('Shutting down persistence service...');

    // 停止所有持久化任务
    const roomIds = Array.from(this.persistenceTasks.keys());
    for (const roomId of roomIds) {
      await this.stopPersistence(roomId);
    }

    this.logger.log('Persistence service shut down');
  }
}

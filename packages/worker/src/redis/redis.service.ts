import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { ConfigService } from '../config/config.service';
import { RedisChannels, RedisKeys } from '@roomkit/core';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  readonly client: Redis;
  readonly subscriber: Redis;

  private messageHandlers: Map<string, (message: string) => void> = new Map();
  private registeredGameTypes: string[] = [];
  
  // 心跳和清理定时器
  private heartbeatTimer?: NodeJS.Timeout;
  private cleanupTimer?: NodeJS.Timeout;
  
  // 常量配置
  private readonly HEARTBEAT_INTERVAL = 5000;  // 5秒心跳
  private readonly HEARTBEAT_TIMEOUT = 30000;  // 30秒超时
  private readonly CLEANUP_INTERVAL = 60000;   // 60秒清理一次

  constructor(private readonly configService: ConfigService) {
    const redisConfig = {
      host: this.configService.redisHost,
      port: this.configService.redisPort,
      password: this.configService.redisPassword,
      retryStrategy: (times: number) => Math.min(times * 50, 2000),
      maxRetriesPerRequest: 3,
    };

    this.client = new Redis(redisConfig);
    this.subscriber = new Redis(redisConfig);
  }

  async onModuleInit() {
    this.client.on('connect', () => this.logger.log('Redis client connected'));
    this.client.on('error', (err) => this.logger.error('Redis client error', err));

    this.subscriber.on('connect', () => this.logger.log('Redis subscriber connected'));
    this.subscriber.on('error', (err) => this.logger.error('Redis subscriber error', err));

    // 设置消息处理
    this.subscriber.on('message', (channel, message) => {
      this.logger.debug(`[Redis] Received message on channel: ${channel}, length: ${message.length}`);
      const handler = this.messageHandlers.get(channel);
      if (handler) {
        handler(message);
      } else {
        this.logger.warn(`[Redis] No handler registered for channel: ${channel}`);
      }
    });

    // 订阅通道
    await this.subscribeToChannels();
    
    // 启动心跳定时器
    this.startHeartbeat();
    
    // 启动清理定时器
    this.startCleanup();
  }

  async onModuleDestroy() {
    // 停止定时器
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
    }
    
    // 注销Worker
    await this.unregisterWorker();

    await this.client.quit();
    await this.subscriber.quit();
  }

  /**
   * 注册Worker（由 RoomRegistryService 调用）
   */
  async registerWorker(gameTypes: string[]): Promise<void> {
    const workerId = this.configService.workerId;
    this.registeredGameTypes = gameTypes;

    // 注册Worker信息
    await this.client.hset(RedisKeys.worker(workerId), {
      workerId,
      gameTypes: JSON.stringify(gameTypes),
      status: 'active',  // 状态: active | draining | offline
      roomCount: 0,
      playerCount: 0,
      maxRooms: this.configService.maxRooms || 100,
      lastHeartbeat: Date.now(),
      startedAt: Date.now(),
    });
    
    // 设置TTL为30秒（需要心跳续期）
    await this.client.expire(RedisKeys.worker(workerId), 30);

    // 添加到Worker列表
    await this.client.sadd(RedisKeys.workersAll(), workerId);

    // 添加到各游戏类型的Worker列表
    for (const gameType of gameTypes) {
      await this.client.sadd(RedisKeys.workersByType(gameType), workerId);
    }

    this.logger.log(`Worker registered: ${workerId}, gameTypes: ${gameTypes.join(', ')}, status: active`);
  }

  /**
   * 注销Worker
   */
  private async unregisterWorker(): Promise<void> {
    const workerId = this.configService.workerId;
    const gameTypes = this.registeredGameTypes;

    // 更新状态为离线，并设置较长的TTL（5分钟）以支持快速重启恢复
    await this.client.hset(RedisKeys.worker(workerId), 'status', 'offline');
    await this.client.hset(RedisKeys.worker(workerId), 'offlineAt', Date.now().toString());
    await this.client.expire(RedisKeys.worker(workerId), 300); // 5分钟TTL

    // 从Worker列表移除
    await this.client.srem(RedisKeys.workersAll(), workerId);

    // 从各游戏类型的Worker列表移除
    for (const gameType of gameTypes) {
      await this.client.srem(RedisKeys.workersByType(gameType), workerId);
    }

    this.logger.log(`Worker unregistered: ${workerId}, offline TTL: 300s`);
  }

  /**
   * 订阅通道
   */
  private async subscribeToChannels(): Promise<void> {
    // Worker 频道由 MessageHandlerService 订阅，这里不需要提前订阅
    // 避免订阅时 handler 还未注册的问题
    this.logger.log('Redis subscription ready');
  }

  /**
   * 订阅频道并注册处理器
   */
  async subscribe(channel: string, handler: (message: string) => void): Promise<void> {
    this.messageHandlers.set(channel, handler);
    await this.subscriber.subscribe(channel);
    this.logger.log(`Subscribed to channel: ${channel}`);
  }

  /**
   * 注册消息处理器
   */
  onMessage(channel: string, handler: (message: string) => void) {
    this.messageHandlers.set(channel, handler);
  }

  /**
   * 发布消息
   */
  async publish(channel: string, message: string | object): Promise<void> {
    const data = typeof message === 'string' ? message : JSON.stringify(message);
    await this.client.publish(channel, data);
  }

  /**
   * 更新Worker统计信息
   */
  async updateStats(roomCount: number, playerCount: number): Promise<void> {
    const workerId = this.configService.workerId;
    await this.client.hset(RedisKeys.worker(workerId), 'roomCount', roomCount.toString());
    await this.client.hset(RedisKeys.worker(workerId), 'playerCount', playerCount.toString());
    await this.client.hset(RedisKeys.worker(workerId), 'lastHeartbeat', Date.now().toString());
    
    // 续期TTL（根据状态决定时长）
    const status = await this.client.hget(RedisKeys.worker(workerId), 'status');
    const ttl = status === 'draining' ? 120 : 30;
    await this.client.expire(RedisKeys.worker(workerId), ttl);
  }

  /**
   * 启动心跳定时器
   */
  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(async () => {
      try {
        await this.sendHeartbeat();
      } catch (error) {
        this.logger.error('Failed to send heartbeat', error);
      }
    }, this.HEARTBEAT_INTERVAL);
    
    this.logger.log(`Heartbeat started: interval=${this.HEARTBEAT_INTERVAL}ms`);
  }

  /**
   * 发送心跳
   */
  private async sendHeartbeat(): Promise<void> {
    const workerId = this.configService.workerId;
    await this.client.hset(RedisKeys.worker(workerId), 'lastHeartbeat', Date.now().toString());
  }

  /**
   * 启动清理定时器
   */
  private startCleanup(): void {
    this.cleanupTimer = setInterval(async () => {
      try {
        await this.cleanupDeadWorkers();
      } catch (error) {
        this.logger.error('Failed to cleanup dead workers', error);
      }
    }, this.CLEANUP_INTERVAL);
    
    this.logger.log(`Cleanup started: interval=${this.CLEANUP_INTERVAL}ms`);
  }

  /**
   * 清理过期的Worker节点
   */
  private async cleanupDeadWorkers(): Promise<void> {
    const now = Date.now();
    const timeout = this.HEARTBEAT_TIMEOUT;
    
    // 获取所有Worker
    const workerIds = await this.client.smembers(RedisKeys.workersAll());
    
    let cleaned = 0;
    for (const workerId of workerIds) {
      const workerData = await this.client.hgetall(RedisKeys.worker(workerId));
      
      if (!workerData || !workerData.lastHeartbeat) {
        // 没有心跳信息，清理掉
        await this.removeWorker(workerId);
        cleaned++;
        continue;
      }
      
      const lastHeartbeat = parseInt(workerData.lastHeartbeat);
      if (now - lastHeartbeat > timeout) {
        // 心跳超时，清理掉
        this.logger.warn(`Removing dead worker: ${workerId} (last heartbeat: ${new Date(lastHeartbeat).toISOString()})`);
        await this.removeWorker(workerId);
        cleaned++;
      }
    }
    
    if (cleaned > 0) {
      this.logger.log(`Cleaned up ${cleaned} dead worker(s)`);
    }
    
    // 一致性检查：清理孤立的 gameType 集合成员
    await this.cleanupOrphanedGameTypeEntries();
  }

  /**
   * 清理孤立的 gameType 集合成员
   * 检查 gw:workers:<gameType> 中是否有已不存在的 worker
   */
  private async cleanupOrphanedGameTypeEntries(): Promise<void> {
    const gameTypePattern = 'gw:workers:*';
    const keys = await this.client.keys(gameTypePattern);
    
    let totalCleaned = 0;
    for (const key of keys) {
      // 获取集合中的所有 worker ID
      const workerIds = await this.client.smembers(key);
      
      for (const workerId of workerIds) {
        // 检查 worker 是否还存在
        const exists = await this.client.exists(RedisKeys.worker(workerId));
        
        if (!exists) {
          // Worker 不存在，从集合中移除
          await this.client.srem(key, workerId);
          totalCleaned++;
          this.logger.debug(`Removed orphaned worker ${workerId} from ${key}`);
        }
      }
      
      // 如果集合为空，删除集合
      const count = await this.client.scard(key);
      if (count === 0) {
        await this.client.del(key);
        this.logger.debug(`Deleted empty gameType set: ${key}`);
      }
    }
    
    if (totalCleaned > 0) {
      this.logger.log(`Cleaned up ${totalCleaned} orphaned gameType entries`);
    }
  }

  /**
   * 移除Worker（从所有列表中）
   */
  private async removeWorker(workerId: string): Promise<void> {
    // 获取Worker信息
    const workerData = await this.client.hgetall(RedisKeys.worker(workerId));
    
    // 从总列表移除
    await this.client.srem(RedisKeys.workersAll(), workerId);
    
    // 从游戏类型列表移除
    if (workerData.gameTypes) {
      try {
        const gameTypes = JSON.parse(workerData.gameTypes);
        for (const gameType of gameTypes) {
          await this.client.srem(RedisKeys.workersByType(gameType), workerId);
        }
      } catch (e) {
        // 忽略JSON解析错误
      }
    }
    
    // 删除Worker数据
    await this.client.del(RedisKeys.worker(workerId));
  }
}

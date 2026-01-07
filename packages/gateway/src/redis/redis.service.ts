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
        this.logger.warn(`[Redis] No handler for channel: ${channel}`);
      }
    });

    // 订阅通道
    await this.subscribeToChannels();
    
    // 注册Gateway
    await this.registerGateway();
    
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
    
    // 注销Gateway
    await this.unregisterGateway();
    
    await this.client.quit();
    await this.subscriber.quit();
  }

  private async subscribeToChannels() {
    const gatewayChannel = RedisChannels.rpcGateway(this.configService.gatewayId);
    const broadcastChannel = RedisChannels.broadcast();
    const routeUpdateChannel = RedisChannels.routeUpdate();

    await this.subscriber.subscribe(gatewayChannel, broadcastChannel, routeUpdateChannel);
    this.logger.log(`Subscribed to channels: ${gatewayChannel}, ${broadcastChannel}, ${routeUpdateChannel}`);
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
    const result = await this.client.publish(channel, data);
    this.logger.debug(`[Redis] Published to channel: ${channel}, subscribers: ${result}, data length: ${data.length}`);
  }

  /**
   * 执行 Lua 脚本
   */
  async evalScript(
    script: string,
    keys: string[],
    args: (string | number)[],
  ): Promise<unknown> {
    return this.client.eval(script, keys.length, ...keys, ...args);
  }

  /**
   * 注册Gateway到Redis
   */
  private async registerGateway(): Promise<void> {
    const gatewayId = this.configService.gatewayId;

    // 注册Gateway信息
    await this.client.hset(RedisKeys.gateway(gatewayId), {
      gatewayId,
      status: 'active',  // 状态: active | draining
      connectionCount: 0,
      maxConnections: this.configService.maxConnections || 10000,
      lastHeartbeat: Date.now(),
      startedAt: Date.now(),
      wsPort: this.configService.port,
      adminPort: this.configService.adminPort,
    });
    
    // 设置TTL为30秒（需要心跳续期）
    await this.client.expire(RedisKeys.gateway(gatewayId), 30);

    // 添加到Gateway列表
    await this.client.sadd(RedisKeys.gatewaysAll(), gatewayId);

    this.logger.log(`Gateway registered: ${gatewayId}, status: active`);
  }

  /**
   * 注销Gateway
   */
  private async unregisterGateway(): Promise<void> {
    const gatewayId = this.configService.gatewayId;

    // 更新状态为离线，并设置较长的TTL（5分钟）以支持快速重启恢复
    await this.client.hset(RedisKeys.gateway(gatewayId), 'status', 'offline');
    await this.client.hset(RedisKeys.gateway(gatewayId), 'offlineAt', Date.now().toString());
    await this.client.expire(RedisKeys.gateway(gatewayId), 300); // 5分钟TTL

    // 从Gateway列表中移除
    await this.client.srem(RedisKeys.gatewaysAll(), gatewayId);

    // 删除Gateway信息（改为设置TTL，不立即删除）
    // await this.client.del(RedisKeys.gateway(gatewayId));

    this.logger.log(`Gateway unregistered: ${gatewayId}, offline TTL: 300s`);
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
    const gatewayId = this.configService.gatewayId;
    await this.client.hset(RedisKeys.gateway(gatewayId), {
      lastHeartbeat: Date.now(),
    });
    
    // 续期TTL（根据状态决定时长）
    const status = await this.client.hget(RedisKeys.gateway(gatewayId), 'status');
    const ttl = status === 'draining' ? 120 : 30;
    await this.client.expire(RedisKeys.gateway(gatewayId), ttl);
  }

  /**
   * 启动清理定时器
   */
  private startCleanup(): void {
    this.cleanupTimer = setInterval(async () => {
      try {
        await this.cleanupDeadGateways();
        await this.cleanupDeadWorkers();
      } catch (error) {
        this.logger.error('Failed to cleanup dead nodes', error);
      }
    }, this.CLEANUP_INTERVAL);
    
    this.logger.log(`Cleanup started: interval=${this.CLEANUP_INTERVAL}ms`);
  }

  /**
   * 清理过期的Gateway节点
   */
  private async cleanupDeadGateways(): Promise<void> {
    const now = Date.now();
    const timeout = this.HEARTBEAT_TIMEOUT;
    
    // 获取所有Gateway
    const gatewayIds = await this.client.smembers(RedisKeys.gatewaysAll());
    
    let cleaned = 0;
    for (const gatewayId of gatewayIds) {
      const gatewayData = await this.client.hgetall(RedisKeys.gateway(gatewayId));
      
      if (!gatewayData || !gatewayData.lastHeartbeat) {
        // 没有心跳信息，清理掉
        await this.removeGateway(gatewayId);
        cleaned++;
        continue;
      }
      
      const lastHeartbeat = parseInt(gatewayData.lastHeartbeat);
      if (now - lastHeartbeat > timeout) {
        // 心跳超时，清理掉
        this.logger.warn(`Removing dead gateway: ${gatewayId} (last heartbeat: ${new Date(lastHeartbeat).toISOString()})`);
        await this.removeGateway(gatewayId);
        cleaned++;
      }
    }
    
    if (cleaned > 0) {
      this.logger.log(`Cleaned up ${cleaned} dead gateway(s)`);
    }
  }

  /**
   * 移除Gateway
   */
  private async removeGateway(gatewayId: string): Promise<void> {
    // 从总列表移除
    await this.client.srem(RedisKeys.gatewaysAll(), gatewayId);
    
    // 删除Gateway数据
    await this.client.del(RedisKeys.gateway(gatewayId));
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
        this.logger.warn(`Removing dead worker: ${workerId} (last heartbeat: ${new Date(lastHeartbeat).toISOString()})`);        await this.removeWorker(workerId);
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
   * 移除Worker（同时清理gameType注册）
   */
  private async removeWorker(workerId: string): Promise<void> {
    // 获取Worker的gameTypes信息
    const workerData = await this.client.hgetall(RedisKeys.worker(workerId));
    
    if (workerData && workerData.gameTypes) {
      try {
        const gameTypes = JSON.parse(workerData.gameTypes);
        // 从各个gameType集合中移除
        for (const gameType of gameTypes) {
          await this.client.srem(RedisKeys.workersByType(gameType), workerId);
        }
      } catch (error) {
        this.logger.warn(`Failed to parse gameTypes for worker ${workerId}`);
      }
    }
    
    // 从总列表移除
    await this.client.srem(RedisKeys.workersAll(), workerId);
    
    // 删除Worker数据
    await this.client.del(RedisKeys.worker(workerId));
  }
}

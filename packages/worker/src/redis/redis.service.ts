import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { ConfigService } from '../config/config.service';
import { RedisChannels, RedisKeys } from '@gw/shared';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  readonly client: Redis;
  readonly subscriber: Redis;

  private messageHandlers: Map<string, (message: string) => void> = new Map();
  private registeredGameTypes: string[] = [];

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
      const handler = this.messageHandlers.get(channel);
      if (handler) {
        handler(message);
      }
    });

    // 订阅通道
    await this.subscribeToChannels();
  }

  async onModuleDestroy() {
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
      status: 'online',
      roomCount: 0,
      playerCount: 0,
      lastHeartbeat: Date.now(),
      startedAt: Date.now(),
    });

    // 添加到Worker列表
    await this.client.sadd(RedisKeys.workersAll(), workerId);

    // 添加到各游戏类型的Worker列表
    for (const gameType of gameTypes) {
      await this.client.sadd(RedisKeys.workersByType(gameType), workerId);
    }

    this.logger.log(`Worker registered: ${workerId}, gameTypes: ${gameTypes.join(', ')}`);
  }

  /**
   * 注销Worker
   */
  private async unregisterWorker(): Promise<void> {
    const workerId = this.configService.workerId;
    const gameTypes = this.registeredGameTypes;

    // 更新状态为离线
    await this.client.hset(RedisKeys.worker(workerId), 'status', 'offline');

    // 从Worker列表移除
    await this.client.srem(RedisKeys.workersAll(), workerId);

    // 从各游戏类型的Worker列表移除
    for (const gameType of gameTypes) {
      await this.client.srem(RedisKeys.workersByType(gameType), workerId);
    }

    this.logger.log(`Worker unregistered: ${workerId}`);
  }

  /**
   * 订阅通道
   */
  private async subscribeToChannels(): Promise<void> {
    const workerChannel = RedisChannels.rpcWorker(this.configService.workerId);

    await this.subscriber.subscribe(workerChannel);
    this.logger.log(`Subscribed to channel: ${workerChannel}`);
  }

  /**
   * 订阅频道并注册处理器
   */
  async subscribe(channel: string, handler: (message: string) => void): Promise<void> {
    this.messageHandlers.set(channel, handler);
    // 频道可能已经在 subscribeToChannels 中订阅了
    if (channel !== RedisChannels.rpcWorker(this.configService.workerId)) {
      await this.subscriber.subscribe(channel);
      this.logger.log(`Additionally subscribed to channel: ${channel}`);
    }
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
    await this.client.hset(RedisKeys.worker(workerId), {
      roomCount,
      playerCount,
      lastHeartbeat: Date.now(),
    });
  }
}

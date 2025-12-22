import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { ConfigService } from '../config/config.service';
import { RedisChannels, RedisKeys } from '@gw/core';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  readonly client: Redis;
  readonly subscriber: Redis;

  private messageHandlers: Map<string, (message: string) => void> = new Map();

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
    
    // 注册Gateway
    await this.registerGateway();
  }

  async onModuleDestroy() {
    // 注销Gateway
    await this.unregisterGateway();
    
    await this.client.quit();
    await this.subscriber.quit();
  }

  private async subscribeToChannels() {
    const gatewayChannel = RedisChannels.rpcGateway(this.configService.gatewayId);
    const broadcastChannel = RedisChannels.broadcast();

    await this.subscriber.subscribe(gatewayChannel, broadcastChannel);
    this.logger.log(`Subscribed to channels: ${gatewayChannel}, ${broadcastChannel}`);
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
      status: 'online',
      connectionCount: 0,
      lastHeartbeat: Date.now(),
      startedAt: Date.now(),
      wsPort: this.configService.port,
      adminPort: this.configService.adminPort,
    });

    // 添加到Gateway列表
    await this.client.sadd(RedisKeys.gatewaysAll(), gatewayId);

    this.logger.log(`Gateway registered: ${gatewayId}`);
  }

  /**
   * 注销Gateway
   */
  private async unregisterGateway(): Promise<void> {
    const gatewayId = this.configService.gatewayId;

    // 从Gateway列表中移除
    await this.client.srem(RedisKeys.gatewaysAll(), gatewayId);

    // 删除Gateway信息
    await this.client.del(RedisKeys.gateway(gatewayId));

    this.logger.log(`Gateway unregistered: ${gatewayId}`);
  }
}

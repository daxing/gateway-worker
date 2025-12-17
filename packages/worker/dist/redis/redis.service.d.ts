import { OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { ConfigService } from '../config/config.service';
export declare class RedisService implements OnModuleInit, OnModuleDestroy {
    private readonly configService;
    private readonly logger;
    readonly client: Redis;
    readonly subscriber: Redis;
    private messageHandlers;
    constructor(configService: ConfigService);
    onModuleInit(): Promise<void>;
    onModuleDestroy(): Promise<void>;
    /**
     * 注册Worker
     */
    private registerWorker;
    /**
     * 注销Worker
     */
    private unregisterWorker;
    /**
     * 订阅通道
     */
    private subscribeToChannels;
    /**
     * 订阅频道并注册处理器
     */
    subscribe(channel: string, handler: (message: string) => void): Promise<void>;
    /**
     * 注册消息处理器
     */
    onMessage(channel: string, handler: (message: string) => void): void;
    /**
     * 发布消息
     */
    publish(channel: string, message: string | object): Promise<void>;
    /**
     * 更新Worker统计信息
     */
    updateStats(roomCount: number, playerCount: number): Promise<void>;
}
//# sourceMappingURL=redis.service.d.ts.map
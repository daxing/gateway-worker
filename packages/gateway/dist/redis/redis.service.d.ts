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
    private subscribeToChannels;
    /**
     * 注册消息处理器
     */
    onMessage(channel: string, handler: (message: string) => void): void;
    /**
     * 发布消息
     */
    publish(channel: string, message: string | object): Promise<void>;
    /**
     * 执行 Lua 脚本
     */
    evalScript(script: string, keys: string[], args: (string | number)[]): Promise<unknown>;
}
//# sourceMappingURL=redis.service.d.ts.map
"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var RedisService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.RedisService = void 0;
const common_1 = require("@nestjs/common");
const ioredis_1 = __importDefault(require("ioredis"));
const config_service_1 = require("../config/config.service");
const shared_1 = require("@gw/shared");
let RedisService = RedisService_1 = class RedisService {
    configService;
    logger = new common_1.Logger(RedisService_1.name);
    client;
    subscriber;
    messageHandlers = new Map();
    constructor(configService) {
        this.configService = configService;
        const redisConfig = {
            host: this.configService.redisHost,
            port: this.configService.redisPort,
            password: this.configService.redisPassword,
            retryStrategy: (times) => Math.min(times * 50, 2000),
            maxRetriesPerRequest: 3,
        };
        this.client = new ioredis_1.default(redisConfig);
        this.subscriber = new ioredis_1.default(redisConfig);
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
        // 注册Worker
        await this.registerWorker();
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
     * 注册Worker
     */
    async registerWorker() {
        const workerId = this.configService.workerId;
        const gameTypes = this.configService.gameTypes;
        // 注册Worker信息
        await this.client.hset(shared_1.RedisKeys.worker(workerId), {
            workerId,
            gameTypes: JSON.stringify(gameTypes),
            status: 'online',
            roomCount: 0,
            playerCount: 0,
            lastHeartbeat: Date.now(),
            startedAt: Date.now(),
        });
        // 添加到Worker列表
        await this.client.sadd(shared_1.RedisKeys.workersAll(), workerId);
        // 添加到各游戏类型的Worker列表
        for (const gameType of gameTypes) {
            await this.client.sadd(shared_1.RedisKeys.workersByType(gameType), workerId);
        }
        this.logger.log(`Worker registered: ${workerId}, gameTypes: ${gameTypes.join(', ')}`);
    }
    /**
     * 注销Worker
     */
    async unregisterWorker() {
        const workerId = this.configService.workerId;
        const gameTypes = this.configService.gameTypes;
        // 更新状态为离线
        await this.client.hset(shared_1.RedisKeys.worker(workerId), 'status', 'offline');
        // 从Worker列表移除
        await this.client.srem(shared_1.RedisKeys.workersAll(), workerId);
        // 从各游戏类型的Worker列表移除
        for (const gameType of gameTypes) {
            await this.client.srem(shared_1.RedisKeys.workersByType(gameType), workerId);
        }
        this.logger.log(`Worker unregistered: ${workerId}`);
    }
    /**
     * 订阅通道
     */
    async subscribeToChannels() {
        const workerChannel = shared_1.RedisChannels.rpcWorker(this.configService.workerId);
        await this.subscriber.subscribe(workerChannel);
        this.logger.log(`Subscribed to channel: ${workerChannel}`);
    }
    /**
     * 订阅频道并注册处理器
     */
    async subscribe(channel, handler) {
        this.messageHandlers.set(channel, handler);
        // 频道可能已经在 subscribeToChannels 中订阅了
        if (channel !== shared_1.RedisChannels.rpcWorker(this.configService.workerId)) {
            await this.subscriber.subscribe(channel);
            this.logger.log(`Additionally subscribed to channel: ${channel}`);
        }
    }
    /**
     * 注册消息处理器
     */
    onMessage(channel, handler) {
        this.messageHandlers.set(channel, handler);
    }
    /**
     * 发布消息
     */
    async publish(channel, message) {
        const data = typeof message === 'string' ? message : JSON.stringify(message);
        await this.client.publish(channel, data);
    }
    /**
     * 更新Worker统计信息
     */
    async updateStats(roomCount, playerCount) {
        const workerId = this.configService.workerId;
        await this.client.hset(shared_1.RedisKeys.worker(workerId), {
            roomCount,
            playerCount,
            lastHeartbeat: Date.now(),
        });
    }
};
exports.RedisService = RedisService;
exports.RedisService = RedisService = RedisService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_service_1.ConfigService])
], RedisService);
//# sourceMappingURL=redis.service.js.map
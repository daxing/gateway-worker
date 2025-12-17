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
        // 订阅通道
        await this.subscribeToChannels();
    }
    async onModuleDestroy() {
        await this.client.quit();
        await this.subscriber.quit();
    }
    async subscribeToChannels() {
        const gatewayChannel = shared_1.RedisChannels.rpcGateway(this.configService.gatewayId);
        const broadcastChannel = shared_1.RedisChannels.broadcast();
        await this.subscriber.subscribe(gatewayChannel, broadcastChannel);
        this.logger.log(`Subscribed to channels: ${gatewayChannel}, ${broadcastChannel}`);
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
     * 执行 Lua 脚本
     */
    async evalScript(script, keys, args) {
        return this.client.eval(script, keys.length, ...keys, ...args);
    }
};
exports.RedisService = RedisService;
exports.RedisService = RedisService = RedisService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_service_1.ConfigService])
], RedisService);
//# sourceMappingURL=redis.service.js.map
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
var WsGateway_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.WsGateway = void 0;
const common_1 = require("@nestjs/common");
const websockets_1 = require("@nestjs/websockets");
const shared_1 = require("@gw/shared");
const config_service_1 = require("../config/config.service");
const connection_service_1 = require("../connection/connection.service");
const redis_service_1 = require("../redis/redis.service");
const message_router_service_1 = require("./message-router.service");
let WsGateway = WsGateway_1 = class WsGateway {
    configService;
    connectionService;
    redisService;
    messageRouterService;
    logger = new common_1.Logger(WsGateway_1.name);
    heartbeatTimer = null;
    constructor(configService, connectionService, redisService, messageRouterService) {
        this.configService = configService;
        this.connectionService = connectionService;
        this.redisService = redisService;
        this.messageRouterService = messageRouterService;
    }
    onModuleInit() {
        this.startHeartbeatCheck();
        this.logger.log('WebSocket Gateway initialized');
    }
    onModuleDestroy() {
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
        }
    }
    /**
     * 处理新连接
     */
    handleConnection(client) {
        // 检查连接数限制
        if (this.connectionService.getConnectionCount() >= this.configService.maxConnections) {
            client.close(4029, 'SERVER_FULL');
            return;
        }
        // 创建连接
        const connection = this.connectionService.createConnection(client);
        // 设置消息处理
        client.on('message', async (data) => {
            try {
                const message = JSON.parse(data.toString());
                const conn = this.connectionService.getConnection(connection.id);
                if (conn) {
                    await this.messageRouterService.handleMessage(conn, message);
                }
            }
            catch (error) {
                this.logger.error('Failed to handle message', error);
            }
        });
        // 处理错误
        client.on('error', (error) => {
            this.logger.error(`WebSocket error: ${error.message}`);
        });
    }
    /**
     * 处理连接断开
     */
    async handleDisconnect(client) {
        // 找到对应的连接
        const connections = this.connectionService.getAllConnections();
        let connectionId;
        for (const [id, conn] of connections) {
            const socket = this.connectionService.getSocket(id);
            if (socket === client) {
                connectionId = id;
                break;
            }
        }
        if (connectionId) {
            await this.cleanupConnection(connectionId);
        }
    }
    /**
     * 清理连接
     */
    async cleanupConnection(connectionId) {
        const connection = this.connectionService.getConnection(connectionId);
        if (connection) {
            // 如果用户在房间中，通知Worker
            if (connection.currentRoom && connection.userId) {
                const workerId = await this.redisService.client.get(shared_1.RedisKeys.roomWorker(connection.currentRoom));
                if (workerId) {
                    const message = {
                        type: 'client-disconnect',
                        gatewayId: this.configService.gatewayId,
                        connectionId,
                        userId: connection.userId,
                        roomId: connection.currentRoom,
                        timestamp: Date.now(),
                    };
                    await this.redisService.publish(shared_1.RedisChannels.rpcWorker(workerId), message);
                }
            }
            // 清理用户Session
            if (connection.userId) {
                await this.redisService.client.del(shared_1.RedisKeys.session(connection.userId));
            }
            // 移除连接
            this.connectionService.removeConnection(connectionId, 'disconnected');
        }
    }
    /**
     * 启动心跳检查
     */
    startHeartbeatCheck() {
        this.heartbeatTimer = setInterval(async () => {
            const timedOut = this.connectionService.checkTimeouts(this.configService.heartbeatTimeout);
            for (const connectionId of timedOut) {
                this.logger.log(`Connection timeout: ${connectionId}`);
                await this.cleanupConnection(connectionId);
            }
        }, this.configService.heartbeatInterval);
    }
};
exports.WsGateway = WsGateway;
exports.WsGateway = WsGateway = WsGateway_1 = __decorate([
    (0, websockets_1.WebSocketGateway)({
        path: '/ws',
    }),
    __metadata("design:paramtypes", [config_service_1.ConfigService,
        connection_service_1.ConnectionService,
        redis_service_1.RedisService,
        message_router_service_1.MessageRouterService])
], WsGateway);
//# sourceMappingURL=ws.gateway.js.map
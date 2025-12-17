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
var ResponseHandlerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ResponseHandlerService = void 0;
const common_1 = require("@nestjs/common");
const shared_1 = require("@gw/shared");
const config_service_1 = require("../config/config.service");
const redis_service_1 = require("../redis/redis.service");
const connection_service_1 = require("../connection/connection.service");
let ResponseHandlerService = ResponseHandlerService_1 = class ResponseHandlerService {
    configService;
    redisService;
    connectionService;
    logger = new common_1.Logger(ResponseHandlerService_1.name);
    constructor(configService, redisService, connectionService) {
        this.configService = configService;
        this.redisService = redisService;
        this.connectionService = connectionService;
    }
    onModuleInit() {
        // 注册消息处理器
        const gatewayChannel = shared_1.RedisChannels.rpcGateway(this.configService.gatewayId);
        const broadcastChannel = shared_1.RedisChannels.broadcast();
        this.redisService.onMessage(gatewayChannel, (message) => {
            this.handleDirectMessage(message);
        });
        this.redisService.onMessage(broadcastChannel, (message) => {
            this.handleBroadcastMessage(message);
        });
    }
    /**
     * 处理Worker发来的直接消息
     */
    handleDirectMessage(messageStr) {
        try {
            const message = JSON.parse(messageStr);
            switch (message.type) {
                case 'auth-response':
                    this.handleAuthResponse(message);
                    break;
                case 'client-response':
                    this.handleClientResponse(message);
                    break;
                case 'kick-connection':
                    this.handleKickConnection(message);
                    break;
                case 'user-joined-room':
                    this.handleUserJoinedRoom(message);
                    break;
                case 'user-left-room':
                    this.handleUserLeftRoom(message);
                    break;
                default:
                    this.logger.warn(`Unknown message type: ${message.type}`);
            }
        }
        catch (error) {
            this.logger.error('Failed to parse direct message', error);
        }
    }
    /**
     * 处理广播消息
     */
    async handleBroadcastMessage(messageStr) {
        try {
            const message = JSON.parse(messageStr);
            const { roomId, excludeUserId, msgId, payload } = message;
            // 获取房间成员
            const members = await this.redisService.client.hgetall(shared_1.RedisKeys.roomMembers(roomId));
            for (const [userId, memberData] of Object.entries(members)) {
                // 排除指定用户
                if (excludeUserId && userId === excludeUserId) {
                    continue;
                }
                try {
                    const member = JSON.parse(memberData);
                    // 只处理本Gateway上的连接
                    if (member.gatewayId === this.configService.gatewayId) {
                        this.connectionService.send(member.connectionId, msgId, payload);
                    }
                }
                catch {
                    this.logger.error(`Failed to parse member data: ${memberData}`);
                }
            }
        }
        catch (error) {
            this.logger.error('Failed to handle broadcast message', error);
        }
    }
    /**
     * 处理鉴权响应
     */
    async handleAuthResponse(message) {
        const { connectionId, success, userId, error } = message;
        if (!connectionId)
            return;
        const connection = this.connectionService.getConnection(connectionId);
        if (!connection) {
            this.logger.warn(`Connection not found: ${connectionId}`);
            return;
        }
        if (!success || !userId) {
            // 鉴权失败，重置状态允许重试
            this.connectionService.updateStatus(connectionId, 'connected');
            this.connectionService.send(connectionId, shared_1.MessageId.AUTH_RES, {
                success: false,
                error: error || 'AUTH_FAILED',
                serverTime: Date.now(),
            });
            return;
        }
        // 鉴权成功，原子写入session
        const sessionKey = shared_1.RedisKeys.session(userId);
        const oldSession = (await this.redisService.evalScript(shared_1.LUA_SET_SESSION, [sessionKey], [this.configService.gatewayId, connectionId, Date.now()]));
        // 如果有旧session，踢掉旧连接
        if (oldSession) {
            const [oldGatewayId, oldConnectionId] = oldSession;
            if (oldGatewayId === this.configService.gatewayId) {
                // 旧连接在本Gateway，直接踢
                this.kickLocalConnection(oldConnectionId, 'duplicate-login');
            }
            else {
                // 旧连接在其他Gateway，发消息踢
                const kickMessage = {
                    type: 'kick-connection',
                    workerId: 'gateway',
                    connectionId: oldConnectionId,
                    reason: 'duplicate-login',
                    timestamp: Date.now(),
                };
                await this.redisService.publish(shared_1.RedisChannels.rpcGateway(oldGatewayId), kickMessage);
            }
        }
        // 更新连接状态
        this.connectionService.setUserId(connectionId, userId);
        this.connectionService.updateStatus(connectionId, 'identified');
        // 响应客户端
        this.connectionService.send(connectionId, shared_1.MessageId.AUTH_RES, {
            success: true,
            userId,
            serverTime: Date.now(),
        });
        this.logger.log(`User authenticated: ${userId}, connection: ${connectionId}`);
    }
    /**
     * 处理客户端响应
     */
    handleClientResponse(message) {
        const { connectionId, msgId, payload } = message;
        if (connectionId && msgId !== undefined) {
            this.connectionService.send(connectionId, msgId, payload);
        }
    }
    /**
     * 处理踢人请求
     */
    handleKickConnection(message) {
        const { connectionId, reason } = message;
        if (connectionId) {
            this.kickLocalConnection(connectionId, reason || 'kicked');
        }
    }
    /**
     * 处理用户加入房间通知
     */
    handleUserJoinedRoom(message) {
        const { connectionId, roomId } = message;
        if (connectionId && roomId) {
            this.connectionService.setRoom(connectionId, roomId);
            this.logger.log(`User joined room: ${roomId}, connection: ${connectionId}`);
        }
    }
    /**
     * 处理用户离开房间通知
     */
    handleUserLeftRoom(message) {
        const { connectionId, reason } = message;
        if (connectionId) {
            const connection = this.connectionService.getConnection(connectionId);
            if (connection) {
                this.connectionService.setRoom(connectionId, undefined);
                this.logger.log(`User left room, connection: ${connectionId}, reason: ${reason}`);
                // 如果是房间关闭导致的，通知客户端
                if (reason === 'room-disposed') {
                    this.connectionService.send(connectionId, shared_1.MessageId.ROOM_CLOSING, {
                        reason: 'disposed',
                    });
                }
            }
        }
    }
    /**
     * 踢掉本地连接
     */
    kickLocalConnection(connectionId, reason) {
        const connection = this.connectionService.getConnection(connectionId);
        if (connection) {
            this.connectionService.send(connectionId, shared_1.MessageId.KICK_NOTIFY, { reason });
            this.connectionService.removeConnection(connectionId, reason);
        }
    }
};
exports.ResponseHandlerService = ResponseHandlerService;
exports.ResponseHandlerService = ResponseHandlerService = ResponseHandlerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_service_1.ConfigService,
        redis_service_1.RedisService,
        connection_service_1.ConnectionService])
], ResponseHandlerService);
//# sourceMappingURL=response-handler.service.js.map
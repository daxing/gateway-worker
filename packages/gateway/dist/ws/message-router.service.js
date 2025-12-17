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
var MessageRouterService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MessageRouterService = void 0;
const common_1 = require("@nestjs/common");
const uuid_1 = require("uuid");
const shared_1 = require("@gw/shared");
const config_service_1 = require("../config/config.service");
const redis_service_1 = require("../redis/redis.service");
const connection_service_1 = require("../connection/connection.service");
let MessageRouterService = MessageRouterService_1 = class MessageRouterService {
    configService;
    redisService;
    connectionService;
    logger = new common_1.Logger(MessageRouterService_1.name);
    constructor(configService, redisService, connectionService) {
        this.configService = configService;
        this.redisService = redisService;
        this.connectionService = connectionService;
    }
    /**
     * 处理客户端消息
     */
    async handleMessage(connection, message) {
        const { msgId, payload } = message;
        // 更新活动时间
        this.connectionService.touch(connection.id);
        // 鉴权消息：转发到Worker
        if (msgId === shared_1.MessageId.AUTH_REQ) {
            await this.handleAuthRequest(connection, payload);
            return;
        }
        // 心跳消息：Gateway直接处理
        if (msgId === shared_1.MessageId.HEARTBEAT) {
            const heartbeatPayload = payload;
            this.connectionService.send(connection.id, shared_1.MessageId.HEARTBEAT_ACK, {
                timestamp: heartbeatPayload.timestamp,
                serverTime: Date.now(),
            });
            return;
        }
        // 未鉴权的连接，拒绝其他消息
        if (connection.status !== 'identified' && connection.status !== 'in-room') {
            this.sendError(connection.id, 'NOT_AUTHENTICATED');
            return;
        }
        // 房间管理消息
        if ((0, shared_1.isRoomManagementMessage)(msgId)) {
            await this.handleRoomManagement(connection, msgId, payload);
            return;
        }
        // 游戏逻辑消息：转发到Worker
        if (connection.currentRoom) {
            await this.forwardToWorker(connection, msgId, payload);
        }
        else {
            this.sendError(connection.id, 'NOT_IN_ROOM');
        }
    }
    /**
     * 处理鉴权请求
     */
    async handleAuthRequest(connection, payload) {
        if (connection.status !== 'connected') {
            this.connectionService.send(connection.id, shared_1.MessageId.AUTH_RES, {
                success: false,
                error: 'INVALID_STATE',
                serverTime: Date.now(),
            });
            return;
        }
        // 验证请求格式
        const parseResult = shared_1.AuthRequestSchema.safeParse(payload);
        if (!parseResult.success) {
            this.connectionService.send(connection.id, shared_1.MessageId.AUTH_RES, {
                success: false,
                error: 'INVALID_PAYLOAD',
                serverTime: Date.now(),
            });
            return;
        }
        this.connectionService.updateStatus(connection.id, 'authenticating');
        // 选择一个Worker处理鉴权
        const workerId = await this.selectAuthWorker();
        if (!workerId) {
            this.connectionService.updateStatus(connection.id, 'connected');
            this.connectionService.send(connection.id, shared_1.MessageId.AUTH_RES, {
                success: false,
                error: 'NO_WORKER_AVAILABLE',
                serverTime: Date.now(),
            });
            return;
        }
        // 转发鉴权请求到Worker
        const message = {
            type: 'auth',
            requestId: (0, uuid_1.v4)(),
            gatewayId: this.configService.gatewayId,
            connectionId: connection.id,
            msgId: shared_1.MessageId.AUTH_REQ,
            payload: parseResult.data,
            timestamp: Date.now(),
        };
        await this.redisService.publish(shared_1.RedisChannels.rpcWorker(workerId), message);
    }
    /**
     * 处理房间管理消息
     */
    async handleRoomManagement(connection, msgId, payload) {
        switch (msgId) {
            case shared_1.MessageId.CREATE_ROOM_REQ:
                await this.handleCreateRoom(connection, payload);
                break;
            case shared_1.MessageId.JOIN_ROOM_REQ:
                await this.handleJoinRoom(connection, payload);
                break;
            case shared_1.MessageId.LEAVE_ROOM_REQ:
                await this.handleLeaveRoom(connection);
                break;
            default:
                this.sendError(connection.id, 'UNKNOWN_MESSAGE');
        }
    }
    /**
     * 创建房间
     */
    async handleCreateRoom(connection, payload) {
        const parseResult = shared_1.CreateRoomRequestSchema.safeParse(payload);
        if (!parseResult.success) {
            this.connectionService.send(connection.id, shared_1.MessageId.CREATE_ROOM_RES, {
                success: false,
                error: 'INVALID_PAYLOAD',
            });
            return;
        }
        const { gameType, maxPlayers, config } = parseResult.data;
        // 选择合适的Worker
        const workerId = await this.selectWorker(gameType);
        if (!workerId) {
            this.connectionService.send(connection.id, shared_1.MessageId.CREATE_ROOM_RES, {
                success: false,
                error: 'NO_WORKER_AVAILABLE',
            });
            return;
        }
        // 生成房间ID
        const roomId = `room_${(0, uuid_1.v4)().substring(0, 8)}`;
        // 注册房间映射
        await this.redisService.client.set(shared_1.RedisKeys.roomWorker(roomId), workerId);
        // 转发创建请求到Worker
        const message = {
            type: 'client-message',
            requestId: (0, uuid_1.v4)(),
            gatewayId: this.configService.gatewayId,
            connectionId: connection.id,
            userId: connection.userId,
            roomId,
            msgId: shared_1.MessageId.CREATE_ROOM_REQ,
            payload: { roomId, gameType, maxPlayers, config },
            timestamp: Date.now(),
        };
        await this.redisService.publish(shared_1.RedisChannels.rpcWorker(workerId), message);
    }
    /**
     * 加入房间
     */
    async handleJoinRoom(connection, payload) {
        const parseResult = shared_1.JoinRoomRequestSchema.safeParse(payload);
        if (!parseResult.success) {
            this.connectionService.send(connection.id, shared_1.MessageId.JOIN_ROOM_RES, {
                success: false,
                error: 'INVALID_PAYLOAD',
            });
            return;
        }
        const { roomId } = parseResult.data;
        // 查询房间所在Worker
        const workerId = await this.redisService.client.get(shared_1.RedisKeys.roomWorker(roomId));
        if (!workerId) {
            this.connectionService.send(connection.id, shared_1.MessageId.JOIN_ROOM_RES, {
                success: false,
                error: 'ROOM_NOT_FOUND',
            });
            return;
        }
        // 转发加入请求
        const message = {
            type: 'client-message',
            requestId: (0, uuid_1.v4)(),
            gatewayId: this.configService.gatewayId,
            connectionId: connection.id,
            userId: connection.userId,
            roomId,
            msgId: shared_1.MessageId.JOIN_ROOM_REQ,
            payload: parseResult.data,
            timestamp: Date.now(),
        };
        await this.redisService.publish(shared_1.RedisChannels.rpcWorker(workerId), message);
    }
    /**
     * 离开房间
     */
    async handleLeaveRoom(connection) {
        if (!connection.currentRoom) {
            this.connectionService.send(connection.id, shared_1.MessageId.LEAVE_ROOM_RES, {
                success: false,
                error: 'NOT_IN_ROOM',
            });
            return;
        }
        const roomId = connection.currentRoom;
        const workerId = await this.redisService.client.get(shared_1.RedisKeys.roomWorker(roomId));
        if (workerId) {
            const message = {
                type: 'client-message',
                requestId: (0, uuid_1.v4)(),
                gatewayId: this.configService.gatewayId,
                connectionId: connection.id,
                userId: connection.userId,
                roomId,
                msgId: shared_1.MessageId.LEAVE_ROOM_REQ,
                payload: { roomId },
                timestamp: Date.now(),
            };
            await this.redisService.publish(shared_1.RedisChannels.rpcWorker(workerId), message);
        }
    }
    /**
     * 转发消息到Worker
     */
    async forwardToWorker(connection, msgId, payload) {
        const roomId = connection.currentRoom;
        const workerId = await this.redisService.client.get(shared_1.RedisKeys.roomWorker(roomId));
        if (!workerId) {
            this.sendError(connection.id, 'ROOM_NOT_FOUND');
            return;
        }
        const message = {
            type: 'client-message',
            requestId: (0, uuid_1.v4)(),
            gatewayId: this.configService.gatewayId,
            connectionId: connection.id,
            userId: connection.userId,
            roomId,
            msgId,
            payload,
            timestamp: Date.now(),
        };
        await this.redisService.publish(shared_1.RedisChannels.rpcWorker(workerId), message);
    }
    /**
     * 选择处理鉴权的Worker
     */
    async selectAuthWorker() {
        const workers = await this.redisService.client.smembers(shared_1.RedisKeys.workersAll());
        if (workers.length === 0)
            return null;
        return workers[Math.floor(Math.random() * workers.length)];
    }
    /**
     * 根据游戏类型选择Worker
     */
    async selectWorker(gameType) {
        // 先尝试按游戏类型选择
        let workers = await this.redisService.client.smembers(shared_1.RedisKeys.workersByType(gameType));
        // 如果没有专门的Worker，从所有Worker中选择
        if (workers.length === 0) {
            workers = await this.redisService.client.smembers(shared_1.RedisKeys.workersAll());
        }
        if (workers.length === 0)
            return null;
        // TODO: 实现更智能的负载均衡
        return workers[Math.floor(Math.random() * workers.length)];
    }
    /**
     * 发送错误消息
     */
    sendError(connectionId, error) {
        this.connectionService.send(connectionId, shared_1.MessageId.ERROR, { error });
    }
};
exports.MessageRouterService = MessageRouterService;
exports.MessageRouterService = MessageRouterService = MessageRouterService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_service_1.ConfigService,
        redis_service_1.RedisService,
        connection_service_1.ConnectionService])
], MessageRouterService);
//# sourceMappingURL=message-router.service.js.map
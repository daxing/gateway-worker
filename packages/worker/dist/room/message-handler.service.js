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
var MessageHandlerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MessageHandlerService = void 0;
const common_1 = require("@nestjs/common");
const shared_1 = require("@gw/shared");
const redis_service_1 = require("../redis/redis.service");
const config_service_1 = require("../config/config.service");
const room_manager_service_1 = require("./room-manager.service");
const auth_service_1 = require("../auth/auth.service");
const client_proxy_1 = require("./client-proxy");
const uuid_1 = require("uuid");
let MessageHandlerService = MessageHandlerService_1 = class MessageHandlerService {
    redis;
    config;
    roomManager;
    authService;
    logger = new common_1.Logger(MessageHandlerService_1.name);
    workerId;
    constructor(redis, config, roomManager, authService) {
        this.redis = redis;
        this.config = config;
        this.roomManager = roomManager;
        this.authService = authService;
        this.workerId = config.workerId;
    }
    async onModuleInit() {
        const channel = shared_1.RedisChannels.rpcWorker(this.workerId);
        await this.redis.subscribe(channel, this.handleMessage.bind(this));
        this.logger.log(`Subscribed to channel: ${channel}`);
    }
    async handleMessage(rawMessage) {
        try {
            const msg = JSON.parse(rawMessage);
            this.logger.debug(`Received message type=${msg.type} msgId=${msg.msgId} from gateway ${msg.gatewayId}`);
            switch (msg.type) {
                case 'auth':
                    await this.handleAuthRequest(msg);
                    break;
                case 'client-message':
                    await this.handleClientMessage(msg);
                    break;
                case 'client-disconnect':
                    await this.handleClientDisconnect(msg);
                    break;
                default:
                    this.logger.warn(`Unknown message type: ${msg.type}`);
            }
        }
        catch (error) {
            this.logger.error(`Failed to handle message: ${error}`);
        }
    }
    async handleAuthRequest(msg) {
        const { token } = msg.payload;
        const result = await this.authService.verifyToken(token);
        const response = {
            type: 'auth-response',
            requestId: msg.requestId,
            workerId: this.workerId,
            connectionId: msg.connectionId,
            success: result.valid,
            userId: result.userId,
            error: result.error,
            timestamp: Date.now(),
        };
        await this.sendToGateway(msg.gatewayId, response);
    }
    async handleClientMessage(msg) {
        const userId = msg.userId;
        const roomId = msg.roomId;
        // 根据 msgId 路由到不同处理逻辑
        switch (msg.msgId) {
            case shared_1.MessageId.CREATE_ROOM_REQ:
                await this.handleCreateRoom(msg, userId);
                break;
            case shared_1.MessageId.JOIN_ROOM_REQ:
                await this.handleJoinRoom(msg, userId);
                break;
            case shared_1.MessageId.LEAVE_ROOM_REQ:
                await this.handleLeaveRoom(msg, userId, roomId);
                break;
            case shared_1.MessageId.PLAYER_ACTION:
            case shared_1.MessageId.CHAT_MESSAGE:
                await this.handleRoomMessage(msg, userId, roomId);
                break;
            default:
                this.logger.warn(`Unhandled msgId: ${msg.msgId}`);
        }
    }
    async handleCreateRoom(msg, userId) {
        const { roomId, gameType, maxPlayers = 10, config = {} } = msg.payload;
        // 创建 ClientProxy
        const client = new client_proxy_1.ClientProxy(userId, msg.connectionId, msg.gatewayId, this.redis, this.workerId);
        // 使用 Gateway 传来的 roomId，如果没有则生成新的
        const actualRoomId = roomId || `room_${(0, uuid_1.v4)()}`;
        const room = await this.roomManager.createRoom(actualRoomId, gameType, maxPlayers, config, client);
        if (room) {
            // 创建者加入房间
            await this.roomManager.joinRoom(room, client, config);
            const response = {
                type: 'client-response',
                requestId: msg.requestId,
                workerId: this.workerId,
                connectionId: msg.connectionId,
                msgId: shared_1.MessageId.CREATE_ROOM_RES,
                payload: { roomId: actualRoomId, gameType },
                timestamp: Date.now(),
            };
            await this.sendToGateway(msg.gatewayId, response);
        }
        else {
            const response = {
                type: 'client-response',
                requestId: msg.requestId,
                workerId: this.workerId,
                connectionId: msg.connectionId,
                msgId: shared_1.MessageId.ERROR,
                payload: { error: 'Failed to create room' },
                timestamp: Date.now(),
            };
            await this.sendToGateway(msg.gatewayId, response);
        }
    }
    async handleJoinRoom(msg, userId) {
        const { roomId, options = {} } = msg.payload;
        const room = this.roomManager.getRoom(roomId);
        if (!room) {
            const response = {
                type: 'client-response',
                requestId: msg.requestId,
                workerId: this.workerId,
                connectionId: msg.connectionId,
                msgId: shared_1.MessageId.ERROR,
                payload: { error: 'Room not found' },
                timestamp: Date.now(),
            };
            await this.sendToGateway(msg.gatewayId, response);
            return;
        }
        const client = new client_proxy_1.ClientProxy(userId, msg.connectionId, msg.gatewayId, this.redis, this.workerId);
        const success = await this.roomManager.joinRoom(room, client, options);
        const response = {
            type: 'client-response',
            requestId: msg.requestId,
            workerId: this.workerId,
            connectionId: msg.connectionId,
            msgId: shared_1.MessageId.JOIN_ROOM_RES,
            payload: success ? { roomId } : { error: 'Failed to join room' },
            timestamp: Date.now(),
        };
        await this.sendToGateway(msg.gatewayId, response);
    }
    async handleLeaveRoom(msg, userId, roomId) {
        const room = this.roomManager.getRoom(roomId);
        if (room) {
            await this.roomManager.leaveRoom(room, userId, 'user-request');
        }
        const response = {
            type: 'client-response',
            requestId: msg.requestId,
            workerId: this.workerId,
            connectionId: msg.connectionId,
            msgId: shared_1.MessageId.LEAVE_ROOM_RES,
            payload: { roomId },
            timestamp: Date.now(),
        };
        await this.sendToGateway(msg.gatewayId, response);
    }
    async handleRoomMessage(msg, userId, roomId) {
        const room = this.roomManager.getRoom(roomId);
        if (!room) {
            this.logger.warn(`Room not found: ${roomId}`);
            return;
        }
        const client = room.getPlayer(userId);
        if (!client) {
            this.logger.warn(`User ${userId} not in room ${roomId}`);
            return;
        }
        // 将消息传递给房间处理
        await room.onMessage(client, msg.msgId, msg.payload);
    }
    async handleClientDisconnect(msg) {
        const userId = msg.userId;
        // 从所有房间中移除用户
        for (const [roomId, room] of this.roomManager.getAllRooms()) {
            if (room.getPlayer(userId)) {
                await this.roomManager.leaveRoom(room, userId, 'disconnected');
            }
        }
    }
    async sendToGateway(gatewayId, message) {
        const channel = shared_1.RedisChannels.rpcGateway(gatewayId);
        await this.redis.publish(channel, message);
    }
};
exports.MessageHandlerService = MessageHandlerService;
exports.MessageHandlerService = MessageHandlerService = MessageHandlerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [redis_service_1.RedisService,
        config_service_1.ConfigService,
        room_manager_service_1.RoomManagerService,
        auth_service_1.AuthService])
], MessageHandlerService);
//# sourceMappingURL=message-handler.service.js.map
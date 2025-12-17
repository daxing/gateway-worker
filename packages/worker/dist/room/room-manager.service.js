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
var RoomManagerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoomManagerService = void 0;
const common_1 = require("@nestjs/common");
const shared_1 = require("@gw/shared");
const config_service_1 = require("../config/config.service");
const redis_service_1 = require("../redis/redis.service");
/**
 * 房间管理器
 */
let RoomManagerService = RoomManagerService_1 = class RoomManagerService {
    configService;
    redisService;
    logger = new common_1.Logger(RoomManagerService_1.name);
    rooms = new Map();
    roomTypes = new Map();
    constructor(configService, redisService) {
        this.configService = configService;
        this.redisService = redisService;
    }
    /**
     * 注册房间类型
     */
    registerRoomType(gameType, roomClass) {
        this.roomTypes.set(gameType, roomClass);
        this.logger.log(`Room type registered: ${gameType}`);
    }
    /**
     * 创建房间
     */
    async createRoom(roomId, gameType, maxPlayers, config, creatorClient) {
        // 检查房间数量限制
        if (this.rooms.size >= this.configService.maxRooms) {
            this.logger.warn('Max rooms reached');
            return null;
        }
        // 获取房间类型
        const RoomClass = this.roomTypes.get(gameType);
        if (!RoomClass) {
            this.logger.warn(`Unknown game type: ${gameType}`);
            return null;
        }
        // 创建房间实例
        const room = new RoomClass(roomId, gameType, maxPlayers, config);
        try {
            // 调用onCreate
            await room.onCreate(config);
            room.status = 'waiting';
            // 存储房间
            this.rooms.set(roomId, room);
            // 更新Redis
            await this.updateRoomInRedis(room);
            // 更新统计
            await this.updateStats();
            this.logger.log(`Room created: ${roomId}, type: ${gameType}`);
            return room;
        }
        catch (error) {
            this.logger.error(`Failed to create room: ${error}`);
            return null;
        }
    }
    /**
     * 获取房间
     */
    getRoom(roomId) {
        return this.rooms.get(roomId);
    }
    /**
     * 玩家加入房间
     */
    async joinRoom(room, client, options = {}) {
        // 检查房间状态
        if (room.status === 'disposed') {
            return false;
        }
        // 检查人数
        if (room.getPlayerCount() >= room.maxPlayers) {
            return false;
        }
        // 验证
        const canJoin = await room.onAuth(client, options);
        if (!canJoin) {
            return false;
        }
        // 添加玩家
        const playerInfo = {
            userId: client.userId,
            joinedAt: Date.now(),
        };
        room.addPlayer(client, playerInfo);
        // 更新Redis房间成员
        await this.redisService.client.hset(shared_1.RedisKeys.roomMembers(room.roomId), client.userId, JSON.stringify({
            gatewayId: client.gatewayId,
            connectionId: client.connectionId,
            joinedAt: Date.now(),
        }));
        // 通知Gateway更新用户房间状态
        await this.notifyUserJoinedRoom(client, room.roomId);
        // 调用onJoin
        await room.onJoin(client, options);
        // 更新房间状态
        if (room.status === 'waiting' && room.getPlayerCount() >= 2) {
            room.status = 'active';
        }
        // 更新统计
        await this.updateStats();
        this.logger.log(`Player ${client.userId} joined room ${room.roomId}`);
        return true;
    }
    /**
     * 玩家离开房间
     */
    async leaveRoom(room, userId, reason) {
        const client = room.getPlayer(userId);
        if (!client)
            return;
        // 调用onLeave
        await room.onLeave(client, reason);
        // 移除玩家
        room.removePlayer(userId);
        // 更新Redis
        await this.redisService.client.hdel(shared_1.RedisKeys.roomMembers(room.roomId), userId);
        await this.redisService.client.del(shared_1.RedisKeys.userRoom(userId));
        // 通知Gateway
        await this.notifyUserLeftRoom(client, room.roomId, reason);
        // 检查是否需要销毁房间
        if (room.getPlayerCount() === 0 && room.autoDispose) {
            await this.disposeRoom(room.roomId);
        }
        else {
            // 更新房间状态
            if (room.status === 'active' && room.getPlayerCount() < 2) {
                room.status = 'paused';
            }
        }
        // 更新统计
        await this.updateStats();
        this.logger.log(`Player ${userId} left room ${room.roomId}, reason: ${reason}`);
    }
    /**
     * 销毁房间
     */
    async disposeRoom(roomId) {
        const room = this.rooms.get(roomId);
        if (!room)
            return;
        // 通知所有玩家房间关闭
        for (const [userId, client] of room.players) {
            await client.send(shared_1.MessageId.ROOM_CLOSING, { reason: 'disposed' });
            await this.notifyUserLeftRoom(client, roomId, 'room-disposed');
        }
        // 调用onDispose
        await room.dispose();
        // 从内存移除
        this.rooms.delete(roomId);
        // 清理Redis
        await this.cleanupRoomInRedis(roomId, room.gameType);
        // 更新统计
        await this.updateStats();
        this.logger.log(`Room disposed: ${roomId}`);
    }
    /**
     * 处理客户端断开
     */
    async handleDisconnect(roomId, userId) {
        const room = this.rooms.get(roomId);
        if (room) {
            await this.leaveRoom(room, userId, 'disconnected');
        }
    }
    /**
     * 更新Redis中的房间信息
     */
    async updateRoomInRedis(room) {
        const roomInfo = {
            roomId: room.roomId,
            gameType: room.gameType,
            playerCount: room.getPlayerCount(),
            maxPlayers: room.maxPlayers,
            status: room.status,
            workerId: this.configService.workerId,
            createdAt: room.createdAt,
        };
        await this.redisService.client.set(shared_1.RedisKeys.roomState(room.roomId), JSON.stringify(roomInfo));
        await this.redisService.client.sadd(shared_1.RedisKeys.roomsAll(), room.roomId);
        await this.redisService.client.sadd(shared_1.RedisKeys.roomsByType(room.gameType), room.roomId);
    }
    /**
     * 清理Redis中的房间数据
     */
    async cleanupRoomInRedis(roomId, gameType) {
        await this.redisService.client.del(shared_1.RedisKeys.roomWorker(roomId));
        await this.redisService.client.del(shared_1.RedisKeys.roomMembers(roomId));
        await this.redisService.client.del(shared_1.RedisKeys.roomState(roomId));
        await this.redisService.client.srem(shared_1.RedisKeys.roomsAll(), roomId);
        await this.redisService.client.srem(shared_1.RedisKeys.roomsByType(gameType), roomId);
    }
    /**
     * 通知Gateway用户加入房间
     */
    async notifyUserJoinedRoom(client, roomId) {
        const message = {
            type: 'user-joined-room',
            workerId: this.configService.workerId,
            connectionId: client.connectionId,
            userId: client.userId,
            roomId,
            timestamp: Date.now(),
        };
        await this.redisService.publish(shared_1.RedisChannels.rpcGateway(client.gatewayId), message);
    }
    /**
     * 通知Gateway用户离开房间
     */
    async notifyUserLeftRoom(client, roomId, reason) {
        const message = {
            type: 'user-left-room',
            workerId: this.configService.workerId,
            connectionId: client.connectionId,
            userId: client.userId,
            roomId,
            reason,
            timestamp: Date.now(),
        };
        await this.redisService.publish(shared_1.RedisChannels.rpcGateway(client.gatewayId), message);
    }
    /**
     * 更新Worker统计信息
     */
    async updateStats() {
        let playerCount = 0;
        for (const room of this.rooms.values()) {
            playerCount += room.getPlayerCount();
        }
        await this.redisService.updateStats(this.rooms.size, playerCount);
    }
    /**
     * 获取所有房间
     */
    getAllRooms() {
        return this.rooms;
    }
    /**
     * 获取房间数量
     */
    getRoomCount() {
        return this.rooms.size;
    }
};
exports.RoomManagerService = RoomManagerService;
exports.RoomManagerService = RoomManagerService = RoomManagerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_service_1.ConfigService,
        redis_service_1.RedisService])
], RoomManagerService);
//# sourceMappingURL=room-manager.service.js.map
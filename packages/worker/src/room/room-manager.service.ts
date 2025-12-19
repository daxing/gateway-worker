import { Injectable, Logger, Type } from '@nestjs/common';
import {
  RedisKeys,
  RedisChannels,
  MessageId,
  WorkerToGatewayMessage,
  PlayerInfo,
} from '@gw/shared';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { GameRoom } from './game-room';
import { ClientProxy } from './client-proxy';

/**
 * 房间管理器
 */
@Injectable()
export class RoomManagerService {
  private readonly logger = new Logger(RoomManagerService.name);

  private rooms = new Map<string, GameRoom>();
  private roomTypes = new Map<string, Type<GameRoom>>();

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
  ) {}

  /**
   * 注册房间类型
   */
  registerRoomType(gameType: string, roomClass: Type<GameRoom>): void {
    this.roomTypes.set(gameType, roomClass);
    this.logger.log(`Room type registered: ${gameType}`);
  }

  /**
   * 获取所有已注册的房间类型
   */
  getRegisteredGameTypes(): string[] {
    return Array.from(this.roomTypes.keys());
  }

  /**
   * 创建房间
   */
  async createRoom(
    roomId: string,
    gameType: string,
    maxPlayers: number,
    config: Record<string, unknown>,
    creatorClient: ClientProxy,
  ): Promise<GameRoom | null> {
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
    } catch (error) {
      this.logger.error(`Failed to create room: ${error}`);
      return null;
    }
  }

  /**
   * 获取房间
   */
  getRoom(roomId: string): GameRoom | undefined {
    return this.rooms.get(roomId);
  }

  /**
   * 玩家加入房间
   */
  async joinRoom(
    room: GameRoom,
    client: ClientProxy,
    options: Record<string, unknown> = {},
  ): Promise<boolean> {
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
    const playerInfo: PlayerInfo = {
      userId: client.userId,
      joinedAt: Date.now(),
    };
    room.addPlayer(client, playerInfo);

    // 更新Redis房间成员
    await this.redisService.client.hset(
      RedisKeys.roomMembers(room.roomId),
      client.userId,
      JSON.stringify({
        gatewayId: client.gatewayId,
        connectionId: client.connectionId,
        joinedAt: Date.now(),
      }),
    );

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
  async leaveRoom(room: GameRoom, userId: string, reason: string): Promise<void> {
    const client = room.getPlayer(userId);
    if (!client) return;

    // 调用onLeave
    await room.onLeave(client, reason);

    // 移除玩家
    room.removePlayer(userId);

    // 更新Redis
    await this.redisService.client.hdel(RedisKeys.roomMembers(room.roomId), userId);
    await this.redisService.client.del(RedisKeys.userRoom(userId));

    // 通知Gateway
    await this.notifyUserLeftRoom(client, room.roomId, reason);

    // 检查是否需要销毁房间
    if (room.getPlayerCount() === 0 && room.autoDispose) {
      await this.disposeRoom(room.roomId);
    } else {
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
  async disposeRoom(roomId: string): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room) return;

    // 通知所有玩家房间关闭
    for (const [userId, client] of room.players) {
      await client.send(MessageId.ROOM_CLOSING, { reason: 'disposed' });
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
  async handleDisconnect(roomId: string, userId: string): Promise<void> {
    const room = this.rooms.get(roomId);
    if (room) {
      await this.leaveRoom(room, userId, 'disconnected');
    }
  }

  /**
   * 更新Redis中的房间信息
   */
  private async updateRoomInRedis(room: GameRoom): Promise<void> {
    const roomInfo = {
      roomId: room.roomId,
      gameType: room.gameType,
      playerCount: room.getPlayerCount(),
      maxPlayers: room.maxPlayers,
      status: room.status,
      workerId: this.configService.workerId,
      createdAt: room.createdAt,
    };

    await this.redisService.client.set(
      RedisKeys.roomState(room.roomId),
      JSON.stringify(roomInfo),
    );
    await this.redisService.client.sadd(RedisKeys.roomsAll(), room.roomId);
    await this.redisService.client.sadd(RedisKeys.roomsByType(room.gameType), room.roomId);
  }

  /**
   * 清理Redis中的房间数据
   */
  private async cleanupRoomInRedis(roomId: string, gameType: string): Promise<void> {
    await this.redisService.client.del(RedisKeys.roomWorker(roomId));
    await this.redisService.client.del(RedisKeys.roomMembers(roomId));
    await this.redisService.client.del(RedisKeys.roomState(roomId));
    await this.redisService.client.srem(RedisKeys.roomsAll(), roomId);
    await this.redisService.client.srem(RedisKeys.roomsByType(gameType), roomId);
  }

  /**
   * 通知Gateway用户加入房间
   */
  private async notifyUserJoinedRoom(client: ClientProxy, roomId: string): Promise<void> {
    const message: WorkerToGatewayMessage = {
      type: 'user-joined-room',
      workerId: this.configService.workerId,
      connectionId: client.connectionId,
      userId: client.userId,
      roomId,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcGateway(client.gatewayId), message);
  }

  /**
   * 通知Gateway用户离开房间
   */
  private async notifyUserLeftRoom(
    client: ClientProxy,
    roomId: string,
    reason: string,
  ): Promise<void> {
    const message: WorkerToGatewayMessage = {
      type: 'user-left-room',
      workerId: this.configService.workerId,
      connectionId: client.connectionId,
      userId: client.userId,
      roomId,
      reason,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcGateway(client.gatewayId), message);
  }

  /**
   * 更新Worker统计信息
   */
  private async updateStats(): Promise<void> {
    let playerCount = 0;
    for (const room of this.rooms.values()) {
      playerCount += room.getPlayerCount();
    }

    await this.redisService.updateStats(this.rooms.size, playerCount);
  }

  /**
   * 获取所有房间
   */
  getAllRooms(): Map<string, GameRoom> {
    return this.rooms;
  }

  /**
   * 获取房间数量
   */
  getRoomCount(): number {
    return this.rooms.size;
  }
}

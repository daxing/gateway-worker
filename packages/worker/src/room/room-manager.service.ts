import { Injectable, Logger, Type, OnModuleInit } from '@nestjs/common';
import {
  RedisKeys,
  RedisChannels,
  MessageType,
  WorkerToGatewayMessage,
  PlayerInfo,
  RoomSnapshot,
  AuthContext,
  ServerError,
} from '@roomkit/core';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { GameRoom } from './game-room';
import { ClientProxy } from './client-proxy';
import { RoomPersistenceService } from './room-persistence.service';

// 使用 TYPE import 避免循环依赖
import type { RoomMigrationService } from '../migration/room-migration.service.js';

/**
 * 房间管理器
 */
@Injectable()
export class RoomManagerService implements OnModuleInit {
  private readonly logger = new Logger(RoomManagerService.name);

  private rooms = new Map<string, GameRoom>();
  private roomTypes = new Map<string, Type<GameRoom>>();

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly persistenceService: RoomPersistenceService,
  ) {}

  private migrationService?: RoomMigrationService;

  /**
   * 设置 MigrationService（从 MigrationModule 调用）
   */
  setMigrationService(migrationService: RoomMigrationService): void {
    this.migrationService = migrationService;
  }

  /**
   * 模块初始化，清理孤儿房间数据
   */
  async onModuleInit(): Promise<void> {
    this.logger.log('Initializing room manager and cleaning orphan rooms...');
    await this.cleanOrphanRooms();
    
    // 启动定期清理任务（每5分钟执行一次）
    setInterval(async () => {
      try {
        await this.cleanOrphanRooms();
      } catch (error) {
        this.logger.error('Failed to clean orphan rooms:', error);
      }
    }, 5 * 60 * 1000); // 5分钟
  }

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

      // 设置持久化回调
      room.persistenceCallback = (event) => {
        this.persistenceService.recordEvent(roomId, event);
      };

      // 启动持久化
      await this.persistenceService.startPersistence(roomId, () => room.getState());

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
   * 
   * 认证流程（Colyseus 风格）：
   * 1. 如果房间类定义了 static onAuth，先调用静态认证
   * 2. 调用实例的 onAuth 方法
   * 3. 两者都通过后才允许加入
   * 
   * @param room 目标房间
   * @param client 客户端代理
   * @param options 加入选项
   * @param context 认证上下文（可选）
   */
  async joinRoom(
    room: GameRoom,
    client: ClientProxy,
    options: Record<string, unknown> = {},
    context?: AuthContext,
  ): Promise<boolean> {
    // 确保有 userId（必须在 Gateway 层 gw:auth 中设置）
    if (!client.userId) {
      this.logger.warn(`Cannot join room: userId not set. User must authenticate via gw:auth first.`);
      return false;
    }

    // 检查房间状态
    if (room.status === 'disposed') {
      return false;
    }

    // 检查人数
    if (room.playerCount >= room.maxPlayers) {
      return false;
    }

    // 构建认证上下文
    const authContext: AuthContext = context || {
      connectionId: client.connectionId,
      gatewayId: client.gatewayId,
      timestamp: Date.now(),
    };

    // 1. 静态认证（如果定义了）- 只验证权限，不设置 userId
    const RoomClass = room.constructor as typeof GameRoom;
    let staticAuthData: unknown = undefined;
    
    if (RoomClass.onAuth !== GameRoom.onAuth) {
      try {
        const token = (options as { token?: string }).token || '';
        staticAuthData = await RoomClass.onAuth(token, options, authContext);
        if (!staticAuthData) {
          this.logger.debug(`Static onAuth rejected: ${client.userId}`);
          return false;
        }
        // 将认证数据附加到 client.auth（排除 userId）
        if (typeof staticAuthData === 'object' && staticAuthData !== null) {
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          const { userId: _, ...authData } = staticAuthData as Record<string, unknown>;
          client.auth = authData;
        } else {
          client.auth = staticAuthData;
        }
      } catch (error) {
        if (error instanceof ServerError) {
          await client.send(MessageType.ERROR, {
            code: error.code,
            message: error.message,
          });
        }
        this.logger.debug(`Static onAuth error: ${error}`);
        return false;
      }
    }

    // 2. 实例认证 - 只验证权限，不设置 userId
    try {
      const instanceAuthResult = await room.onAuth(client, options, authContext);
      if (!instanceAuthResult) {
        this.logger.debug(`Instance onAuth rejected: ${client.userId}`);
        return false;
      }
      
      // 合并认证数据到 client.auth（排除 userId）
      if (typeof instanceAuthResult === 'object' && instanceAuthResult !== null) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { userId: _, ...authData } = instanceAuthResult as Record<string, unknown>;
        const existingAuth = (typeof client.auth === 'object' && client.auth !== null) 
          ? client.auth as Record<string, unknown>
          : {};
        client.auth = { ...existingAuth, ...authData };
      }
    } catch (error) {
      if (error instanceof ServerError) {
        await client.send(MessageType.ERROR, {
          code: error.code,
          message: error.message,
        });
      }
      this.logger.debug(`Instance onAuth error: ${error}`);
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

    // 调用onJoin，传入认证数据
    await room.onJoin(client, options, staticAuthData);

    // 更新房间状态
    if (room.status === 'waiting' && room.playerCount >= 2) {
      room.status = 'active';
    }

    // 更新 Redis 中的房间信息（玩家数、状态等）
    await this.updateRoomInRedis(room);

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
    if (room.playerCount === 0 && room.autoDispose) {
      await this.disposeRoom(room.roomId);
    } else {
      // 更新房间状态
      if (room.status === 'active' && room.playerCount < 2) {
        room.status = 'paused';
      }
      // 更新 Redis 中的房间信息
      await this.updateRoomInRedis(room);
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
      await client.send(MessageType.ROOM_CLOSING, { reason: 'disposed' });
      await this.notifyUserLeftRoom(client, roomId, 'room-disposed');
    }

    // 调用onDispose
    await room.dispose();

    // 停止持久化
    await this.persistenceService.stopPersistence(roomId);

    // 从内存移除
    this.rooms.delete(roomId);

    // 清理Redis（包括持久化数据）
    await this.cleanupRoomInRedis(roomId, room.gameType);
    await this.persistenceService.cleanupRoomData(roomId);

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
      playerCount: room.playerCount,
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
    // 获取房间信息（包含 gameType）
    const room = this.rooms.get(roomId);
    const gameType = room?.gameType || 'unknown';
    
    const message: WorkerToGatewayMessage = {
      type: 'user-joined-room',
      workerId: this.configService.workerId,
      connectionId: client.connectionId,
      userId: client.userId,
      roomId,
      payload: {
        gameType, // 传递房间类型给 Gateway
      },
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
      playerCount += room.playerCount;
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

  // ============ 迁移相关方法 ============

  /**
   * 从快照创建房间（用于迁移恢复）
   */
  async createRoomFromSnapshot(snapshot: RoomSnapshot): Promise<GameRoom | null> {
    // 获取房间类型
    const RoomClass = this.roomTypes.get(snapshot.gameType);
    if (!RoomClass) {
      this.logger.warn(`Unknown game type for migration: ${snapshot.gameType}`);
      return null;
    }

    // 创建房间实例
    const room = new RoomClass(
      snapshot.roomId,
      snapshot.gameType,
      snapshot.maxPlayers,
      snapshot.config,
    );

    // 设置创建时间为原始时间
    (room as any).createdAt = snapshot.createdAt;

    // 存储房间
    this.rooms.set(snapshot.roomId, room);

    // 更新Redis（使用当前Worker ID）
    await this.updateRoomInRedis(room);

    this.logger.log(`Room created from snapshot: ${snapshot.roomId}`);
    return room;
  }

  /**
   * 重建客户端代理（用于迁移恢复）
   */
  async rebuildClientProxy(
    room: GameRoom,
    userId: string,
    gatewayId: string,
    connectionId: string,
    playerInfo: PlayerInfo,
  ): Promise<void> {
    // 创建新的 ClientProxy
    const client = new ClientProxy(
      userId,
      gatewayId,
      connectionId,
      this.redisService,
      this.configService.workerId,
    );
    client.roomId = room.roomId;

    // 添加到房间
    room.players.set(userId, client);
    room.playerInfos.set(userId, playerInfo);

    // 更新 Redis 房间成员
    await this.redisService.client.hset(
      RedisKeys.roomMembers(room.roomId),
      userId,
      JSON.stringify({
        gatewayId,
        connectionId,
        joinedAt: playerInfo.joinedAt,
      }),
    );

    // 更新 Redis 用户房间映射
    await this.redisService.client.set(
      RedisKeys.userRoom(userId),
      room.roomId,
    );

    this.logger.debug(`Rebuilt client proxy for user ${userId} in room ${room.roomId}`);
  }

  /**
   * 移除房间（不通知玩家，用于迁移清理）
   */
  removeRoomSilently(roomId: string): void {
    this.rooms.delete(roomId);
  }

  /**
   * 清理孤儿房间数据
   * 检查Redis中的房间数据，如果对应的Worker不是当前Worker或房间实例不存在，则清理
   */
  private async cleanOrphanRooms(): Promise<void> {
    try {
      // 获取所有房间键
      const roomKeys = await this.redisService.client.keys('gw:room:*:worker');
      const orphanRooms: string[] = [];

      for (const roomWorkerKey of roomKeys) {
        const roomId = roomWorkerKey.split(':')[2]; // 从 "gw:room:xxx:worker" 提取房间ID
        const assignedWorkerId = await this.redisService.client.get(roomWorkerKey);

        // 检查是否是当前Worker负责的房间
        if (assignedWorkerId === this.configService.workerId) {
          // 检查本地是否有房间实例
          if (!this.rooms.has(roomId)) {
            orphanRooms.push(roomId);
          }
        }
      }

      // 清理孤儿房间
      if (orphanRooms.length > 0) {
        this.logger.warn(`Found ${orphanRooms.length} orphan rooms, cleaning up: ${orphanRooms.join(', ')}`);
        
        for (const roomId of orphanRooms) {
          await this.cleanRoomData(roomId);
        }

        this.logger.log(`Cleaned up ${orphanRooms.length} orphan rooms`);
      }
    } catch (error) {
      this.logger.error('Error during orphan room cleanup:', error);
    }
  }

  /**
   * 清理指定房间的所有Redis数据
   */
  async cleanRoomData(roomId: string): Promise<void> {
    try {
      const keys = [
        RedisKeys.roomWorker(roomId),
        RedisKeys.roomMembers(roomId),
        RedisKeys.roomState(roomId),
      ];

      // 获取房间成员，清理用户房间映射
      try {
        const members = await this.redisService.client.hgetall(RedisKeys.roomMembers(roomId));
        for (const userId of Object.keys(members)) {
          await this.redisService.client.del(RedisKeys.userRoom(userId));
        }
      } catch (error) {
        // 忽略成员清理错误
      }

      // 删除房间相关键
      await this.redisService.client.del(...keys);
      
      this.logger.log(`Cleaned room data for ${roomId}`);
    } catch (error) {
      this.logger.error(`Failed to clean room data for ${roomId}:`, error);
    }
  }

  /**
   */
  removeRoom(roomId: string): void {
    this.rooms.delete(roomId);
  }

  /**
   * 获取总玩家数
   */
  getTotalPlayerCount(): number {
    let total = 0;
    for (const room of this.rooms.values()) {
      total += room.playerCount;
    }
    return total;
  }

  /**
   * 从快照恢复房间（用于迁移）
   */
  async restoreRoom(snapshot: any): Promise<GameRoom | null> {
    const { roomId, state } = snapshot;

    // 检查房间是否已存在
    if (this.rooms.has(roomId)) {
      this.logger.warn(`Room ${roomId} already exists, cannot restore`);
      return null;
    }

    // 检查房间数量限制
    if (this.rooms.size >= this.configService.maxRooms) {
      this.logger.warn('Max rooms reached, cannot restore');
      return null;
    }

    // 获取房间类型
    const gameType = state.gameType || snapshot.gameType;
    const RoomClass = this.roomTypes.get(gameType);
    if (!RoomClass) {
      this.logger.warn(`Unknown game type: ${gameType}, cannot restore`);
      return null;
    }

    try {
      // 创建房间实例
      const room = new RoomClass(
        roomId,
        gameType,
        state.maxPlayers || 4,
        snapshot.config || {},
      );

      // 标记为迁移恢复
      room.sourceWorkerId = snapshot.workerId;

      // 恢复房间状态
      room.restoreFromSnapshot(snapshot);

      // 调用迁移完成钩子
      await room.onMigrationComplete();

      // 存储房间
      this.rooms.set(roomId, room);

      // 设置持久化回调
      room.persistenceCallback = (event) => {
        this.persistenceService.recordEvent(roomId, event);
      };

      // 启动持久化
      await this.persistenceService.startPersistence(roomId, () => room.getState());

      // 更新Redis
      await this.updateRoomInRedis(room);

      // 更新统计
      await this.updateStats();

      this.logger.log(
        `Room restored: ${roomId}, type: ${gameType}, from worker: ${snapshot.workerId}`,
      );
      
      return room;
    } catch (error) {
      this.logger.error(`Failed to restore room ${roomId}:`, error);
      return null;
    }
  }
}

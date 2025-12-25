import { Injectable, Logger } from '@nestjs/common';
import { v4 as uuid } from 'uuid';
import {
  MessageId,
  isRoomManagementMessage,
  RedisChannels,
  RedisKeys,
  ClientMessage,
  GatewayToWorkerMessage,
  AuthRequestSchema,
  CreateRoomRequestSchema,
  JoinRoomRequestSchema,
  JoinOrCreateRequestSchema,
  Connection,
} from '@gw/core';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { ConnectionService } from '../connection/connection.service';

@Injectable()
export class MessageRouterService {
  private readonly logger = new Logger(MessageRouterService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly connectionService: ConnectionService,
  ) {}

  /**
   * 处理客户端消息
   */
  async handleMessage(connection: Connection, message: ClientMessage): Promise<void> {
    const { msgId, payload } = message;

    // 更新活动时间
    this.connectionService.touch(connection.id);

    // 鉴权消息：转发到Worker
    if (msgId === MessageId.AUTH_REQ) {
      await this.handleAuthRequest(connection, payload);
      return;
    }

    // 心跳消息：Gateway直接处理
    if (msgId === MessageId.HEARTBEAT) {
      const heartbeatPayload = payload as { timestamp: number };
      this.connectionService.send(connection.id, MessageId.HEARTBEAT_ACK, {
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
    if (isRoomManagementMessage(msgId)) {
      await this.handleRoomManagement(connection, msgId, payload, message.roomId);
      return;
    }

    // 游戏逻辑消息：转发到Worker
    // 多房间模式：必须指定 roomId
    // 单房间兼容：如果只在一个房间，可以不指定
    this.logger.debug(`[GameMsg] msgId=${msgId}, message.roomId=${message.roomId}, connection.rooms.size=${connection.rooms?.size}, rooms=[${connection.rooms ? [...connection.rooms].join(',') : 'undefined'}]`);
    
    const targetRoomId = message.roomId || (connection.rooms?.size === 1 ? [...connection.rooms][0] : undefined);
    
    if (!targetRoomId) {
      this.logger.warn(`[GameMsg] ROOM_ID_REQUIRED: msgId=${msgId}`);
      this.sendError(connection.id, 'ROOM_ID_REQUIRED');
      return;
    }
    
    if (!connection.rooms?.has(targetRoomId)) {
      this.logger.warn(`[GameMsg] NOT_IN_ROOM: targetRoomId=${targetRoomId}, rooms=[${connection.rooms ? [...connection.rooms].join(',') : 'undefined'}]`);
      this.sendError(connection.id, 'NOT_IN_ROOM');
      return;
    }
    
    await this.forwardToWorker(connection, msgId, payload, targetRoomId);
  }

  /**
   * 处理鉴权请求
   */
  private async handleAuthRequest(connection: Connection, payload: unknown): Promise<void> {
    if (connection.status !== 'connected') {
      this.connectionService.send(connection.id, MessageId.AUTH_RES, {
        success: false,
        error: 'INVALID_STATE',
        serverTime: Date.now(),
      });
      return;
    }

    // 验证请求格式
    const parseResult = AuthRequestSchema.safeParse(payload);
    if (!parseResult.success) {
      this.connectionService.send(connection.id, MessageId.AUTH_RES, {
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
      this.connectionService.send(connection.id, MessageId.AUTH_RES, {
        success: false,
        error: 'NO_WORKER_AVAILABLE',
        serverTime: Date.now(),
      });
      return;
    }

    // 转发鉴权请求到Worker
    const message: GatewayToWorkerMessage = {
      type: 'auth',
      requestId: uuid(),
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      msgId: MessageId.AUTH_REQ,
      payload: parseResult.data,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }

  /**
   * 处理房间管理消息
   */
  private async handleRoomManagement(
    connection: Connection,
    msgId: number,
    payload: unknown,
    roomId?: string,
  ): Promise<void> {
    switch (msgId) {
      case MessageId.CREATE_ROOM_REQ:
        await this.handleCreateRoom(connection, payload);
        break;
      case MessageId.JOIN_ROOM_REQ:
        await this.handleJoinRoom(connection, payload);
        break;
      case MessageId.LEAVE_ROOM_REQ:
        await this.handleLeaveRoom(connection, payload, roomId);
        break;
      case MessageId.JOIN_OR_CREATE_REQ:
        await this.handleJoinOrCreate(connection, payload);
        break;
      default:
        this.sendError(connection.id, 'UNKNOWN_MESSAGE');
    }
  }

  /**
   * 创建房间
   */
  private async handleCreateRoom(connection: Connection, payload: unknown): Promise<void> {
    const parseResult = CreateRoomRequestSchema.safeParse(payload);
    if (!parseResult.success) {
      this.connectionService.send(connection.id, MessageId.CREATE_ROOM_RES, {
        success: false,
        error: 'INVALID_PAYLOAD',
      });
      return;
    }

    const { roomId: customRoomId, gameType, maxPlayers, config } = parseResult.data;

    // 使用客户端指定的房间号，或自动生成
    const roomId = customRoomId || `room_${uuid().substring(0, 8)}`;

    // 选择合适的Worker
    const workerId = await this.selectWorker(gameType);
    if (!workerId) {
      this.connectionService.send(connection.id, MessageId.CREATE_ROOM_RES, {
        success: false,
        error: 'NO_WORKER_AVAILABLE',
      });
      return;
    }

    // 使用 SETNX 原子操作：只有当 key 不存在时才设置成功
    // 这样可以防止并发创建相同房间号的竞态条件
    const setResult = await this.redisService.client.setnx(
      RedisKeys.roomWorker(roomId),
      workerId,
    );

    if (setResult === 0) {
      // key 已存在，说明房间已被创建
      this.connectionService.send(connection.id, MessageId.CREATE_ROOM_RES, {
        success: false,
        error: 'ROOM_ALREADY_EXISTS',
      });
      return;
    }

    // 转发创建请求到Worker
    const message: GatewayToWorkerMessage = {
      type: 'client-message',
      requestId: uuid(),
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      userId: connection.userId,
      roomId,
      msgId: MessageId.CREATE_ROOM_REQ,
      payload: { roomId, gameType, maxPlayers, config },
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }

  /**
   * 加入房间
   */
  private async handleJoinRoom(connection: Connection, payload: unknown): Promise<void> {
    const parseResult = JoinRoomRequestSchema.safeParse(payload);
    if (!parseResult.success) {
      this.connectionService.send(connection.id, MessageId.JOIN_ROOM_RES, {
        success: false,
        error: 'INVALID_PAYLOAD',
      });
      return;
    }

    const { roomId } = parseResult.data;

    // 查询房间所在Worker
    const workerId = await this.redisService.client.get(RedisKeys.roomWorker(roomId));
    if (!workerId) {
      this.connectionService.send(connection.id, MessageId.JOIN_ROOM_RES, {
        success: false,
        error: 'ROOM_NOT_FOUND',
      });
      return;
    }

    // 转发加入请求
    const message: GatewayToWorkerMessage = {
      type: 'client-message',
      requestId: uuid(),
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      userId: connection.userId,
      roomId,
      msgId: MessageId.JOIN_ROOM_REQ,
      payload: parseResult.data,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }

  /**
   * 离开房间
   * 
   * 多房间模式：需要指定要离开的 roomId
   * 单房间兼容：如果只在一个房间，可以不指定
   */
  private async handleLeaveRoom(connection: Connection, payload: unknown, messageRoomId?: string): Promise<void> {
    // 从 payload 或 message.roomId 获取要离开的房间
    const payloadRoomId = (payload as { roomId?: string })?.roomId;
    const targetRoomId = payloadRoomId || messageRoomId || 
      (connection.rooms.size === 1 ? [...connection.rooms][0] : undefined);
    
    if (!targetRoomId) {
      this.connectionService.send(connection.id, MessageId.LEAVE_ROOM_RES, {
        success: false,
        error: 'ROOM_ID_REQUIRED',
      });
      return;
    }

    if (!connection.rooms.has(targetRoomId)) {
      this.connectionService.send(connection.id, MessageId.LEAVE_ROOM_RES, {
        success: false,
        error: 'NOT_IN_ROOM',
      });
      return;
    }

    const workerId = await this.redisService.client.get(RedisKeys.roomWorker(targetRoomId));

    if (workerId) {
      const message: GatewayToWorkerMessage = {
        type: 'client-message',
        requestId: uuid(),
        gatewayId: this.configService.gatewayId,
        connectionId: connection.id,
        userId: connection.userId,
        roomId: targetRoomId,
        msgId: MessageId.LEAVE_ROOM_REQ,
        payload: { roomId: targetRoomId },
        timestamp: Date.now(),
      };

      await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
    }
  }

  /**
   * 转发消息到Worker
   * 
   * @param connection 连接
   * @param msgId 消息ID
   * @param payload 消息内容
   * @param roomId 目标房间ID
   */
  private async forwardToWorker(
    connection: Connection,
    msgId: number,
    payload: unknown,
    roomId: string,
  ): Promise<void> {
    const workerId = await this.redisService.client.get(RedisKeys.roomWorker(roomId));

    if (!workerId) {
      this.sendError(connection.id, 'ROOM_NOT_FOUND');
      return;
    }

    const message: GatewayToWorkerMessage = {
      type: 'client-message',
      requestId: uuid(),
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      userId: connection.userId,
      roomId,
      msgId,
      payload,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }

  /**
   * 选择处理鉴权的Worker
   */
  private async selectAuthWorker(): Promise<string | null> {
    const workers = await this.redisService.client.smembers(RedisKeys.workersAll());
    if (workers.length === 0) return null;
    return workers[Math.floor(Math.random() * workers.length)];
  }

  /**
   * 根据游戏类型选择Worker
   */
  private async selectWorker(gameType: string): Promise<string | null> {
    // 先尝试按游戏类型选择
    let workers = await this.redisService.client.smembers(RedisKeys.workersByType(gameType));

    // 如果没有专门的Worker，从所有Worker中选择
    if (workers.length === 0) {
      workers = await this.redisService.client.smembers(RedisKeys.workersAll());
    }

    if (workers.length === 0) return null;

    // TODO: 实现更智能的负载均衡
    return workers[Math.floor(Math.random() * workers.length)];
  }

  /**
   * 加入或创建房间（Colyseus 风格的 concurrentJoinOrCreateRoomLock）
   * 
   * 实现原理：
   * 1. 使用 HINCRBY 原子递增计数器，返回值为 1 的是第一个请求（负责创建）
   * 2. 其他请求（返回值 > 1）等待创建完成
   * 3. 创建完成后，Worker 广播通知，所有等待者自动加入
   * 4. 所有请求都发送到同一个 Worker，由 Worker 统一处理
   */
  private async handleJoinOrCreate(connection: Connection, payload: unknown): Promise<void> {
    const parseResult = JoinOrCreateRequestSchema.safeParse(payload);
    if (!parseResult.success) {
      this.connectionService.send(connection.id, MessageId.JOIN_OR_CREATE_RES, {
        success: false,
        error: 'INVALID_PAYLOAD',
      });
      return;
    }

    const { roomId, gameType, maxPlayers, config, waitTimeout = 5000 } = parseResult.data;

    // 检查房间是否已经存在
    const existingWorkerId = await this.redisService.client.get(RedisKeys.roomWorker(roomId));
    if (existingWorkerId) {
      // 房间已存在，直接加入
      await this.forwardJoinRequest(connection, roomId, existingWorkerId, true);
      return;
    }

    // 原子递增并发计数器，同时设置过期时间
    const lockKey = RedisKeys.roomCreatingLock(roomId);
    const lockTimeout = Math.ceil((waitTimeout + 5000) / 1000); // 转换为秒

    // 使用 Lua 脚本实现原子的 HINCRBY + EXPIRE
    const script = `
      local count = redis.call('HINCRBY', KEYS[1], 'count', 1)
      if count == 1 then
        redis.call('EXPIRE', KEYS[1], ARGV[1])
      end
      return count
    `;
    
    const requestCount = await this.redisService.client.eval(
      script,
      1,
      lockKey,
      lockTimeout,
    ) as number;

    this.logger.debug(`[JoinOrCreate] ${connection.id} for room ${roomId}, requestCount=${requestCount}`);

    // 选择 Worker（所有请求都发送到同一个 Worker）
    let workerId: string | null = null;
    
    if (requestCount === 1) {
      // 第一个请求，选择 Worker 并记录
      workerId = await this.selectWorker(gameType);
      if (!workerId) {
        // 清理锁
        await this.redisService.client.del(lockKey);
        this.connectionService.send(connection.id, MessageId.JOIN_OR_CREATE_RES, {
          success: false,
          error: 'NO_WORKER_AVAILABLE',
        });
        return;
      }
      await this.redisService.client.hset(lockKey, 'workerId', workerId);
      
      // 预先设置房间到 Worker 的映射
      await this.redisService.client.set(RedisKeys.roomWorker(roomId), workerId);
    } else {
      // 等待 workerId 被设置（第一个请求可能还没选好）
      // 最多等待 500ms，每 5ms 检查一次
      for (let i = 0; i < 100; i++) {
        workerId = await this.redisService.client.hget(lockKey, 'workerId');
        if (workerId) break;
        await new Promise(r => setTimeout(r, 5));
      }
      
      if (!workerId) {
        this.connectionService.send(connection.id, MessageId.JOIN_OR_CREATE_RES, {
          success: false,
          error: 'WORKER_SELECTION_TIMEOUT',
        });
        return;
      }
    }

    // 所有请求都转发到 Worker，由 Worker 统一处理
    // Worker 会：
    // - 对 requestCount=1 的请求：创建房间并加入
    // - 对 requestCount>1 的请求：等待房间创建完成后加入
    const message: GatewayToWorkerMessage = {
      type: 'client-message',
      requestId: uuid(),
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      userId: connection.userId,
      roomId,
      msgId: MessageId.JOIN_OR_CREATE_REQ,
      payload: {
        roomId,
        gameType,
        maxPlayers,
        config,
        requestCount,
        waitTimeout,
      },
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }

  /**
   * 转发加入请求（用于房间已存在时的 joinOrCreate）
   */
  private async forwardJoinRequest(
    connection: Connection,
    roomId: string,
    workerId: string,
    isJoinOrCreate: boolean,
  ): Promise<void> {
    const msgId = isJoinOrCreate ? MessageId.JOIN_OR_CREATE_REQ : MessageId.JOIN_ROOM_REQ;
    
    const message: GatewayToWorkerMessage = {
      type: 'client-message',
      requestId: uuid(),
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      userId: connection.userId,
      roomId,
      msgId,
      payload: { roomId, requestCount: 0 }, // requestCount=0 表示房间已存在，直接加入
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }

  /**
   * 发送错误消息
   */
  private sendError(connectionId: string, error: string): void {
    this.connectionService.send(connectionId, MessageId.ERROR, { error });
  }
}

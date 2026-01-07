import { Injectable, Logger } from '@nestjs/common';
import { v4 as uuid } from 'uuid';
import {
  MessageType,
  isBuiltinMessageType,
  RedisChannels,
  RedisKeys,
  ClientMessage,
  GatewayToWorkerMessage,
  AuthRequestSchema,
  CreateRoomRequestSchema,
  JoinRoomRequestSchema,
  JoinOrCreateRequestSchema,
  Connection,
  ReconnectRequest,
  ReconnectResponse,
} from '@roomkit/core';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { ConnectionService } from '../connection/connection.service';
import { SessionService } from '../session/session.service';

/**
 * 重连尝试状态接口
 */
interface ReconnectAttempt {
  connectionId: string;
  userId: string;
  roomId: string;
  gameType: string;
  workerId: string;
  attemptCount: number;
  maxAttempts: number;
  lastAttemptTime: number;
  requestId?: string;
}

@Injectable()
export class MessageRouterService {
  private readonly logger = new Logger(MessageRouterService.name);

  // 房间路由缓存 (roomId -> workerId)
  private roomRoutes = new Map<string, string>();

  // 重连尝试状态存储 (key: userId:roomId)
  private reconnectAttempts = new Map<string, ReconnectAttempt>();

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly connectionService: ConnectionService,
    private readonly sessionService: SessionService,
  ) {
    // 监听路由更新
    this.initializeRouteUpdateListener();
  }

  /**
   * 初始化路由更新监听
   */
  private initializeRouteUpdateListener(): void {
    this.redisService.onMessage(
      RedisChannels.routeUpdate(),
      (message: string) => {
        try {
          const update = JSON.parse(message);
          this.handleRouteUpdate(update);
        } catch (error) {
          this.logger.error('Failed to parse route update:', error);
        }
      },
    );
  }

  /**
   * 处理路由更新
   */
  private handleRouteUpdate(update: any): void {
    if (update.type === 'room-migrated') {
      const { roomId, oldWorkerId, newWorkerId } = update;
      
      this.logger.log(
        `Route updated: room ${roomId} migrated from ${oldWorkerId} to ${newWorkerId}`,
      );
      
      // 更新本地缓存
      this.roomRoutes.set(roomId, newWorkerId);
      
      // 通知房间内的玩家（可选）
      // 可以发送一个迁移通知，让客户端知道房间已迁移
    }
  }

  /**
   * 处理客户端消息
   * 使用字符串消息类型格式：{ type: 'gw:auth', payload: {...} }
   */
  async handleMessage(connection: Connection, message: ClientMessage): Promise<void> {
    // 提取消息类型
    const msgType = message.msgType;
    const payload = message.payload;

    // 更新活动时间
    this.connectionService.touch(connection.id);
    
    // 智能刷新session TTL（如果用户已认证）
    // 只在TTL剩余不足2分钟时才刷新，避免频繁写入
    if (connection.userId) {
      await this.sessionService.refreshSession(connection.userId, false);
    }

    // 必须有消息类型
    if (!msgType) {
      this.sendErrorByType(connection.id, 'INVALID_MESSAGE_FORMAT');
      return;
    }

    // 认证消息
    if (msgType === MessageType.AUTH) {
      await this.handleAuthRequest(connection, payload);
      return;
    }

    // 心跳消息
    if (msgType === MessageType.HEARTBEAT) {
      const heartbeatPayload = payload as { timestamp: number };
      this.connectionService.sendByType(connection.id, MessageType.HEARTBEAT_ACK, {
        timestamp: heartbeatPayload?.timestamp,
        serverTime: Date.now(),
      });
      return;
    }

    // ========== 连接层认证必须先完成 ==========
    // 所有非 auth/heartbeat 消息都要求用户已认证
    // 这确保了：
    // 1. userId 在 Gateway 层确定，不可更改
    // 2. 同一连接只有一个 userId
    // 3. Session 正确写入
    if (connection.status !== 'identified' && connection.status !== 'in-room') {
      this.sendErrorByType(connection.id, 'NOT_AUTHENTICATED');
      return;
    }

    // ========== 房间管理消息 ==========
    if (msgType === MessageType.MSG_ROOM_JOIN) {
      await this.handleJoinRoom(connection, payload);
      return;
    }
    if (msgType === MessageType.MSG_ROOM_JOIN_OR_CREATE) {
      await this.handleJoinOrCreate(connection, payload, message.token, message.reqId);
      return;
    }
    if (msgType === MessageType.ROOM_CREATE) {
      await this.handleCreateRoom(connection, payload);
      return;
    }
    if (msgType === MessageType.ROOM_LEAVE) {
      await this.handleLeaveRoom(connection, payload, message.roomId);
      return;
    }
    if (msgType === MessageType.ROOM_LIST) {
      await this.handleRoomList(connection, payload);
      return;
    }
    if (msgType === MessageType.RECONNECT) {
      await this.handleReconnect(connection, payload);
      return;
    }

    // 游戏逻辑消息：转发到Worker
    const targetRoomId = message.roomId || (connection.rooms?.size === 1 ? [...connection.rooms][0] : undefined);
    
    if (!targetRoomId) {
      this.sendErrorByType(connection.id, 'ROOM_ID_REQUIRED');
      return;
    }
    
    if (!connection.rooms?.has(targetRoomId)) {
      this.sendErrorByType(connection.id, 'NOT_IN_ROOM');
      return;
    }
    
    await this.forwardToWorkerByType(connection, msgType, payload, targetRoomId, message.token, message.reqId);
  }

  /**
   * 发送错误消息
   */
  private sendErrorByType(connectionId: string, error: string): void {
    this.connectionService.sendByType(connectionId, MessageType.ERROR, {
      error,
      serverTime: Date.now(),
    });
  }

  /**
   * 转发消息到 Worker
   */
  private async forwardToWorkerByType(
    connection: Connection,
    msgType: string,
    payload: unknown,
    roomId: string,
    token?: string,
    clientReqId?: string,
  ): Promise<void> {
    // 优先使用缓存的路由
    let workerId = this.roomRoutes.get(roomId);
    
    // 如果缓存中没有，从 Redis 查询
    if (!workerId) {
      const result = await this.redisService.client.get(RedisKeys.roomWorker(roomId));
      workerId = result || undefined;
      
      if (workerId) {
        // 更新缓存
        this.roomRoutes.set(roomId, workerId);
      }
    }

    if (!workerId) {
      this.sendErrorByType(connection.id, 'ROOM_NOT_FOUND');
      return;
    }

    const message: GatewayToWorkerMessage = {
      type: 'client-message',
      requestId: clientReqId || uuid(),  // 使用客户端的 reqId，如果没有则生成新的
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      userId: connection.userId,
      roomId,
      msgType,
      payload,
      timestamp: Date.now(),
      token,
    };

    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }

  /**
   * 处理鉴权请求
   */
  private async handleAuthRequest(connection: Connection, payload: unknown): Promise<void> {
    if (connection.status !== 'connected') {
      this.connectionService.sendByType(connection.id, MessageType.AUTH_FAIL, {
        success: false,
        error: 'INVALID_STATE',
        serverTime: Date.now(),
      });
      return;
    }

    // 验证请求格式
    const parseResult = AuthRequestSchema.safeParse(payload);
    if (!parseResult.success) {
      this.connectionService.sendByType(connection.id, MessageType.AUTH_FAIL, {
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
      this.connectionService.sendByType(connection.id, MessageType.AUTH_FAIL, {
        success: false,
        error: 'NO_WORKER_AVAILABLE',
        serverTime: Date.now(),
      });
      return;
    }

    // 转发鉴权请求到Worker
    const message: GatewayToWorkerMessage = {
      type: 'auth',  // NOTICE: 鉴权消息类型是否有必要和MessageType.AUTH一致？
      requestId: uuid(),
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      msgType: MessageType.AUTH,
      payload: parseResult.data,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }

  /**
   * 处理房间列表请求
   */
  private async handleRoomList(connection: Connection, payload: unknown): Promise<void> {
    // TODO: 实现房间列表查询
    this.connectionService.sendByType(connection.id, MessageType.MSG_ROOM_LIST_OK, {
      rooms: [],
    });
  }

  /**
   * 处理重连请求
   * 
   * 统一的重连处理策略：
   * 
   * **客户端视角**：
   * - 客户端只知道 WebSocket 断开了
   * - 无法区分是自己网络问题还是 Gateway 重启
   * - 只需发送 sessionToken，不需要指定重连类型
   * 
   * **服务端处理**：
   * - Gateway 收到重连请求时，内存中已无旧 Connection 对象
   * - 无论是客户端断连还是 Gateway 重启，处理流程相同：
   *   1. 恢复 Gateway 本地连接映射
   *   2. 通知 Worker 更新连接信息（Gateway ID + Connection ID）
   *   3. 不发送房间状态（客户端已有状态）
   * 
   * **Worker 重启场景**：
   * - 不通过重连机制处理
   * - Worker 应该有独立的容错恢复机制：
   *   - 启动时从 Redis/持久化恢复房间状态
   *   - 或延迟加载：收到消息时发现房间不存在，再恢复
   * - 对客户端和 Gateway 透明
   */
  private async handleReconnect(connection: Connection, payload: unknown): Promise<void> {
    // 只允许未认证的连接进行重连
    if (connection.status !== 'connected') {
      this.connectionService.sendByType(connection.id, MessageType.MSG_RECONNECT_FAIL, {
        success: false,
        error: 'INVALID_STATE',
      });
      return;
    }

    const request = payload as ReconnectRequest;
    if (!request?.sessionToken) {
      this.connectionService.sendByType(connection.id, MessageType.MSG_RECONNECT_FAIL, {
        success: false,
        error: 'INVALID_PAYLOAD',
      });
      return;
    }

    // 从 Redis 获取会话信息
    const session = await this.sessionService.getSessionByToken(request.sessionToken);
    if (!session) {
      this.connectionService.sendByType(connection.id, MessageType.MSG_RECONNECT_FAIL, {
        success: false,
        error: 'SESSION_NOT_FOUND',
      });
      return;
    }

    const { userId, rooms } = session;

    // 踢掉旧连接（如果存在且还活着）
    if (session.connectionId && session.gatewayId) {
      if (session.gatewayId === this.configService.gatewayId) {
        // 本地 Gateway，检查连接是否还存在
        const oldConnection = this.connectionService.getConnection(session.connectionId);
        if (oldConnection) {
          this.logger.log(`Kicking old connection ${session.connectionId} during reconnect for user ${userId}`);
          this.connectionService.removeConnection(session.connectionId, 'reconnect-elsewhere');
        }
      } else {
        // 其他 Gateway，发送踢出消息（可能 Gateway 已重启，消息会丢失，无所谓）
        const kickMessage: GatewayToWorkerMessage = {
          type: 'kick-connection',
          requestId: uuid(),
          gatewayId: this.configService.gatewayId,
          connectionId: session.connectionId,
          payload: { reason: 'reconnect-elsewhere' },
          timestamp: Date.now(),
        };
        await this.redisService.publish(RedisChannels.rpcGateway(session.gatewayId), kickMessage);
      }
    }

    // 更新连接状态
    this.connectionService.setUserId(connection.id, userId);
    this.connectionService.updateStatus(connection.id, 'identified');

    // 更新会话信息
    await this.sessionService.updateConnectionInfo(
      userId,
      this.configService.gatewayId,
      connection.id
    );

    // 恢复房间连接
    const roomsInfo: Array<{ roomId: string; gameType: string }> = [];

    for (const roomInfo of rooms) {
      const { roomId, gameType } = roomInfo;
      
      // 验证房间是否还存在
      const workerId = await this.redisService.client.get(RedisKeys.roomWorker(roomId));
      if (!workerId) {
        this.logger.warn(`Room ${roomId} not found during reconnect for user ${userId}`);
        // 房间已不存在，从会话中移除
        await this.sessionService.removeRoomFromSession(userId, roomId);
        continue;
      }

      // 更新本地连接的房间信息
      this.connectionService.addRoom(connection.id, roomId);

      // 记录重连尝试状态（首次尝试）
      const attemptKey = `${userId}:${roomId}`;
      const requestId = uuid();
      this.reconnectAttempts.set(attemptKey, {
        connectionId: connection.id,
        userId,
        roomId,
        gameType,
        workerId,
        attemptCount: 1,
        maxAttempts: 3,
        lastAttemptTime: Date.now(),
        requestId,
      });

      // 通知 Worker 更新房间成员的连接信息（轻量级通知，不发送状态）
      const updateMessage: GatewayToWorkerMessage = {
        type: 'reconnect-room',
        requestId,
        gatewayId: this.configService.gatewayId,
        connectionId: connection.id,
        userId,
        roomId,
        payload: {
          sendState: false, // 明确告知不需要发送状态
        },
        timestamp: Date.now(),
      };
      
      await this.redisService.publish(RedisChannels.rpcWorker(workerId), updateMessage);
      roomsInfo.push({ roomId, gameType });
    }

    // 发送重连成功响应
    const response: ReconnectResponse = {
      userId,
      rooms: roomsInfo,
    };

    this.connectionService.sendByType(connection.id, MessageType.MSG_RECONNECT_OK, response);
    
    // 强制刷新 session TTL（重连后重置过期时间）
    await this.sessionService.refreshSession(userId, true);
    
    this.logger.log(`User ${userId} reconnected successfully, rejoined ${roomsInfo.length} rooms`);
  }

  /**
   * 重试重连房间
   * 
   * @returns true 如果正在重试，false 如果达到最大次数
   */
  async retryReconnectRoom(
    connectionId: string,
    userId: string,
    roomId: string,
    error: string,
  ): Promise<boolean> {
    const attemptKey = `${userId}:${roomId}`;
    const attempt = this.reconnectAttempts.get(attemptKey);

    if (!attempt) {
      this.logger.warn(`[retryReconnectRoom] No attempt record found for ${attemptKey}`);
      return false;
    }

    if (attempt.attemptCount >= attempt.maxAttempts) {
      this.logger.warn(
        `[retryReconnectRoom] Max attempts reached for roomId=${roomId}, userId=${userId}`,
      );
      this.reconnectAttempts.delete(attemptKey);
      return false;
    }

    // 计算指数退避延迟：1s, 2s, 4s
    const delay = Math.pow(2, attempt.attemptCount - 1) * 1000;

    this.logger.log(
      `[retryReconnectRoom] Retrying reconnect: roomId=${roomId}, userId=${userId}, attempt=${attempt.attemptCount + 1}/${attempt.maxAttempts}, delay=${delay}ms, error=${error}`,
    );

    // 延迟后重试
    setTimeout(async () => {
      attempt.attemptCount++;
      attempt.lastAttemptTime = Date.now();

      // 重新发送 reconnect-room 消息
      const updateMessage: GatewayToWorkerMessage = {
        type: 'reconnect-room',
        requestId: attempt.requestId || uuid(),
        gatewayId: this.configService.gatewayId,
        connectionId: attempt.connectionId,
        userId: attempt.userId,
        roomId: attempt.roomId,
        payload: {
          sendState: false,
        },
        timestamp: Date.now(),
      };

      await this.redisService.publish(
        RedisChannels.rpcWorker(attempt.workerId),
        updateMessage,
      );
    }, delay);

    return true;
  }

  /**
   * 清理重连尝试状态
   */
  clearReconnectAttempt(userId: string, roomId: string): void {
    const attemptKey = `${userId}:${roomId}`;
    if (this.reconnectAttempts.delete(attemptKey)) {
      this.logger.debug(`[clearReconnectAttempt] Cleared attempt for ${attemptKey}`);
    }
  }

  /**
   * 创建房间
   */
  private async handleCreateRoom(connection: Connection, payload: unknown): Promise<void> {
    const parseResult = CreateRoomRequestSchema.safeParse(payload);
    if (!parseResult.success) {
      this.connectionService.sendByType(connection.id, MessageType.ROOM_CREATE_FAIL, {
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
      this.connectionService.sendByType(connection.id, MessageType.ROOM_CREATE_FAIL, {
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
      this.connectionService.sendByType(connection.id, MessageType.ROOM_CREATE_FAIL, {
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
      msgType: MessageType.ROOM_CREATE,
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
      this.connectionService.sendByType(connection.id, MessageType.ROOM_JOIN_FAIL, {
        success: false,
        error: 'INVALID_PAYLOAD',
      });
      return;
    }

    const { roomId } = parseResult.data;

    // 查询房间所在Worker
    const workerId = await this.redisService.client.get(RedisKeys.roomWorker(roomId));
    if (!workerId) {
      this.connectionService.sendByType(connection.id, MessageType.ROOM_JOIN_FAIL, {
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
      msgType: MessageType.ROOM_JOIN,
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
      this.connectionService.sendByType(connection.id, MessageType.MSG_ERROR, {
        success: false,
        error: 'ROOM_ID_REQUIRED',
      });
      return;
    }

    if (!connection.rooms.has(targetRoomId)) {
      this.connectionService.sendByType(connection.id, MessageType.MSG_ERROR, {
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
        msgType: MessageType.ROOM_LEAVE,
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
   * @param msgType 消息类型
   * @param payload 消息内容
   * @param roomId 目标房间ID
   */
  private async forwardToWorker(
    connection: Connection,
    msgType: string,
    payload: unknown,
    roomId: string,
  ): Promise<void> {
    const workerId = await this.redisService.client.get(RedisKeys.roomWorker(roomId));

    if (!workerId) {
      this.sendErrorByType(connection.id, 'ROOM_NOT_FOUND');
      return;
    }

    const message: GatewayToWorkerMessage = {
      type: 'client-message',
      requestId: uuid(),
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      userId: connection.userId,
      roomId,
      msgType,
      payload,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }

  /**
   * 选择处理鉴权的Worker
   */
  private async selectAuthWorker(): Promise<string | null> {
    const workers = await this.getHealthyWorkers();
    if (workers.length === 0) return null;
    return workers[Math.floor(Math.random() * workers.length)];
  }

  /**
   * 根据游戏类型选择Worker
   */
  private async selectWorker(gameType: string): Promise<string | null> {
    // 先尝试按游戏类型选择
    let workers = await this.redisService.client.smembers(RedisKeys.workersByType(gameType));

    // 过滤出健康的Worker
    workers = await this.filterHealthyWorkers(workers);

    // 如果没有专门的Worker，从所有Worker中选择
    if (workers.length === 0) {
      workers = await this.getHealthyWorkers();
    }

    if (workers.length === 0) return null;

    // TODO: 集成LoadBalancer实现智能负载均衡
    // 当前使用随机选择
    return workers[Math.floor(Math.random() * workers.length)];
  }

  /**
   * 获取所有健康的Worker
   */
  private async getHealthyWorkers(): Promise<string[]> {
    const allWorkers = await this.redisService.client.smembers(RedisKeys.workersAll());
    return this.filterHealthyWorkers(allWorkers);
  }

  /**
   * 过滤出健康的Worker（心跳未超时且非draining状态）
   */
  private async filterHealthyWorkers(workerIds: string[]): Promise<string[]> {
    const HEARTBEAT_TIMEOUT = 30000; // 30秒超时
    const now = Date.now();
    const healthyWorkers: string[] = [];

    for (const workerId of workerIds) {
      const workerData = await this.redisService.client.hgetall(RedisKeys.worker(workerId));
      
      if (!workerData || !workerData.lastHeartbeat) {
        // 没有心跳信息，跳过
        continue;
      }
      
      // 跳过draining状态的Worker
      if (workerData.status === 'draining') {
        this.logger.debug(`Worker ${workerId} is draining, skipping`);
        continue;
      }
      
      const lastHeartbeat = parseInt(workerData.lastHeartbeat);
      if (now - lastHeartbeat <= HEARTBEAT_TIMEOUT) {
        // 心跳正常且状态为active
        healthyWorkers.push(workerId);
      } else {
        this.logger.debug(`Worker ${workerId} heartbeat timeout: ${now - lastHeartbeat}ms`);
      }
    }

    return healthyWorkers;
  }

  /**
   * 加入或创建房间（Colyseus 风格的 concurrentJoinOrCreateRoomLock）
   * 
   * 实现原理：
   * 1. 使用 HINCRBY 原子递增计数器，返回值为 1 的是第一个请求（负责创建）
   * 2. 其他请求（返回值 > 1）等待创建完成
   * 3. 创建完成后，Worker 广播通知，所有等待者自动加入
   * 4. 所有请求都发送到同一个 Worker，由 Worker 统一处理
   * 
   * @param connection 客户端连接
   * @param payload 请求载荷
   * @param token 可选的认证令牌（用于 Room.onAuth）
   */
  private async handleJoinOrCreate(connection: Connection, payload: unknown, token?: string, clientReqId?: string): Promise<void> {
    const parseResult = JoinOrCreateRequestSchema.safeParse(payload);
    if (!parseResult.success) {
      this.connectionService.sendByType(connection.id, MessageType.ROOM_JOIN_FAIL, {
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
      await this.forwardJoinRequest(connection, roomId, existingWorkerId, true, token, clientReqId);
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
        this.logger.warn(`[JoinOrCreate] No worker available for gameType: ${gameType}`);
        this.connectionService.sendByType(connection.id, MessageType.ROOM_JOIN_FAIL, {
          success: false,
          error: 'NO_WORKER_AVAILABLE',
        });
        return;
      }
      this.logger.debug(`[JoinOrCreate] Selected worker: ${workerId} for gameType: ${gameType}`);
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
        this.connectionService.sendByType(connection.id, MessageType.ROOM_JOIN_FAIL, {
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
      requestId: clientReqId || uuid(), // 使用客户端的 reqId，如果没有则生成
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      userId: connection.userId,
      roomId,
      msgType: MessageType.MSG_ROOM_JOIN_OR_CREATE,
      payload: {
        roomId,
        gameType,
        maxPlayers,
        config,
        requestCount,
        waitTimeout,
        token, // 传递认证令牌给 Worker（用于 Room.onAuth）
      },
      timestamp: Date.now(),
    };

    this.logger.debug(`[JoinOrCreate] Publishing message to worker ${workerId}, channel: ${RedisChannels.rpcWorker(workerId)}`);
    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }

  /**
   * 转发加入请求（用于房间已存在时的 joinOrCreate）
   * 
   * @param connection 客户端连接
   * @param roomId 房间ID
   * @param workerId 目标Worker ID
   * @param isJoinOrCreate 是否为 joinOrCreate 操作
   * @param token 可选的认证令牌
   */
  private async forwardJoinRequest(
    connection: Connection,
    roomId: string,
    workerId: string,
    isJoinOrCreate: boolean,
    token?: string,
    clientReqId?: string,
  ): Promise<void> {
    const msgType = isJoinOrCreate ? MessageType.MSG_ROOM_JOIN_OR_CREATE : MessageType.ROOM_JOIN;
    
    const message: GatewayToWorkerMessage = {
      type: 'client-message',
      requestId: clientReqId || uuid(),
      gatewayId: this.configService.gatewayId,
      connectionId: connection.id,
      userId: connection.userId,
      roomId,
      msgType,
      payload: { roomId, requestCount: 0, token }, // requestCount=0 表示房间已存在，直接加入
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
  }
}

import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import {
  GatewayToWorkerMessage,
  WorkerToGatewayMessage,
  MessageType,
  RedisChannels,
  RedisKeys,
  AuthContext,
} from '@roomkit/core';
import { RedisService } from '../redis/redis.service';
import { ConfigService } from '../config/config.service';
import { RoomManagerService } from './room-manager.service';
import { AuthService } from '../auth/auth.service';
import { ClientProxy } from './client-proxy';
import { CircuitBreakerService } from '../circuit-breaker/circuit-breaker.service';
import { v4 as uuid } from 'uuid';

@Injectable()
export class MessageHandlerService implements OnModuleInit {
  private readonly logger = new Logger(MessageHandlerService.name);
  private readonly workerId: string;

  constructor(
    private readonly redis: RedisService,
    private readonly config: ConfigService,
    private readonly roomManager: RoomManagerService,
    private readonly authService: AuthService,
    private readonly circuitBreaker: CircuitBreakerService,
  ) {
    this.workerId = config.workerId;
  }

  async onModuleInit(): Promise<void> {
    const channel = RedisChannels.rpcWorker(this.workerId);
    await this.redis.subscribe(channel, this.handleMessage.bind(this));
    this.logger.log(`Subscribed to channel: ${channel}`);
  }

  private async handleMessage(rawMessage: string): Promise<void> {
    try {
      const msg = JSON.parse(rawMessage) as GatewayToWorkerMessage;
      this.logger.debug(`Received message type=${msg.type} msgType=${msg.msgType} from gateway ${msg.gatewayId}`);

      // 检查熔断器状态
      const canProcess = this.circuitBreaker.canProcess();
      if (!canProcess.allowed) {
        this.logger.warn(`Circuit breaker rejected request: ${canProcess.reason}`);
        await this.sendErrorResponse(msg, canProcess.reason!);
        return;
      }

      this.circuitBreaker.startRequest();

      try {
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

          case 'reconnect-room':
            await this.handleReconnectRoom(msg);
            break;

          default:
            this.logger.warn(`Unknown message type: ${msg.type}`);
        }

        this.circuitBreaker.onSuccess();
      } catch (innerError) {
        this.circuitBreaker.onFailure(innerError as Error);
        throw innerError;
      }
    } catch (error) {
      this.logger.error(`Failed to handle message: ${error}`);
    }
  }

  /**
   * 发送错误响应（熔断时使用）
   */
  private async sendErrorResponse(msg: GatewayToWorkerMessage, error: string): Promise<void> {
    const response: WorkerToGatewayMessage = {
      type: 'client-response',
      workerId: this.workerId,
      connectionId: msg.connectionId,
      msgType: MessageType.MSG_ERROR,
      payload: { success: false, error },
      timestamp: Date.now(),
    };
    await this.sendToGateway(msg.gatewayId, response);
  }

  private async handleAuthRequest(msg: GatewayToWorkerMessage): Promise<void> {
    const { token } = msg.payload as { token: string };
    const result = await this.authService.verifyToken(token);

    const response: WorkerToGatewayMessage = {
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

  private async handleClientMessage(msg: GatewayToWorkerMessage): Promise<void> {
    const userId = msg.userId!;
    const roomId = msg.roomId;
    const msgType = msg.msgType;

    // 根据 msgType 路由到不同处理逻辑
    switch (msgType) {
      case MessageType.MSG_ROOM_CREATE:
        await this.handleCreateRoom(msg, userId);
        break;

      case MessageType.MSG_ROOM_JOIN:
        await this.handleJoinRoom(msg, userId);
        break;

      case MessageType.MSG_ROOM_JOIN_OR_CREATE:
        await this.handleJoinOrCreate(msg, userId);
        break;

      case MessageType.MSG_ROOM_LEAVE:
        await this.handleLeaveRoom(msg, userId, roomId!);
        break;

      default:
        // 其他消息类型（游戏自定义消息）
        if (msgType && roomId) {
          await this.handleRoomMessage(msg, userId, roomId);
        } else if (msgType) {
          this.logger.warn(`Message ${msgType} received without roomId`);
        } else {
          this.logger.warn(`Message received without msgType`);
        }
    }
  }

  private async handleCreateRoom(msg: GatewayToWorkerMessage, userId: string): Promise<void> {
    const { roomId, gameType, maxPlayers = 10, config = {} } = msg.payload as {
      roomId: string;
      gameType: string;
      maxPlayers?: number;
      config?: Record<string, unknown>;
    };

    // 创建 ClientProxy
    const client = new ClientProxy(
      userId,
      msg.connectionId,
      msg.gatewayId,
      this.redis,
      this.workerId,
    );

    // 使用 Gateway 传来的 roomId，如果没有则生成新的
    const actualRoomId = roomId || `room_${uuid()}`;
    const room = await this.roomManager.createRoom(actualRoomId, gameType, maxPlayers, config, client);

    if (room) {
      // 创建者加入房间
      await this.roomManager.joinRoom(room, client, config);

      const response: WorkerToGatewayMessage = {
        type: 'client-response',
        requestId: msg.requestId,
        workerId: this.workerId,
        connectionId: msg.connectionId,
        msgType: MessageType.MSG_ROOM_CREATE_OK,
        payload: { roomId: actualRoomId, gameType },
        timestamp: Date.now(),
      };
      await this.sendToGateway(msg.gatewayId, response);
    } else {
      const response: WorkerToGatewayMessage = {
        type: 'client-response',
        requestId: msg.requestId,
        workerId: this.workerId,
        connectionId: msg.connectionId,
        msgType: MessageType.MSG_ROOM_CREATE_FAIL,
        payload: { error: 'Failed to create room' },
        timestamp: Date.now(),
      };
      await this.sendToGateway(msg.gatewayId, response);
    }
  }

  /**
   * 构建认证上下文
   */
  private buildAuthContext(msg: GatewayToWorkerMessage): AuthContext {
    return {
      connectionId: msg.connectionId,
      gatewayId: msg.gatewayId,
      token: msg.token,
      ip: msg.clientIp,
      timestamp: msg.timestamp,
    };
  }

  private async handleJoinRoom(msg: GatewayToWorkerMessage, userId: string): Promise<void> {
    const payload = msg.payload as Record<string, unknown>;
    const roomId = payload.roomId as string;
    const { roomId: _roomId, password, ...options } = payload;

    const room = this.roomManager.getRoom(roomId);
    if (!room) {
      const response: WorkerToGatewayMessage = {
        type: 'client-response',
        requestId: msg.requestId,
        workerId: this.workerId,
        connectionId: msg.connectionId,
        msgType: MessageType.MSG_ROOM_JOIN_FAIL,
        payload: { error: 'Room not found' },
        timestamp: Date.now(),
      };
      await this.sendToGateway(msg.gatewayId, response);
      return;
    }

    const client = new ClientProxy(
      userId,
      msg.connectionId,
      msg.gatewayId,
      this.redis,
      this.workerId,
    );

    // 构建认证上下文
    const authContext = this.buildAuthContext(msg);
    
    // 传递 token 到 options 中（如果有）
    const joinOptions = { ...options };
    if (password) joinOptions.password = password;
    if (msg.token) joinOptions.token = msg.token;

    const success = await this.roomManager.joinRoom(room, client, joinOptions, authContext);

    const response: WorkerToGatewayMessage = {
      type: 'client-response',
      requestId: msg.requestId,
      workerId: this.workerId,
      connectionId: msg.connectionId,
      msgType: success ? MessageType.MSG_ROOM_JOIN_OK : MessageType.MSG_ROOM_JOIN_FAIL,
      payload: success ? { success: true, roomId } : { success: false, error: 'Failed to join room' },
      timestamp: Date.now(),
    };
    await this.sendToGateway(msg.gatewayId, response);
  }

  /**
   * 处理 joinOrCreate 请求（Colyseus 风格的 concurrentJoinOrCreateRoomLock）
   * 
   * requestCount = 0: 房间已存在，直接加入
   * requestCount = 1: 第一个请求，负责创建房间
   * requestCount > 1: 并发请求，等待房间创建完成后加入
   */
  private async handleJoinOrCreate(msg: GatewayToWorkerMessage, userId: string): Promise<void> {
    const { roomId, gameType, maxPlayers = 10, config = {}, requestCount = 0, waitTimeout = 5000 } = msg.payload as {
      roomId: string;
      gameType?: string;
      maxPlayers?: number;
      config?: Record<string, unknown>;
      requestCount: number;
      waitTimeout?: number;
    };

    this.logger.log(`[JoinOrCreate] userId=${userId}, roomId=${roomId}, requestCount=${requestCount}`);

    const client = new ClientProxy(
      userId,
      msg.connectionId,
      msg.gatewayId,
      this.redis,
      this.workerId,
    );

    // requestCount = 0: 房间已存在，直接加入
    if (requestCount === 0) {
      this.logger.log(`[JoinOrCreate] requestCount=0, joining existing room`);
      await this.joinExistingRoom(msg, client, roomId, config);
      return;
    }

    // requestCount = 1: 第一个请求，创建房间
    if (requestCount === 1) {
      this.logger.log(`[JoinOrCreate] requestCount=1, creating room`);
      await this.createAndJoinRoom(msg, client, roomId, gameType!, maxPlayers, config);
      return;
    }

    // requestCount > 1: 等待房间创建完成后加入
    this.logger.log(`[JoinOrCreate] requestCount=${requestCount}, waiting for room`);
    await this.waitAndJoinRoom(msg, client, roomId, config, waitTimeout);
  }

  /**
   * 创建并加入房间（第一个请求）
   */
  private async createAndJoinRoom(
    msg: GatewayToWorkerMessage,
    client: ClientProxy,
    roomId: string,
    gameType: string,
    maxPlayers: number,
    config: Record<string, unknown>,
  ): Promise<void> {
    const room = await this.roomManager.createRoom(roomId, gameType, maxPlayers, config, client);

    if (room) {
      // 创建者加入房间
      await this.roomManager.joinRoom(room, client, config);

      // 通知等待的请求：房间创建成功（通过 Redis Pub/Sub）
      await this.notifyRoomCreated(roomId, true);

      // 清理锁
      await this.redis.client.del(RedisKeys.roomCreatingLock(roomId));

      const response: WorkerToGatewayMessage = {
        type: 'client-response',
        requestId: msg.requestId,
        workerId: this.workerId,
        connectionId: msg.connectionId,
        msgType: MessageType.MSG_ROOM_JOIN_OK,
        payload: {
          success: true,
          created: true,
          roomInfo: {
            roomId,
            gameType,
            playerCount: room.playerCount,
            maxPlayers: room.maxPlayers,
          },
        },
        timestamp: Date.now(),
      };
      await this.sendToGateway(msg.gatewayId, response);
    } else {
      // 创建失败，通知等待的请求
      await this.notifyRoomCreated(roomId, false, 'Failed to create room');

      // 清理锁和映射
      await this.redis.client.del(RedisKeys.roomCreatingLock(roomId));
      await this.redis.client.del(RedisKeys.roomWorker(roomId));

      const response: WorkerToGatewayMessage = {
        type: 'client-response',
        requestId: msg.requestId,
        workerId: this.workerId,
        connectionId: msg.connectionId,
        msgType: MessageType.MSG_ROOM_JOIN_FAIL,
        payload: { success: false, error: 'Failed to create room' },
        timestamp: Date.now(),
      };
      await this.sendToGateway(msg.gatewayId, response);
    }
  }

  /**
   * 等待房间创建完成后加入（并发请求）
   */
  private async waitAndJoinRoom(
    msg: GatewayToWorkerMessage,
    client: ClientProxy,
    roomId: string,
    config: Record<string, unknown>,
    waitTimeout: number,
  ): Promise<void> {
    const channel = RedisChannels.roomCreated(roomId);
    const startTime = Date.now();

    // 轮询等待房间创建完成
    while (Date.now() - startTime < waitTimeout) {
      const room = this.roomManager.getRoom(roomId);
      if (room) {
        // 房间已创建，加入
        const success = await this.roomManager.joinRoom(room, client, config);

        const response: WorkerToGatewayMessage = {
          type: 'client-response',
          requestId: msg.requestId,
          workerId: this.workerId,
          connectionId: msg.connectionId,
          msgType: success ? MessageType.MSG_ROOM_JOIN_OK : MessageType.MSG_ROOM_JOIN_FAIL,
          payload: success
            ? {
                success: true,
                created: false,
                roomInfo: {
                  roomId,
                  gameType: room.gameType,
                  playerCount: room.playerCount,
                  maxPlayers: room.maxPlayers,
                },
              }
            : { success: false, error: 'Failed to join room' },
          timestamp: Date.now(),
        };
        await this.sendToGateway(msg.gatewayId, response);
        return;
      }

      // 等待 20ms 后重试
      await new Promise(resolve => setTimeout(resolve, 20));
    }

    // 超时
    const response: WorkerToGatewayMessage = {
      type: 'client-response',
      requestId: msg.requestId,
      workerId: this.workerId,
      connectionId: msg.connectionId,
      msgType: MessageType.MSG_ROOM_JOIN_FAIL,
      payload: { success: false, error: 'WAIT_TIMEOUT' },
      timestamp: Date.now(),
    };
    await this.sendToGateway(msg.gatewayId, response);
  }

  /**
   * 加入已存在的房间
   */
  private async joinExistingRoom(
    msg: GatewayToWorkerMessage,
    client: ClientProxy,
    roomId: string,
    config: Record<string, unknown>,
  ): Promise<void> {
    const room = this.roomManager.getRoom(roomId);
    if (!room) {
      // 房间不存在，可能是孤儿数据，触发清理
      this.logger.warn(`Room ${roomId} not found locally, cleaning up orphan data`);
      await this.roomManager.cleanRoomData(roomId);
      
      const response: WorkerToGatewayMessage = {
        type: 'client-response',
        requestId: msg.requestId,
        workerId: this.workerId,
        connectionId: msg.connectionId,
        msgType: MessageType.MSG_ROOM_JOIN_FAIL,
        payload: { success: false, error: 'Room not found' },
        timestamp: Date.now(),
      };
      await this.sendToGateway(msg.gatewayId, response);
      return;
    }

    const success = await this.roomManager.joinRoom(room, client, config);

    const response: WorkerToGatewayMessage = {
      type: 'client-response',
      requestId: msg.requestId,
      workerId: this.workerId,
      connectionId: msg.connectionId,
      msgType: success ? MessageType.MSG_ROOM_JOIN_OK : MessageType.MSG_ROOM_JOIN_FAIL,
      payload: success
        ? {
            success: true,
            created: false,
            roomInfo: {
              roomId,
              gameType: room.gameType,
              playerCount: room.playerCount,
              maxPlayers: room.maxPlayers,
            },
          }
        : { success: false, error: 'Failed to join room' },
      timestamp: Date.now(),
    };
    await this.sendToGateway(msg.gatewayId, response);
  }

  /**
   * 通知等待的 joinOrCreate 请求
   */
  private async notifyRoomCreated(
    roomId: string,
    success: boolean,
    error?: string,
  ): Promise<void> {
    const channel = RedisChannels.roomCreated(roomId);
    await this.redis.publish(channel, { success, error });
  }

  private async handleLeaveRoom(
    msg: GatewayToWorkerMessage,
    userId: string,
    roomId: string,
  ): Promise<void> {
    const room = this.roomManager.getRoom(roomId);
    if (room) {
      await this.roomManager.leaveRoom(room, userId, 'user-request');
      
      const response: WorkerToGatewayMessage = {
        type: 'client-response',
        requestId: msg.requestId,
        workerId: this.workerId,
        connectionId: msg.connectionId,
        msgType: MessageType.MSG_ROOM_LEAVE_OK,
        payload: { success: true, roomId },
        timestamp: Date.now(),
      };
      await this.sendToGateway(msg.gatewayId, response);
    } else {
      // 房间不存在
      const response: WorkerToGatewayMessage = {
        type: 'client-response',
        requestId: msg.requestId,
        workerId: this.workerId,
        connectionId: msg.connectionId,
        msgType: MessageType.MSG_ERROR,
        payload: { success: false, error: 'Room not found' },
        timestamp: Date.now(),
      };
      await this.sendToGateway(msg.gatewayId, response);
    }
  }

  private async handleRoomMessage(
    msg: GatewayToWorkerMessage,
    userId: string,
    roomId: string,
  ): Promise<void> {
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

    // 将消息传递给房间处理（使用 msgType 字符串类型）
    const msgType = msg.msgType;
    if (msgType) {
      await room.onMessage(client, msgType, msg.payload);
    } else {
      this.logger.warn(`Message missing msgType for room ${roomId}`);
    }
  }

  private async handleClientDisconnect(msg: GatewayToWorkerMessage): Promise<void> {
    const userId = msg.userId!;

    // 从所有房间中移除用户
    for (const [roomId, room] of this.roomManager.getAllRooms()) {
      if (room.getPlayer(userId)) {
        await this.roomManager.leaveRoom(room, userId, 'disconnected');
      }
    }
  }

  /**
   * 处理房间重连请求
   * 
   * Gateway 通知 Worker 更新房间成员的连接信息
   * 
   * 重连场景（客户端断连或 Gateway 重启）：
   * - 只更新 Redis 中的连接信息（Gateway ID + Connection ID）
   * - 默认不发送状态（客户端已有状态，避免不必要的网络开销）
   * - Worker 内存中的 Room 对象和玩家数据都还在，无需重建
   * 
   * **失败响应机制**：
   * - 如果房间不存在或用户不在房间中，返回失败响应
   * - Gateway 收到失败后清理会话中的该房间信息
   * - 允许客户端重新加入房间
   */
  private async handleReconnectRoom(msg: GatewayToWorkerMessage): Promise<void> {
    const { userId, roomId, gatewayId, connectionId, payload, requestId } = msg;

    if (!userId || !roomId) {
      this.logger.warn('Invalid reconnect-room message: missing userId or roomId');
      // 发送失败响应
      await this.sendReconnectRoomResponse(gatewayId, connectionId ?? '', roomId ?? '', userId ?? '', false, 'INVALID_REQUEST', requestId);
      return;
    }

    const room = this.roomManager.getRoom(roomId);
    if (!room) {
      this.logger.warn(`Room ${roomId} not found for reconnect (user: ${userId})`);
      // 发送失败响应：房间已不存在
      await this.sendReconnectRoomResponse(gatewayId, connectionId, roomId, userId, false, 'ROOM_NOT_FOUND', requestId);
      return;
    }

    // 检查用户是否在房间中
    const player = room.getPlayer(userId);
    if (!player) {
      this.logger.warn(`User ${userId} not in room ${roomId}`);
      // 发送失败响应：用户不在房间中
      await this.sendReconnectRoomResponse(gatewayId, connectionId, roomId, userId, false, 'USER_NOT_IN_ROOM', requestId);
      return;
    }

    // 更新 Redis 中的房间成员连接信息
    const memberData = JSON.stringify({
      gatewayId,
      connectionId,
      joinedAt: Date.now(),
    });

    await this.redis.client.hset(
      RedisKeys.roomMembers(roomId),
      userId,
      memberData
    );

    this.logger.log(`Updated connection info for user ${userId} in room ${roomId}: ${gatewayId}/${connectionId}`);

    // 发送成功响应
    await this.sendReconnectRoomResponse(gatewayId, connectionId, roomId, userId, true, undefined, requestId);

    // 根据 payload 决定是否发送状态（默认不发送）
    // 预留扩展性：未来如果需要其他重连场景可以设置 sendState: true
    const sendState = (payload as any)?.sendState === true;

    if (sendState) {
      // 发送完整状态（预留给未来的 Worker 重启场景）
      try {
        const state = room.getState();
        const response: WorkerToGatewayMessage = {
          type: 'client-response',
          workerId: this.workerId,
          connectionId,
          msgType: MessageType.MSG_STATE_FULL,
          payload: {
            roomId,
            state,
          },
          timestamp: Date.now(),
        };

        await this.sendToGateway(gatewayId, response);
        this.logger.log(`Sent full state to reconnected user ${userId} in room ${roomId}`);
      } catch (error) {
        this.logger.error(`Failed to send state to reconnected user ${userId}:`, error);
      }
    }
  }

  /**
   * 发送房间重连响应
   */
  private async sendReconnectRoomResponse(
    gatewayId: string,
    connectionId: string,
    roomId: string,
    userId: string | undefined,
    success: boolean,
    error?: string,
    requestId?: string,
  ): Promise<void> {
    const response: WorkerToGatewayMessage = {
      type: 'reconnect-room-response',
      requestId,
      workerId: this.workerId,
      connectionId,
      userId,
      roomId,
      success,
      error,
      timestamp: Date.now(),
    };

    await this.sendToGateway(gatewayId, response);
  }

  private async sendToGateway(
    gatewayId: string,
    message: WorkerToGatewayMessage,
  ): Promise<void> {
    const channel = RedisChannels.rpcGateway(gatewayId);
    this.logger.log(`[sendToGateway] Sending to ${gatewayId}, channel: ${channel}, msgType: ${message.msgType}, requestId: ${message.requestId}`);
    await this.redis.publish(channel, message);
  }
}

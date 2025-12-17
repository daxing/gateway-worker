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
  Connection,
} from '@gw/shared';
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
      await this.handleRoomManagement(connection, msgId, payload);
      return;
    }

    // 游戏逻辑消息：转发到Worker
    if (connection.currentRoom) {
      await this.forwardToWorker(connection, msgId, payload);
    } else {
      this.sendError(connection.id, 'NOT_IN_ROOM');
    }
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
  ): Promise<void> {
    switch (msgId) {
      case MessageId.CREATE_ROOM_REQ:
        await this.handleCreateRoom(connection, payload);
        break;
      case MessageId.JOIN_ROOM_REQ:
        await this.handleJoinRoom(connection, payload);
        break;
      case MessageId.LEAVE_ROOM_REQ:
        await this.handleLeaveRoom(connection);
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

    const { gameType, maxPlayers, config } = parseResult.data;

    // 选择合适的Worker
    const workerId = await this.selectWorker(gameType);
    if (!workerId) {
      this.connectionService.send(connection.id, MessageId.CREATE_ROOM_RES, {
        success: false,
        error: 'NO_WORKER_AVAILABLE',
      });
      return;
    }

    // 生成房间ID
    const roomId = `room_${uuid().substring(0, 8)}`;

    // 注册房间映射
    await this.redisService.client.set(RedisKeys.roomWorker(roomId), workerId);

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
   */
  private async handleLeaveRoom(connection: Connection): Promise<void> {
    if (!connection.currentRoom) {
      this.connectionService.send(connection.id, MessageId.LEAVE_ROOM_RES, {
        success: false,
        error: 'NOT_IN_ROOM',
      });
      return;
    }

    const roomId = connection.currentRoom;
    const workerId = await this.redisService.client.get(RedisKeys.roomWorker(roomId));

    if (workerId) {
      const message: GatewayToWorkerMessage = {
        type: 'client-message',
        requestId: uuid(),
        gatewayId: this.configService.gatewayId,
        connectionId: connection.id,
        userId: connection.userId,
        roomId,
        msgId: MessageId.LEAVE_ROOM_REQ,
        payload: { roomId },
        timestamp: Date.now(),
      };

      await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
    }
  }

  /**
   * 转发消息到Worker
   */
  private async forwardToWorker(
    connection: Connection,
    msgId: number,
    payload: unknown,
  ): Promise<void> {
    const roomId = connection.currentRoom!;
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
   * 发送错误消息
   */
  private sendError(connectionId: string, error: string): void {
    this.connectionService.send(connectionId, MessageId.ERROR, { error });
  }
}

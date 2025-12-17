import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import {
  GatewayToWorkerMessage,
  WorkerToGatewayMessage,
  MessageId,
  RedisChannels,
} from '@gw/shared';
import { RedisService } from '../redis/redis.service';
import { ConfigService } from '../config/config.service';
import { RoomManagerService } from './room-manager.service';
import { AuthService } from '../auth/auth.service';
import { ClientProxy } from './client-proxy';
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
    } catch (error) {
      this.logger.error(`Failed to handle message: ${error}`);
    }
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

    // 根据 msgId 路由到不同处理逻辑
    switch (msg.msgId) {
      case MessageId.CREATE_ROOM_REQ:
        await this.handleCreateRoom(msg, userId);
        break;

      case MessageId.JOIN_ROOM_REQ:
        await this.handleJoinRoom(msg, userId);
        break;

      case MessageId.LEAVE_ROOM_REQ:
        await this.handleLeaveRoom(msg, userId, roomId!);
        break;

      case MessageId.PLAYER_ACTION:
      case MessageId.CHAT_MESSAGE:
        await this.handleRoomMessage(msg, userId, roomId!);
        break;

      default:
        this.logger.warn(`Unhandled msgId: ${msg.msgId}`);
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
        msgId: MessageId.CREATE_ROOM_RES,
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
        msgId: MessageId.ERROR,
        payload: { error: 'Failed to create room' },
        timestamp: Date.now(),
      };
      await this.sendToGateway(msg.gatewayId, response);
    }
  }

  private async handleJoinRoom(msg: GatewayToWorkerMessage, userId: string): Promise<void> {
    const { roomId, options = {} } = msg.payload as {
      roomId: string;
      options?: Record<string, unknown>;
    };

    const room = this.roomManager.getRoom(roomId);
    if (!room) {
      const response: WorkerToGatewayMessage = {
        type: 'client-response',
        requestId: msg.requestId,
        workerId: this.workerId,
        connectionId: msg.connectionId,
        msgId: MessageId.ERROR,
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

    const success = await this.roomManager.joinRoom(room, client, options);

    const response: WorkerToGatewayMessage = {
      type: 'client-response',
      requestId: msg.requestId,
      workerId: this.workerId,
      connectionId: msg.connectionId,
      msgId: MessageId.JOIN_ROOM_RES,
      payload: success ? { roomId } : { error: 'Failed to join room' },
      timestamp: Date.now(),
    };
    await this.sendToGateway(msg.gatewayId, response);
  }

  private async handleLeaveRoom(
    msg: GatewayToWorkerMessage,
    userId: string,
    roomId: string,
  ): Promise<void> {
    const room = this.roomManager.getRoom(roomId);
    if (room) {
      await this.roomManager.leaveRoom(room, userId, 'user-request');
    }

    const response: WorkerToGatewayMessage = {
      type: 'client-response',
      requestId: msg.requestId,
      workerId: this.workerId,
      connectionId: msg.connectionId,
      msgId: MessageId.LEAVE_ROOM_RES,
      payload: { roomId },
      timestamp: Date.now(),
    };
    await this.sendToGateway(msg.gatewayId, response);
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

    // 将消息传递给房间处理
    await room.onMessage(client, msg.msgId, msg.payload);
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

  private async sendToGateway(
    gatewayId: string,
    message: WorkerToGatewayMessage,
  ): Promise<void> {
    const channel = RedisChannels.rpcGateway(gatewayId);
    await this.redis.publish(channel, message);
  }
}

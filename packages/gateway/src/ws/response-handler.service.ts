import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  MessageType,
  RedisChannels,
  RedisKeys,
  LUA_SET_SESSION,
  WorkerToGatewayMessage,
  BroadcastMessage,
} from '@gw/core';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { ConnectionService } from '../connection/connection.service';

@Injectable()
export class ResponseHandlerService implements OnModuleInit {
  private readonly logger = new Logger(ResponseHandlerService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly connectionService: ConnectionService,
  ) {}

  onModuleInit() {
    // 注册消息处理器
    const gatewayChannel = RedisChannels.rpcGateway(this.configService.gatewayId);
    const broadcastChannel = RedisChannels.broadcast();

    this.redisService.onMessage(gatewayChannel, (message) => {
      this.handleDirectMessage(message);
    });

    this.redisService.onMessage(broadcastChannel, (message) => {
      this.handleBroadcastMessage(message);
    });
  }

  /**
   * 处理Worker发来的直接消息
   */
  private handleDirectMessage(messageStr: string): void {
    try {
      const message: WorkerToGatewayMessage = JSON.parse(messageStr);

      switch (message.type) {
        case 'auth-response':
          this.handleAuthResponse(message);
          break;
        case 'client-response':
          this.handleClientResponse(message);
          break;
        case 'kick-connection':
          this.handleKickConnection(message);
          break;
        case 'user-joined-room':
          this.handleUserJoinedRoom(message);
          break;
        case 'user-left-room':
          this.handleUserLeftRoom(message);
          break;
        default:
          this.logger.warn(`Unknown message type: ${(message as any).type}`);
      }
    } catch (error) {
      this.logger.error('Failed to parse direct message', error);
    }
  }

  /**
   * 处理广播消息
   */
  private async handleBroadcastMessage(messageStr: string): Promise<void> {
    try {
      const message: BroadcastMessage = JSON.parse(messageStr);
      const { roomId, excludeUserId, msgType, payload } = message;
      
      // 确保有消息类型
      if (!msgType) {
        this.logger.warn('Broadcast message missing msgType');
        return;
      }

      // 获取房间成员
      const members = await this.redisService.client.hgetall(RedisKeys.roomMembers(roomId));

      for (const [userId, memberData] of Object.entries(members)) {
        // 排除指定用户
        if (excludeUserId && userId === excludeUserId) {
          continue;
        }

        try {
          const member = JSON.parse(memberData);

          // 只处理本Gateway上的连接
          if (member.gatewayId === this.configService.gatewayId) {
            // 在payload中注入roomId，让客户端知道消息来自哪个房间
            const payloadWithRoom = typeof payload === 'object' && payload !== null
              ? { ...payload, roomId }
              : payload;
            
            this.connectionService.sendByType(member.connectionId, msgType, payloadWithRoom);
          }
        } catch {
          this.logger.error(`Failed to parse member data: ${memberData}`);
        }
      }
    } catch (error) {
      this.logger.error('Failed to handle broadcast message', error);
    }
  }

  /**
   * 处理鉴权响应
   */
  private async handleAuthResponse(message: WorkerToGatewayMessage): Promise<void> {
    const { connectionId, success, userId, error } = message;

    if (!connectionId) return;

    const connection = this.connectionService.getConnection(connectionId);
    if (!connection) {
      this.logger.warn(`Connection not found: ${connectionId}`);
      return;
    }

    if (!success || !userId) {
      // 鉴权失败，重置状态允许重试
      this.connectionService.updateStatus(connectionId, 'connected');
      this.connectionService.sendByType(connectionId, MessageType.AUTH_FAIL, {
        success: false,
        error: error || 'AUTH_FAILED',
        serverTime: Date.now(),
      });
      return;
    }

    // 鉴权成功，原子写入session
    const sessionKey = RedisKeys.session(userId);
    const oldSession = (await this.redisService.evalScript(
      LUA_SET_SESSION,
      [sessionKey],
      [this.configService.gatewayId, connectionId, Date.now()],
    )) as [string, string] | null;

    // 如果有旧session，踢掉旧连接
    if (oldSession) {
      const [oldGatewayId, oldConnectionId] = oldSession;

      // 检查是否是同一个连接的重复认证
      if (oldConnectionId === connectionId && oldGatewayId === this.configService.gatewayId) {
        this.logger.warn(`Same connection re-authenticated: ${connectionId}, userId: ${userId}, skipping duplicate response`);
        // 注意：虽然跳过响应，但仍需确保连接状态已设置
        // 后面会统一设置连接状态，所以这里不return
      } else if (oldGatewayId === this.configService.gatewayId) {
        // 旧连接在本Gateway，直接踢
        this.logger.log(`Kicking old connection: ${oldConnectionId} for user: ${userId}`);
        this.kickLocalConnection(oldConnectionId, 'duplicate-login');
      } else {
        // 旧连接在其他Gateway，发消息踢
        this.logger.log(`Kicking remote connection: ${oldConnectionId} on ${oldGatewayId} for user: ${userId}`);
        const kickMessage: WorkerToGatewayMessage = {
          type: 'kick-connection',
          workerId: 'gateway',
          connectionId: oldConnectionId,
          reason: 'duplicate-login',
          timestamp: Date.now(),
        };
        await this.redisService.publish(RedisChannels.rpcGateway(oldGatewayId), kickMessage);
      }
    }

    // 检查是否是重复认证（用于判断是否需要发送响应）
    const isDuplicateAuth = oldSession && 
      oldSession[1] === connectionId && 
      oldSession[0] === this.configService.gatewayId;

    // 更新连接状态（即使是重复认证也要确保状态正确）
    this.connectionService.setUserId(connectionId, userId);
    this.connectionService.updateStatus(connectionId, 'identified');

    // 只有非重复认证时才发送响应
    if (!isDuplicateAuth) {
      this.connectionService.sendByType(connectionId, MessageType.AUTH_OK, {
        success: true,
        userId,
        serverTime: Date.now(),
      });
      this.logger.log(`User authenticated: ${userId}, connection: ${connectionId}`);
    }
  }

  /**
   * 处理客户端响应
   */
  private handleClientResponse(message: WorkerToGatewayMessage): void {
    const { connectionId, msgType, payload, requestId } = message;
    
    this.logger.debug(`[handleClientResponse] connectionId=${connectionId}, msgType=${msgType}, requestId=${requestId}, hasPayload=${!!payload}`);

    if (connectionId && msgType) {
      this.connectionService.sendByType(connectionId, msgType, payload, requestId);
      this.logger.debug(`[handleClientResponse] Response sent to connection: ${connectionId}`);
    } else {
      this.logger.warn(`[handleClientResponse] Missing connectionId or msgType`);
    }
  }

  /**
   * 处理踢人请求
   */
  private handleKickConnection(message: WorkerToGatewayMessage): void {
    const { connectionId, reason } = message;

    if (connectionId) {
      this.kickLocalConnection(connectionId, reason || 'kicked');
    }
  }

  /**
   * 处理用户加入房间通知
   * 
   * 多房间模式：将房间添加到连接的房间集合
   * 
   * 注意：userId 必须已经在 gw:auth 中设置，Room.onAuth 不能修改 userId
   */
  private handleUserJoinedRoom(message: WorkerToGatewayMessage): void {
    const { connectionId, roomId } = message;

    if (connectionId && roomId) {
      const connection = this.connectionService.getConnection(connectionId);
      if (!connection) {
        this.logger.warn(`Connection not found: ${connectionId}`);
        return;
      }

      if (!connection.userId) {
        this.logger.warn(`Connection ${connectionId} has no userId, cannot join room ${roomId}`);
        return;
      }

      this.connectionService.addRoom(connectionId, roomId);
      this.logger.log(`User joined room: ${roomId}, connection: ${connectionId}`);
    }
  }

  /**
   * 处理用户离开房间通知
   * 
   * 多房间模式：从连接的房间集合中移除指定房间
   */
  private handleUserLeftRoom(message: WorkerToGatewayMessage): void {
    const { connectionId, roomId, reason } = message;

    if (connectionId) {
      const connection = this.connectionService.getConnection(connectionId);
      if (connection) {
        // 移除指定房间
        if (roomId) {
          this.connectionService.removeRoom(connectionId, roomId);
          this.logger.log(`User left room: ${roomId}, connection: ${connectionId}, reason: ${reason}`);
        }

        // 如果是房间关闭导致的，通知客户端
        if (reason === 'room-disposed') {
          this.connectionService.sendByType(connectionId, MessageType.ROOM_CLOSING, {
            roomId,
            reason: 'disposed',
          });
        }
      }
    }
  }

  /**
   * 踢掉本地连接
   */
  private kickLocalConnection(connectionId: string, reason: string): void {
    const connection = this.connectionService.getConnection(connectionId);
    if (connection) {
      this.connectionService.sendByType(connectionId, MessageType.KICK_NOTIFY, { reason });
      this.connectionService.removeConnection(connectionId, reason);
    }
  }
}

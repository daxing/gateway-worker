import { Logger, OnModuleInit, OnModuleDestroy, Inject } from '@nestjs/common';
import { WebSocket, WebSocketServer } from 'ws';
import { ClientMessage, MessageType, RedisChannels, RedisKeys } from '@gw/core';
import { ConfigService } from '../config/config.service';
import { ConnectionService } from '../connection/connection.service';
import { RedisService } from '../redis/redis.service';
import { MessageRouterService } from './message-router.service';
import { RateLimiterService } from '../ratelimit/rate-limiter.service';
import { Server } from 'http';

// 自定义WebSocket Gateway支持动态端口
export class WsGateway implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WsGateway.name);
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private wsServer: WebSocketServer | null = null;
  private httpServer: Server | null = null;

  constructor(
    @Inject('WS_PORT') private readonly wsPort: number,
    private readonly configService: ConfigService,
    private readonly connectionService: ConnectionService,
    private readonly redisService: RedisService,
    private readonly messageRouterService: MessageRouterService,
    private readonly rateLimiterService: RateLimiterService,
  ) {}

  onModuleInit() {
    this.startWebSocketServer();
    this.startHeartbeatCheck();
    this.logger.log('WebSocket Gateway initialized');
  }

  private startWebSocketServer(): void {
    // 创建WebSocket服务器
    this.wsServer = new WebSocketServer({ 
      port: this.wsPort,
      perMessageDeflate: false,
    });

    this.logger.log(`WebSocket server listening on port ${this.wsPort}`);

    // 监听新连接
    this.wsServer.on('connection', (ws: WebSocket) => {
      this.handleConnection(ws);
    });

    // 监听错误
    this.wsServer.on('error', (error) => {
      this.logger.error('WebSocket server error:', error);
    });
  }

  onModuleDestroy() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }
    
    if (this.wsServer) {
      this.wsServer.close(() => {
        this.logger.log('WebSocket server closed');
      });
    }
  }

  /**
   * 处理新连接
   */
  handleConnection(client: WebSocket): void {
    // 检查连接数限制
    if (this.connectionService.getConnectionCount() >= this.configService.maxConnections) {
      client.close(4029, 'SERVER_FULL');
      return;
    }

    // 检查连接速率限制
    if (!this.rateLimiterService.checkConnectionRate()) {
      client.close(4029, 'RATE_LIMITED');
      return;
    }

    // 创建连接
    const connection = this.connectionService.createConnection(client);
    this.logger.log(`New connection: ${connection.id}`);

    // 设置消息处理
    client.on('message', async (data: Buffer | string) => {
      this.logger.debug(`Received message from ${connection.id}`);
      try {
        const message = JSON.parse(data.toString());
        const conn = this.connectionService.getConnection(connection.id);

        if (conn) {
          // 更新最后活动时间 - 收到任何消息都更新
          this.connectionService.touch(connection.id);

          // 处理测试用的ping消息
          if (message.type === 'ping') {
            const pongMessage = {
              type: 'pong',
              payload: message.payload,
              timestamp: message.timestamp,
              serverTime: Date.now()
            };
            client.send(JSON.stringify(pongMessage));
            return;
          }

          // 处理认证消息
          if (message.type === 'auth') {
            const authResponse = {
              type: 'auth_response',
              payload: { status: 'success', userId: message.payload.userId },
              timestamp: Date.now()
            };
            client.send(JSON.stringify(authResponse));
            return;
          }

          // 处理标准格式的心跳消息
          if (message.msgType === MessageType.HEARTBEAT) {
            // 回复心跳确认
            this.connectionService.sendByType(connection.id, MessageType.HEARTBEAT_ACK, {
              timestamp: Date.now(),
            });
            return;
          }

          // 检查消息速率限制
          const rateCheck = this.rateLimiterService.checkMessageRate(connection.id);
          if (!rateCheck.allowed) {
            this.connectionService.sendByType(connection.id, MessageType.ERROR, {
              error: 'RATE_LIMITED',
              retryAfter: rateCheck.retryAfter,
            });
            return;
          }

          // 处理标准消息格式
          if (message.msgType) {
            await this.messageRouterService.handleMessage(conn, message as ClientMessage);
          }
        }
      } catch (error) {
        this.logger.error('Failed to handle message', error);
      }
    });

    // 处理错误
    client.on('error', (error) => {
      this.logger.error(`WebSocket error: ${error.message}`);
    });

    // 处理连接断开
    client.on('close', async () => {
      await this.handleDisconnect(client);
    });
  }

  /**
   * 处理连接断开
   */
  async handleDisconnect(client: WebSocket): Promise<void> {
    // 找到对应的连接
    const connections = this.connectionService.getAllConnections();
    let connectionId: string | undefined;

    for (const [id, conn] of connections) {
      const socket = this.connectionService.getSocket(id);
      if (socket === client) {
        connectionId = id;
        break;
      }
    }

    if (connectionId) {
      await this.cleanupConnection(connectionId);
    }
  }

  /**
   * 清理连接
   * 
   * 多房间模式：通知用户所在的所有房间
   */
  private async cleanupConnection(connectionId: string): Promise<void> {
    const connection = this.connectionService.getConnection(connectionId);

    if (connection) {
      // 如果用户在房间中，通知所有房间的 Worker
      if (connection.rooms.size > 0 && connection.userId) {
        // 并行通知所有房间
        const notifyPromises = [...connection.rooms].map(async (roomId) => {
          const workerId = await this.redisService.client.get(
            RedisKeys.roomWorker(roomId),
          );

          if (workerId) {
            const message = {
              type: 'client-disconnect',
              gatewayId: this.configService.gatewayId,
              connectionId,
              userId: connection.userId,
              roomId,
              timestamp: Date.now(),
            };

            await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
            this.logger.debug(`Notified room ${roomId} about disconnect of ${connection.userId}`);
          }
        });
        
        await Promise.all(notifyPromises);
      }

      // 清理用户Session
      if (connection.userId) {
        await this.redisService.client.del(RedisKeys.session(connection.userId));
      }

      // 清理限流计数器
      this.rateLimiterService.removeConnection(connectionId);

      // 移除连接
      this.connectionService.removeConnection(connectionId, 'disconnected');
    }
  }

  /**
   * 启动心跳检查
   */
  private startHeartbeatCheck(): void {
    this.heartbeatTimer = setInterval(async () => {
      // 检查心跳超时
      const timedOut = this.connectionService.checkTimeouts(this.configService.heartbeatTimeout);
      for (const connectionId of timedOut) {
        this.logger.log(`Connection timeout: ${connectionId}`);
        await this.cleanupConnection(connectionId);
      }
      
      // 检查空闲连接（认证后但未加入任何房间）
      const idleTimeout = this.configService.idleConnectionTimeout;
      if (idleTimeout > 0) {
        const idle = this.connectionService.checkIdleConnections(idleTimeout);
        for (const connectionId of idle) {
          this.logger.log(`Idle connection cleanup: ${connectionId}`);
          // 发送空闲断开通知
          this.connectionService.sendByType(connectionId, MessageType.KICK_NOTIFY, {
            reason: 'IDLE_TIMEOUT',
            message: 'Connection closed due to inactivity',
          });
          await this.cleanupConnection(connectionId);
        }
      }
    }, this.configService.heartbeatInterval);
  }

  /**
   * 获取所有连接（用于调试）
   */
  getAllConnections() {
    return this.connectionService.getAllConnections();
  }
}

import { Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import {
  WebSocketGateway,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { WebSocket } from 'ws';
import { ClientMessage, MessageId, RedisChannels, RedisKeys } from '@gw/shared';
import { ConfigService } from '../config/config.service';
import { ConnectionService } from '../connection/connection.service';
import { RedisService } from '../redis/redis.service';
import { MessageRouterService } from './message-router.service';
import { RateLimiterService } from '../ratelimit/rate-limiter.service';

@WebSocketGateway({
  path: '/ws',
})
export class WsGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(WsGateway.name);
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly connectionService: ConnectionService,
    private readonly redisService: RedisService,
    private readonly messageRouterService: MessageRouterService,
    private readonly rateLimiterService: RateLimiterService,
  ) {}

  onModuleInit() {
    this.startHeartbeatCheck();
    this.logger.log('WebSocket Gateway initialized');
  }

  onModuleDestroy() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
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

    // 设置消息处理
    client.on('message', async (data: Buffer | string) => {
      try {
        const message: ClientMessage = JSON.parse(data.toString());
        const conn = this.connectionService.getConnection(connection.id);

        if (conn) {
          // 检查消息速率限制
          const rateCheck = this.rateLimiterService.checkMessageRate(connection.id);
          if (!rateCheck.allowed) {
            this.connectionService.send(connection.id, MessageId.ERROR, {
              error: 'RATE_LIMITED',
              retryAfter: rateCheck.retryAfter,
            });
            return;
          }

          await this.messageRouterService.handleMessage(conn, message);
        }
      } catch (error) {
        this.logger.error('Failed to handle message', error);
      }
    });

    // 处理错误
    client.on('error', (error) => {
      this.logger.error(`WebSocket error: ${error.message}`);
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
   */
  private async cleanupConnection(connectionId: string): Promise<void> {
    const connection = this.connectionService.getConnection(connectionId);

    if (connection) {
      // 如果用户在房间中，通知Worker
      if (connection.currentRoom && connection.userId) {
        const workerId = await this.redisService.client.get(
          RedisKeys.roomWorker(connection.currentRoom),
        );

        if (workerId) {
          const message = {
            type: 'client-disconnect',
            gatewayId: this.configService.gatewayId,
            connectionId,
            userId: connection.userId,
            roomId: connection.currentRoom,
            timestamp: Date.now(),
          };

          await this.redisService.publish(RedisChannels.rpcWorker(workerId), message);
        }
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
      const timedOut = this.connectionService.checkTimeouts(this.configService.heartbeatTimeout);

      for (const connectionId of timedOut) {
        this.logger.log(`Connection timeout: ${connectionId}`);
        await this.cleanupConnection(connectionId);
      }
    }, this.configService.heartbeatInterval);
  }
}

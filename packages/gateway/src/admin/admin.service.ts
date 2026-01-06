import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '../config/config.service';
import { ConnectionService } from '../connection/connection.service';
import { RedisService } from '../redis/redis.service';
import { RateLimiterService } from '../ratelimit/rate-limiter.service';
import { MessageType } from '@roomkit/core';

/**
 * Gateway Admin 服务
 * 提供管理功能的业务逻辑
 */
@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);
  private readonly startTime = Date.now();

  constructor(
    private readonly configService: ConfigService,
    private readonly connectionService: ConnectionService,
    private readonly redisService: RedisService,
    private readonly rateLimiterService: RateLimiterService,
  ) {}

  /**
   * 健康检查
   */
  getHealth() {
    return {
      status: 'ok',
      timestamp: Date.now(),
      gatewayId: this.configService.gatewayId,
    };
  }

  /**
   * 获取系统状态
   */
  getStatus() {
    const uptime = Date.now() - this.startTime;
    const connections = this.connectionService.getConnectionCount();
    const authenticatedConnections = this.connectionService.getAuthenticatedCount();

    return {
      gatewayId: this.configService.gatewayId,
      uptime,
      uptimeFormatted: this.formatUptime(uptime),
      connections: {
        total: connections,
        authenticated: authenticatedConnections,
        anonymous: connections - authenticatedConnections,
        max: this.configService.maxConnections,
        utilization: connections / this.configService.maxConnections,
      },
      config: {
        port: this.configService.port,
        heartbeatInterval: this.configService.heartbeatInterval,
        heartbeatTimeout: this.configService.heartbeatTimeout,
        maxConnections: this.configService.maxConnections,
      },
      rateLimit: this.rateLimiterService.getStats(),
      memory: this.getMemoryUsage(),
      timestamp: Date.now(),
    };
  }

  /**
   * 获取所有连接信息
   */
  getConnections() {
    const connections = this.connectionService.getAllConnections();
    const result: Array<{
      id: string;
      userId?: string;
      status: string;
      currentRoom?: string;
      rooms?: string[];
      lastActivity: number;
      createdAt: number;
      age: number;
    }> = [];

    for (const [id, conn] of connections) {
      result.push({
        id,
        userId: conn.userId,
        status: conn.status,
        currentRoom: conn.currentRoom,
        rooms: conn.rooms ? [...conn.rooms] : [],
        lastActivity: conn.lastActivity,
        createdAt: conn.createdAt,
        age: Date.now() - conn.createdAt,
      });
    }

    return {
      count: result.length,
      connections: result,
    };
  }

  /**
   * 获取单个连接详情
   */
  getConnection(connectionId: string) {
    const connection = this.connectionService.getConnection(connectionId);
    if (!connection) {
      throw new NotFoundException(`Connection ${connectionId} not found`);
    }

    return {
      id: connection.id,
      userId: connection.userId,
      status: connection.status,
      currentRoom: connection.currentRoom,
      lastActivity: connection.lastActivity,
      createdAt: connection.createdAt,
      age: Date.now() - connection.createdAt,
      idleDuration: Date.now() - connection.lastActivity,
    };
  }

  /**
   * 强制断开连接
   */
  disconnectConnection(connectionId: string, reason?: string) {
    const connection = this.connectionService.getConnection(connectionId);
    if (!connection) {
      throw new NotFoundException(`Connection ${connectionId} not found`);
    }

    this.connectionService.removeConnection(connectionId, reason || 'admin_disconnect');
    this.logger.log(`Admin disconnected connection: ${connectionId}, reason: ${reason || 'admin_disconnect'}`);

    return {
      success: true,
      connectionId,
      reason: reason || 'admin_disconnect',
    };
  }

  /**
   * 获取限流统计
   */
  getRateLimitStats() {
    const stats = this.rateLimiterService.getStats();
    return {
      ...stats,
      config: {
        connectionRateLimit: this.configService.connectionRateLimit,
        messageRateLimitPerConnection: this.configService.messageRateLimitPerConnection,
        messageBurstLimit: this.configService.messageBurstLimit,
        globalMessageRateLimit: this.configService.globalMessageRateLimit,
      },
    };
  }

  /**
   * 获取 Redis 连接状态
   */
  getRedisStatus() {
    const client = this.redisService.client;
    return {
      connected: client?.status === 'ready',
      status: client?.status || 'unknown',
      host: this.configService.redisHost,
      port: this.configService.redisPort,
    };
  }

  /**
   * 获取按用户分组的连接
   */
  getUsers() {
    const connections = this.connectionService.getAllConnections();
    const userMap = new Map<string, string[]>();

    for (const [id, conn] of connections) {
      if (conn.userId) {
        const userConns = userMap.get(conn.userId) || [];
        userConns.push(id);
        userMap.set(conn.userId, userConns);
      }
    }

    const users: Array<{ userId: string; connectionCount: number; connectionIds: string[] }> = [];
    for (const [userId, connectionIds] of userMap) {
      users.push({
        userId,
        connectionCount: connectionIds.length,
        connectionIds,
      });
    }

    return {
      count: users.length,
      users,
    };
  }

  /**
   * 获取指定用户的连接
   */
  getUser(userId: string) {
    const connectionId = this.connectionService.getConnectionIdByUserId(userId);
    if (!connectionId) {
      throw new NotFoundException(`User ${userId} not found`);
    }

    const connection = this.connectionService.getConnection(connectionId);
    if (!connection) {
      throw new NotFoundException(`Connection for user ${userId} not found`);
    }

    return {
      userId,
      connectionId,
      status: connection.status,
      currentRoom: connection.currentRoom,
      lastActivity: connection.lastActivity,
      createdAt: connection.createdAt,
    };
  }

  /**
   * 强制用户下线
   */
  kickUser(userId: string, reason?: string) {
    const connectionId = this.connectionService.getConnectionIdByUserId(userId);
    if (!connectionId) {
      throw new NotFoundException(`User ${userId} not found`);
    }

    // 先发送踢出消息
    this.connectionService.sendByType(connectionId, MessageType.KICK_NOTIFY, {
      error: 'KICKED',
      reason: reason || 'admin_kick',
    });

    // 然后断开连接
    this.connectionService.removeConnection(connectionId, reason || 'admin_kick');
    this.logger.log(`Admin kicked user: ${userId}, reason: ${reason || 'admin_kick'}`);

    return {
      success: true,
      userId,
      connectionId,
      reason: reason || 'admin_kick',
    };
  }

  /**
   * 广播系统消息
   */
  broadcast(msgId: number, payload: unknown) {
    const connections = this.connectionService.getAllConnections();
    let successCount = 0;
    let failCount = 0;

    for (const [id] of connections) {
      const success = this.connectionService.send(id, msgId, payload);
      if (success) {
        successCount++;
      } else {
        failCount++;
      }
    }

    this.logger.log(`Admin broadcast: msgId=${msgId}, success=${successCount}, fail=${failCount}`);

    return {
      success: true,
      msgId,
      sent: successCount,
      failed: failCount,
      total: connections.size,
    };
  }

  /**
   * 获取指标数据
   */
  getMetrics() {
    const connections = this.connectionService.getConnectionCount();
    const authenticated = this.connectionService.getAuthenticatedCount();
    const rateLimitStats = this.rateLimiterService.getStats();
    const memory = this.getMemoryUsage();

    return {
      timestamp: Date.now(),
      gateway: {
        id: this.configService.gatewayId,
        uptime: Date.now() - this.startTime,
      },
      connections: {
        total: connections,
        authenticated,
        anonymous: connections - authenticated,
      },
      rateLimit: rateLimitStats,
      memory,
    };
  }

  /**
   * 格式化运行时间
   */
  private formatUptime(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) {
      return `${days}d ${hours % 24}h ${minutes % 60}m`;
    } else if (hours > 0) {
      return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  }

  /**
   * 获取内存使用情况
   */
  private getMemoryUsage() {
    const used = process.memoryUsage();
    return {
      heapUsed: Math.round(used.heapUsed / 1024 / 1024 * 100) / 100,
      heapTotal: Math.round(used.heapTotal / 1024 / 1024 * 100) / 100,
      rss: Math.round(used.rss / 1024 / 1024 * 100) / 100,
      external: Math.round(used.external / 1024 / 1024 * 100) / 100,
      unit: 'MB',
    };
  }
}

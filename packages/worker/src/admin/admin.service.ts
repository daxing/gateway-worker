import { Injectable, Logger, NotFoundException, Inject, forwardRef } from '@nestjs/common';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { RoomManagerService } from '../room/room-manager.service';
import { CircuitBreakerService } from '../circuit-breaker/circuit-breaker.service';
import { RoomSnapshot, RoomMigrationRequest } from '@gw/shared';

/**
 * Worker Admin 服务
 * 提供管理功能的业务逻辑
 */
@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);
  private readonly startTime = Date.now();
  private isDraining = false;

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly roomManagerService: RoomManagerService,
    private readonly circuitBreakerService: CircuitBreakerService,
  ) {}

  /**
   * 健康检查
   */
  getHealth() {
    return {
      status: this.isDraining ? 'draining' : 'ok',
      timestamp: Date.now(),
      workerId: this.configService.workerId,
      circuitBreaker: this.circuitBreakerService.getState(),
    };
  }

  /**
   * 获取系统状态
   */
  getStatus() {
    const uptime = Date.now() - this.startTime;
    const rooms = this.roomManagerService.getAllRooms();
    let totalPlayers = 0;

    for (const room of rooms.values()) {
      totalPlayers += room.playerCount;
    }

    return {
      workerId: this.configService.workerId,
      uptime,
      uptimeFormatted: this.formatUptime(uptime),
      draining: this.isDraining,
      rooms: {
        count: rooms.size,
        max: this.configService.maxRooms,
        utilization: rooms.size / this.configService.maxRooms,
        totalPlayers,
      },
      circuitBreaker: this.circuitBreakerService.getStats(),
      config: {
        maxRooms: this.configService.maxRooms,
        circuitFailureThreshold: this.configService.circuitFailureThreshold,
        circuitSuccessThreshold: this.configService.circuitSuccessThreshold,
        circuitOpenTimeout: this.configService.circuitOpenTimeout,
        maxPendingRequests: this.configService.maxPendingRequests,
      },
      memory: this.getMemoryUsage(),
      timestamp: Date.now(),
    };
  }

  /**
   * 获取所有房间信息
   */
  getRooms() {
    const rooms = this.roomManagerService.getAllRooms();
    const result: Array<{
      roomId: string;
      gameType: string;
      status: string;
      playerCount: number;
      maxPlayers: number;
      createdAt: number;
      age: number;
    }> = [];

    for (const [roomId, room] of rooms) {
      result.push({
        roomId,
        gameType: room.gameType,
        status: room.status,
        playerCount: room.playerCount,
        maxPlayers: room.maxPlayers,
        createdAt: room.createdAt,
        age: Date.now() - room.createdAt,
      });
    }

    return {
      count: result.length,
      rooms: result,
    };
  }

  /**
   * 获取单个房间详情
   */
  getRoom(roomId: string) {
    const room = this.roomManagerService.getRoom(roomId);
    if (!room) {
      throw new NotFoundException(`Room ${roomId} not found`);
    }

    return {
      roomId: room.roomId,
      gameType: room.gameType,
      status: room.status,
      playerCount: room.playerCount,
      maxPlayers: room.maxPlayers,
      createdAt: room.createdAt,
      age: Date.now() - room.createdAt,
      players: room.getPlayerInfos(),
      autoDispose: room.autoDispose,
      autoDisposeTimeout: room.autoDisposeTimeout,
    };
  }

  /**
   * 强制关闭房间
   */
  async closeRoom(roomId: string, reason?: string) {
    const room = this.roomManagerService.getRoom(roomId);
    if (!room) {
      throw new NotFoundException(`Room ${roomId} not found`);
    }

    await this.roomManagerService.disposeRoom(roomId);
    this.logger.log(`Admin closed room: ${roomId}, reason: ${reason || 'admin_close'}`);

    return {
      success: true,
      roomId,
      reason: reason || 'admin_close',
    };
  }

  /**
   * 踢出房间中的玩家
   */
  async kickPlayerFromRoom(roomId: string, userId: string, reason?: string) {
    const room = this.roomManagerService.getRoom(roomId);
    if (!room) {
      throw new NotFoundException(`Room ${roomId} not found`);
    }

    if (!room.hasPlayer(userId)) {
      throw new NotFoundException(`Player ${userId} not found in room ${roomId}`);
    }

    await this.roomManagerService.leaveRoom(room, userId, reason || 'admin_kick');
    this.logger.log(`Admin kicked player ${userId} from room ${roomId}, reason: ${reason || 'admin_kick'}`);

    return {
      success: true,
      roomId,
      userId,
      reason: reason || 'admin_kick',
    };
  }

  /**
   * 获取熔断器状态
   */
  getCircuitBreakerStatus() {
    const stats = this.circuitBreakerService.getStats();
    return {
      ...stats,
      isHealthy: this.circuitBreakerService.isHealthy(),
      config: {
        failureThreshold: this.configService.circuitFailureThreshold,
        successThreshold: this.configService.circuitSuccessThreshold,
        openTimeout: this.configService.circuitOpenTimeout,
        maxPendingRequests: this.configService.maxPendingRequests,
      },
    };
  }

  /**
   * 手动重置熔断器
   */
  resetCircuitBreaker() {
    this.circuitBreakerService.reset();
    this.logger.log('Admin reset circuit breaker');

    return {
      success: true,
      state: this.circuitBreakerService.getState(),
    };
  }

  /**
   * 手动触发熔断
   */
  tripCircuitBreaker(reason?: string) {
    this.circuitBreakerService.trip(reason || 'admin_trip');
    this.logger.log(`Admin tripped circuit breaker, reason: ${reason || 'admin_trip'}`);

    return {
      success: true,
      state: this.circuitBreakerService.getState(),
      reason: reason || 'admin_trip',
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
   * 获取已注册的游戏类型
   */
  getGameTypes() {
    const types = this.roomManagerService.getRegisteredGameTypes();
    return {
      count: types.length,
      gameTypes: types,
    };
  }

  /**
   * 获取指标数据
   */
  getMetrics() {
    const rooms = this.roomManagerService.getAllRooms();
    let totalPlayers = 0;
    const gameTypeStats: Record<string, { rooms: number; players: number }> = {};

    for (const room of rooms.values()) {
      totalPlayers += room.playerCount;
      
      if (!gameTypeStats[room.gameType]) {
        gameTypeStats[room.gameType] = { rooms: 0, players: 0 };
      }
      gameTypeStats[room.gameType].rooms++;
      gameTypeStats[room.gameType].players += room.playerCount;
    }

    return {
      timestamp: Date.now(),
      worker: {
        id: this.configService.workerId,
        uptime: Date.now() - this.startTime,
        draining: this.isDraining,
      },
      rooms: {
        total: rooms.size,
        totalPlayers,
        byGameType: gameTypeStats,
      },
      circuitBreaker: this.circuitBreakerService.getStats(),
      memory: this.getMemoryUsage(),
    };
  }

  /**
   * 优雅下线
   */
  async drain() {
    this.isDraining = true;
    this.logger.warn('Worker entering drain mode');

    // 从 Redis 中移除 Worker 注册，不再接收新的房间创建请求
    try {
      await this.redisService.client.srem('workers:active', this.configService.workerId);
    } catch (error) {
      this.logger.error('Failed to remove worker from active set', error);
    }

    return {
      success: true,
      status: 'draining',
      roomsRemaining: this.roomManagerService.getRoomCount(),
    };
  }

  /**
   * 恢复正常状态
   */
  async resume() {
    this.isDraining = false;
    this.logger.log('Worker resuming normal operation');

    // 重新注册到 Redis
    try {
      await this.redisService.client.sadd('workers:active', this.configService.workerId);
    } catch (error) {
      this.logger.error('Failed to add worker to active set', error);
    }

    return {
      success: true,
      status: 'ok',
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

  // ============ 迁移相关方法 ============

  /**
   * 创建房间快照
   */
  createRoomSnapshot(roomId: string) {
    const room = this.roomManagerService.getRoom(roomId);
    if (!room) {
      throw new NotFoundException(`Room ${roomId} not found`);
    }

    try {
      const snapshot = room.createSnapshot(this.configService.workerId);
      this.logger.log(`Created snapshot for room ${roomId}`);
      
      return {
        success: true,
        snapshot,
      };
    } catch (error) {
      this.logger.error(`Failed to create snapshot for room ${roomId}`, error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 从快照恢复房间
   */
  async restoreRoomFromSnapshot(snapshotData: unknown) {
    try {
      const snapshot = snapshotData as RoomSnapshot;
      
      if (!snapshot.roomId || !snapshot.gameType) {
        return {
          success: false,
          error: 'Invalid snapshot data',
        };
      }

      // 检查房间是否已存在
      if (this.roomManagerService.getRoom(snapshot.roomId)) {
        return {
          success: false,
          error: `Room ${snapshot.roomId} already exists`,
        };
      }

      // 创建房间
      const room = await this.roomManagerService.createRoomFromSnapshot(snapshot);
      if (!room) {
        return {
          success: false,
          error: 'Failed to create room from snapshot',
        };
      }

      // 恢复状态
      room.restoreFromSnapshot(snapshot);

      // 重建玩家代理
      for (const player of snapshot.players) {
        await this.roomManagerService.rebuildClientProxy(
          room,
          player.userId,
          player.gatewayId,
          player.connectionId,
          player.playerInfo,
        );
      }

      // 通知迁移完成
      await room.onMigrationComplete();

      this.logger.log(`Restored room ${snapshot.roomId} from snapshot, players: ${snapshot.players.length}`);
      
      return {
        success: true,
        roomId: snapshot.roomId,
        playerCount: snapshot.players.length,
      };
    } catch (error) {
      this.logger.error('Failed to restore room from snapshot', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 清理迁移后的源房间
   */
  async cleanupMigratedRoom(roomId: string) {
    const room = this.roomManagerService.getRoom(roomId);
    if (!room) {
      return {
        success: true,
        message: 'Room already removed',
      };
    }

    try {
      // 清空玩家（不通知，因为他们已经在新 Worker 上）
      room.players.clear();
      room.playerInfos.clear();

      // 销毁房间
      await room.dispose();
      this.roomManagerService.removeRoom(roomId);

      this.logger.log(`Cleaned up migrated room ${roomId}`);
      
      return {
        success: true,
        roomId,
      };
    } catch (error) {
      this.logger.error(`Failed to cleanup room ${roomId}`, error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 发起房间迁移（协调者角色）
   */
  async migrateRoom(request: RoomMigrationRequest) {
    const { roomId, sourceWorkerId, targetWorkerId, reason } = request;
    const startTime = Date.now();

    this.logger.log(`Starting migration for room ${roomId}: ${sourceWorkerId} -> ${targetWorkerId}`);

    try {
      // 1. 如果是源 Worker，创建快照
      if (sourceWorkerId === this.configService.workerId) {
        const snapshotResult = this.createRoomSnapshot(roomId);
        if (!snapshotResult.success) {
          throw new Error('Failed to create snapshot');
        }

        // 通过 Redis 发送快照到目标 Worker
        const channel = `gf:migration:${targetWorkerId}`;
        await this.redisService.client.publish(channel, JSON.stringify({
          type: 'restore',
          snapshot: snapshotResult.snapshot,
          sourceWorkerId,
        }));

        return {
          success: true,
          status: 'snapshot_sent',
          roomId,
          targetWorkerId,
        };
      }

      // 2. 如果是目标 Worker，等待快照（由消息处理器处理）
      return {
        success: true,
        status: 'waiting_for_snapshot',
        roomId,
      };
    } catch (error) {
      this.logger.error(`Migration failed for room ${roomId}`, error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        roomId,
        migrationTime: Date.now() - startTime,
      };
    }
  }

  /**
   * 获取迁移状态
   */
  getMigrationStatus(roomId: string) {
    const room = this.roomManagerService.getRoom(roomId);
    
    return {
      roomId,
      exists: !!room,
      isMigrating: room?.isMigrating || false,
      sourceWorkerId: room?.sourceWorkerId,
    };
  }

  /**
   * 获取所有活跃迁移
   */
  getActiveMigrations() {
    const rooms = this.roomManagerService.getAllRooms();
    const migrating: Array<{
      roomId: string;
      sourceWorkerId?: string;
    }> = [];

    for (const [roomId, room] of rooms) {
      if (room.isMigrating) {
        migrating.push({
          roomId,
          sourceWorkerId: room.sourceWorkerId,
        });
      }
    }

    return {
      count: migrating.length,
      migrations: migrating,
    };
  }
}

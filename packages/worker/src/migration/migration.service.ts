import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { RoomManagerService } from '../room/room-manager.service';
import {
  RoomSnapshot,
  RoomMigrationRequest,
  RoomMigrationResult,
  MigrationStatus,
  MessageType,
} from '@roomkit/core';

/**
 * 房间迁移服务
 * 负责房间的导出、导入和迁移协调
 */
@Injectable()
export class MigrationService {
  private readonly logger = new Logger(MigrationService.name);
  
  // 正在进行的迁移任务
  private activeMigrations = new Map<string, {
    status: MigrationStatus;
    startTime: number;
    request: RoomMigrationRequest;
  }>();

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly roomManagerService: RoomManagerService,
  ) {}

  /**
   * 创建房间快照（迁移出口）
   */
  async createSnapshot(roomId: string): Promise<RoomSnapshot | null> {
    const room = this.roomManagerService.getRoom(roomId);
    if (!room) {
      this.logger.warn(`Cannot create snapshot: room ${roomId} not found`);
      return null;
    }

    try {
      // 通知房间开始迁移
      await room.onMigrationStart();

      // 通知玩家房间正在迁移
      await room.broadcast(MessageType.MSG_ROOM_MIGRATING, {
        roomId,
        message: 'Room is being migrated',
      });

      // 创建快照
      const snapshot = room.createSnapshot(this.configService.workerId);
      
      this.logger.log(`Created snapshot for room ${roomId}, players: ${snapshot.players.length}`);
      return snapshot;
    } catch (error) {
      this.logger.error(`Failed to create snapshot for room ${roomId}`, error);
      await room.onMigrationFailed(error instanceof Error ? error.message : 'Unknown error');
      return null;
    }
  }

  /**
   * 从快照恢复房间（迁移入口）
   */
  async restoreFromSnapshot(snapshot: RoomSnapshot): Promise<boolean> {
    try {
      // 检查是否已存在同ID房间
      if (this.roomManagerService.getRoom(snapshot.roomId)) {
        this.logger.warn(`Room ${snapshot.roomId} already exists, cannot restore`);
        return false;
      }

      // 创建新房间实例
      const room = await this.roomManagerService.createRoomFromSnapshot(snapshot);
      if (!room) {
        this.logger.error(`Failed to create room from snapshot: ${snapshot.roomId}`);
        return false;
      }

      // 恢复房间状态
      room.restoreFromSnapshot(snapshot);

      // 重建玩家连接代理
      for (const player of snapshot.players) {
        await this.roomManagerService.rebuildClientProxy(
          room,
          player.userId,
          player.gatewayId,
          player.connectionId,
          player.playerInfo,
        );
      }

      // 更新 Redis 中的房间映射
      await this.updateRoomMapping(snapshot.roomId);

      // 通知房间迁移完成
      await room.onMigrationComplete();

      // 通知玩家迁移完成
      await room.broadcast(MessageType.MSG_ROOM_MIGRATION_COMPLETE, {
        roomId: snapshot.roomId,
        newWorkerId: this.configService.workerId,
      });

      this.logger.log(`Successfully restored room ${snapshot.roomId} from snapshot`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to restore room from snapshot`, error);
      return false;
    }
  }

  /**
   * 清理源 Worker 上的房间（迁移完成后调用）
   */
  async cleanupSourceRoom(roomId: string): Promise<boolean> {
    const room = this.roomManagerService.getRoom(roomId);
    if (!room) {
      return true; // 已经不存在
    }

    try {
      // 直接销毁，不通知玩家（玩家已经被迁移）
      room.players.clear();
      await room.dispose();
      this.roomManagerService.removeRoom(roomId);
      
      this.logger.log(`Cleaned up source room ${roomId} after migration`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to cleanup source room ${roomId}`, error);
      return false;
    }
  }

  /**
   * 更新 Redis 中的房间映射
   */
  private async updateRoomMapping(roomId: string): Promise<void> {
    const key = `gf:room:${roomId}:worker`;
    await this.redisService.client.set(key, this.configService.workerId);
  }

  /**
   * 发起完整迁移流程
   * 这个方法在管理端调用，协调整个迁移过程
   */
  async inititateMigration(request: RoomMigrationRequest): Promise<RoomMigrationResult> {
    const { roomId, sourceWorkerId, targetWorkerId } = request;
    const startTime = Date.now();

    this.activeMigrations.set(roomId, {
      status: 'pending',
      startTime,
      request,
    });

    try {
      // 1. 在源 Worker 创建快照
      this.updateMigrationStatus(roomId, 'snapshotting');
      const snapshot = await this.requestSnapshot(roomId, sourceWorkerId);
      if (!snapshot) {
        throw new Error('Failed to create snapshot on source worker');
      }

      // 2. 传输快照到目标 Worker
      this.updateMigrationStatus(roomId, 'transferring');
      
      // 3. 在目标 Worker 恢复
      this.updateMigrationStatus(roomId, 'restoring');
      const restored = await this.requestRestore(snapshot, targetWorkerId);
      if (!restored) {
        throw new Error('Failed to restore on target worker');
      }

      // 4. 验证
      this.updateMigrationStatus(roomId, 'verifying');
      // TODO: 可选的验证步骤

      // 5. 清理源 Worker
      await this.requestCleanup(roomId, sourceWorkerId);

      // 完成
      this.updateMigrationStatus(roomId, 'completed');
      const migrationTime = Date.now() - startTime;

      this.logger.log(`Migration completed for room ${roomId} in ${migrationTime}ms`);
      
      return {
        success: true,
        roomId,
        sourceWorkerId,
        targetWorkerId,
        migrationTime,
        status: 'completed',
      };
    } catch (error) {
      this.updateMigrationStatus(roomId, 'failed');
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      
      this.logger.error(`Migration failed for room ${roomId}: ${errorMessage}`);
      
      return {
        success: false,
        roomId,
        sourceWorkerId,
        targetWorkerId,
        error: errorMessage,
        status: 'failed',
      };
    } finally {
      this.activeMigrations.delete(roomId);
    }
  }

  /**
   * 更新迁移状态
   */
  private updateMigrationStatus(roomId: string, status: MigrationStatus): void {
    const migration = this.activeMigrations.get(roomId);
    if (migration) {
      migration.status = status;
    }
  }

  /**
   * 通过 Redis 向源 Worker 请求快照
   */
  private async requestSnapshot(roomId: string, workerId: string): Promise<RoomSnapshot | null> {
    // 发送创建快照命令
    const channel = `gf:rpc:worker:${workerId}`;
    const requestId = `snapshot:${roomId}:${Date.now()}`;
    
    const message = JSON.stringify({
      type: 'migration:snapshot',
      requestId,
      roomId,
    });

    // 等待响应
    const responseKey = `gf:migration:response:${requestId}`;
    
    await this.redisService.client.publish(channel, message);
    
    // 轮询等待响应（最多等待 30 秒）
    const timeout = 30000;
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      const response = await this.redisService.client.get(responseKey);
      if (response) {
        await this.redisService.client.del(responseKey);
        const parsed = JSON.parse(response);
        return parsed.snapshot || null;
      }
      await this.sleep(100);
    }

    return null;
  }

  /**
   * 通过 Redis 向目标 Worker 请求恢复
   */
  private async requestRestore(snapshot: RoomSnapshot, workerId: string): Promise<boolean> {
    const channel = `gf:rpc:worker:${workerId}`;
    const requestId = `restore:${snapshot.roomId}:${Date.now()}`;
    
    const message = JSON.stringify({
      type: 'migration:restore',
      requestId,
      snapshot,
    });

    const responseKey = `gf:migration:response:${requestId}`;
    
    await this.redisService.client.publish(channel, message);
    
    // 轮询等待响应
    const timeout = 30000;
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      const response = await this.redisService.client.get(responseKey);
      if (response) {
        await this.redisService.client.del(responseKey);
        const parsed = JSON.parse(response);
        return parsed.success === true;
      }
      await this.sleep(100);
    }

    return false;
  }

  /**
   * 请求清理源 Worker 上的房间
   */
  private async requestCleanup(roomId: string, workerId: string): Promise<void> {
    const channel = `gf:rpc:worker:${workerId}`;
    
    const message = JSON.stringify({
      type: 'migration:cleanup',
      roomId,
    });

    await this.redisService.client.publish(channel, message);
  }

  /**
   * 获取当前迁移状态
   */
  getMigrationStatus(roomId: string): MigrationStatus | null {
    const migration = this.activeMigrations.get(roomId);
    return migration?.status || null;
  }

  /**
   * 获取所有活跃迁移
   */
  getActiveMigrations(): Array<{
    roomId: string;
    status: MigrationStatus;
    startTime: number;
    request: RoomMigrationRequest;
  }> {
    return Array.from(this.activeMigrations.entries()).map(([roomId, data]) => ({
      roomId,
      ...data,
    }));
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { MigrationService } from '../migration/migration.service';
import { RoomSnapshot } from '@roomkit/core';

/**
 * Worker RPC 处理服务
 * 监听来自 Gateway 的 RPC 调用（房间迁移请求）
 */
@Injectable()
export class WorkerRpcService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorkerRpcService.name);
  private subscriber: ReturnType<typeof this.redisService.client.duplicate> | null = null;
  private isListening = false;

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly migrationService: MigrationService,
  ) {}

  async onModuleInit() {
    await this.startListening();
  }

  async onModuleDestroy() {
    await this.stopListening();
  }

  /**
   * 开始监听 RPC 频道
   */
  private async startListening(): Promise<void> {
    if (this.isListening) {
      return;
    }

    const workerId = this.configService.workerId;
    const channel = `gw:rpc:worker:${workerId}`;

    try {
      // 创建订阅客户端
      this.subscriber = this.redisService.client.duplicate();
      await this.subscriber.connect();

      // 订阅 RPC 频道
      await this.subscriber.subscribe(channel);
      
      // 设置消息处理器
      this.subscriber.on('message', async (ch: string, message: string) => {
        if (ch === channel) {
          await this.handleRpcMessage(message);
        }
      });

      this.isListening = true;
      this.logger.log(`Started listening on RPC channel: ${channel}`);
    } catch (error) {
      this.logger.error(`Failed to start RPC listener`, error);
      throw error;
    }
  }

  /**
   * 停止监听
   */
  private async stopListening(): Promise<void> {
    if (!this.isListening || !this.subscriber) {
      return;
    }

    try {
      const workerId = this.configService.workerId;
      const channel = `gw:rpc:worker:${workerId}`;
      
      await this.subscriber.unsubscribe(channel);
      await this.subscriber.disconnect();
      
      this.subscriber = null;
      this.isListening = false;
      
      this.logger.log('Stopped RPC listener');
    } catch (error) {
      this.logger.error('Failed to stop RPC listener', error);
    }
  }

  /**
   * 处理收到的 RPC 消息
   */
  private async handleRpcMessage(message: string): Promise<void> {
    try {
      const data = JSON.parse(message);
      const { type, requestId } = data;

      this.logger.debug(`Received RPC message: ${type}, requestId: ${requestId}`);

      switch (type) {
        case 'migration:snapshot':
          await this.handleSnapshotRequest(data);
          break;

        case 'migration:restore':
          await this.handleRestoreRequest(data);
          break;

        case 'migration:cleanup':
          await this.handleCleanupRequest(data);
          break;

        default:
          this.logger.warn(`Unknown RPC message type: ${type}`);
      }
    } catch (error) {
      this.logger.error('Failed to handle RPC message', error);
    }
  }

  /**
   * 处理快照请求
   */
  private async handleSnapshotRequest(data: any): Promise<void> {
    const { requestId, roomId } = data;

    try {
      const snapshot = await this.migrationService.createSnapshot(roomId);
      
      // 将快照结果写入 Redis
      const responseKey = `gf:migration:response:${requestId}`;
      const response = JSON.stringify({
        success: !!snapshot,
        snapshot,
        timestamp: Date.now(),
      });
      
      await this.redisService.client.set(responseKey, response, 'EX', 60);

      this.logger.log(`Snapshot created for room ${roomId}, requestId: ${requestId}`);
    } catch (error) {
      this.logger.error(`Failed to create snapshot for room ${roomId}`, error);
      
      // 写入错误响应
      const responseKey = `gf:migration:response:${requestId}`;
      const response = JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: Date.now(),
      });
      
      await this.redisService.client.set(responseKey, response, 'EX', 60);
    }
  }

  /**
   * 处理恢复请求
   */
  private async handleRestoreRequest(data: any): Promise<void> {
    const { requestId, snapshot } = data;

    if (!snapshot || !this.isValidSnapshot(snapshot)) {
      this.logger.error(`Invalid snapshot received for requestId: ${requestId}`);
      await this.sendResponse(requestId, { success: false, error: 'Invalid snapshot' });
      return;
    }

    try {
      const success = await this.migrationService.restoreFromSnapshot(snapshot as RoomSnapshot);
      
      await this.sendResponse(requestId, {
        success,
        roomId: snapshot.roomId,
        timestamp: Date.now(),
      });

      this.logger.log(`Room ${snapshot.roomId} restore ${success ? 'succeeded' : 'failed'}, requestId: ${requestId}`);
    } catch (error) {
      this.logger.error(`Failed to restore room from snapshot`, error);
      
      await this.sendResponse(requestId, {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: Date.now(),
      });
    }
  }

  /**
   * 处理清理请求
   */
  private async handleCleanupRequest(data: any): Promise<void> {
    const { roomId } = data;

    try {
      await this.migrationService.cleanupSourceRoom(roomId);
      this.logger.log(`Cleaned up source room ${roomId}`);
    } catch (error) {
      this.logger.error(`Failed to cleanup room ${roomId}`, error);
    }
  }

  /**
   * 发送 RPC 响应
   */
  private async sendResponse(requestId: string, response: any): Promise<void> {
    const responseKey = `gf:migration:response:${requestId}`;
    await this.redisService.client.set(
      responseKey,
      JSON.stringify(response),
      'EX',
      60
    );
  }

  /**
   * 验证快照数据是否有效
   */
  private isValidSnapshot(snapshot: any): boolean {
    return (
      snapshot &&
      typeof snapshot === 'object' &&
      typeof snapshot.roomId === 'string' &&
      typeof snapshot.gameType === 'string' &&
      Array.isArray(snapshot.players) &&
      snapshot.state !== undefined
    );
  }
}

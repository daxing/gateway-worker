/**
 * Gateway优雅关闭服务
 * 
 * 功能：
 * 1. 标记节点为draining状态
 * 2. 拒绝新连接
 * 3. 等待现有连接处理完成
 * 4. 清理资源
 */

import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { RedisService } from '../redis/redis.service.js';
import { ConnectionService } from '../connection/connection.service.js';
import { ConfigService } from '../config/config.service.js';

export interface GracefulShutdownOptions {
  /** 优雅关闭超时时间（毫秒） */
  timeout?: number;
  /** 是否强制关闭 */
  force?: boolean;
}

@Injectable()
export class GracefulShutdownService implements OnModuleDestroy {
  private readonly logger = new Logger(GracefulShutdownService.name);
  private isShuttingDown = false;
  private shutdownPromise?: Promise<void>;

  constructor(
    private readonly redis: RedisService,
    private readonly connectionService: ConnectionService,
    private readonly config: ConfigService,
  ) {}

  /**
   * 检查是否正在关闭
   */
  get isInShutdown(): boolean {
    return this.isShuttingDown;
  }

  /**
   * 开始优雅关闭流程
   */
  async startShutdown(options: GracefulShutdownOptions = {}): Promise<void> {
    if (this.isShuttingDown) {
      this.logger.warn('Shutdown already in progress');
      return this.shutdownPromise;
    }

    this.isShuttingDown = true;
    const { timeout = 60000, force = false } = options;

    this.shutdownPromise = this._executeShutdown(timeout, force);
    return this.shutdownPromise;
  }

  /**
   * 执行关闭流程
   */
  private async _executeShutdown(timeout: number, force: boolean): Promise<void> {
    const gatewayId = this.config.gatewayId;
    this.logger.log(`Starting graceful shutdown for gateway ${gatewayId}`);

    try {
      // 1. 标记为draining状态（不接受新连接）
      await this.setDrainingStatus();

      if (force) {
        // 强制关闭：直接断开所有连接
        this.logger.warn('Force shutdown requested');
        await this.disconnectAllConnections();
        await this.cleanup();
        return;
      }

      // 2. 等待现有连接处理完成（带超时）
      const connectionsFinished = await this.waitForConnectionsToFinish(timeout);

      if (!connectionsFinished) {
        const remaining = this.connectionService.getConnectionCount();
        this.logger.warn(`Shutdown timeout after ${timeout}ms, ${remaining} connections remaining`);
        
        // 超时后强制断开
        await this.disconnectAllConnections();
      }

      // 3. 清理资源
      await this.cleanup();

      this.logger.log('Graceful shutdown completed');
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Error during graceful shutdown: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * 设置节点为draining状态
   */
  private async setDrainingStatus(): Promise<void> {
    const gatewayId = this.config.gatewayId;

    try {
      // 更新Gateway状态为draining
      await this.redis.client.hset(
        `gw:gateway:${gatewayId}`,
        'status',
        'draining',
      );
      await this.redis.client.hset(
        `gw:gateway:${gatewayId}`,
        'drainingStartedAt',
        Date.now().toString(),
      );

      // 延长TTL，确保draining期间不会过期
      await this.redis.client.expire(`gw:gateway:${gatewayId}`, 120);

      this.logger.log(`Gateway ${gatewayId} marked as draining`);
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Failed to set draining status: ${err.message}`);
      throw error;
    }
  }

  /**
   * 等待所有连接结束
   */
  private async waitForConnectionsToFinish(timeout: number): Promise<boolean> {
    const startTime = Date.now();
    const checkInterval = 1000; // 每秒检查一次

    while (this.connectionService.getConnectionCount() > 0) {
      const elapsed = Date.now() - startTime;

      if (elapsed >= timeout) {
        return false; // 超时
      }

      const remainingConnections = this.connectionService.getConnectionCount();
      this.logger.log(
        `Waiting for ${remainingConnections} connections to finish... (${Math.floor(elapsed / 1000)}s elapsed)`,
      );

      await this.sleep(checkInterval);
    }

    return true; // 所有连接已结束
  }

  /**
   * 断开所有连接
   */
  private async disconnectAllConnections(): Promise<void> {
    const connections = this.connectionService.getAllConnections();
    const count = connections.size;

    if (count === 0) {
      this.logger.log('No connections to disconnect');
      return;
    }

    this.logger.log(`Disconnecting ${count} connections...`);

    for (const [connectionId, connection] of connections.entries()) {
      try {
        this.connectionService.removeConnection(connectionId, 'server_shutdown');
      } catch (error) {
        const err = error as Error;
        this.logger.error(`Error disconnecting ${connectionId}: ${err.message}`);
      }
    }

    this.logger.log(`Disconnected ${count} connections`);
  }

  /**
   * 清理资源
   */
  private async cleanup(): Promise<void> {
    const gatewayId = this.config.gatewayId;

    try {
      // 删除Gateway注册信息
      await this.redis.client.del(`gw:gateway:${gatewayId}`);

      this.logger.log('Cleanup completed');
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Error during cleanup: ${err.message}`);
    }
  }

  /**
   * 模块销毁时的钩子
   */
  async onModuleDestroy(): Promise<void> {
    if (!this.isShuttingDown) {
      await this.startShutdown({ timeout: 30000 });
    }
  }

  /**
   * 工具：Sleep
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

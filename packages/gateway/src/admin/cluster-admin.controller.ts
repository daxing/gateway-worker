import { Controller, Get, Post, Body, Param, Query, HttpCode, HttpStatus } from '@nestjs/common';
import { ClusterAdminService } from './cluster-admin.service';

/**
 * 集群管理 Admin API
 * 提供热更新、负载管理、迁移等高级功能
 */
@Controller('admin/cluster')
export class ClusterAdminController {
  constructor(private readonly clusterAdminService: ClusterAdminService) {}

  /**
   * 获取集群整体状态
   */
  @Get('status')
  getClusterStatus() {
    return this.clusterAdminService.getClusterStatus();
  }

  /**
   * 获取Worker详细负载信息
   */
  @Get('worker/:workerId/load')
  getWorkerLoad(@Param('workerId') workerId: string) {
    return this.clusterAdminService.getWorkerLoad(workerId);
  }

  /**
   * 获取Gateway详细负载信息
   */
  @Get('gateway/:gatewayId/load')
  getGatewayLoad(@Param('gatewayId') gatewayId: string) {
    return this.clusterAdminService.getGatewayLoad(gatewayId);
  }

  /**
   * 生成迁移计划
   */
  @Post('migration/plan')
  @HttpCode(HttpStatus.OK)
  createMigrationPlan(
    @Body()
    body: {
      sourceWorkerId: string;
      strategy?: 'balanced' | 'affinity' | 'manual';
      targetWorkerIds?: string[];
    }
  ) {
    return this.clusterAdminService.createMigrationPlan(
      body.sourceWorkerId,
      body.strategy,
      body.targetWorkerIds
    );
  }

  /**
   * 执行迁移计划
   */
  @Post('migration/execute')
  @HttpCode(HttpStatus.OK)
  executeMigration(
    @Body()
    body: {
      sourceWorkerId: string;
      targetWorkerIds?: string[];
      strategy?: 'balanced' | 'affinity';
      config?: {
        parallelism?: number;
        timeout?: number;
      };
    }
  ) {
    return this.clusterAdminService.executeMigration(body);
  }

  /**
   * 查询迁移进度
   */
  @Get('migration/:migrationId/status')
  getMigrationStatus(@Param('migrationId') migrationId: string) {
    return this.clusterAdminService.getMigrationStatus(migrationId);
  }

  /**
   * 获取所有活跃迁移
   */
  @Get('migration/active')
  getActiveMigrations() {
    return this.clusterAdminService.getActiveMigrations();
  }

  /**
   * 取消迁移
   */
  @Post('migration/:migrationId/cancel')
  @HttpCode(HttpStatus.OK)
  cancelMigration(@Param('migrationId') migrationId: string) {
    return this.clusterAdminService.cancelMigration(migrationId);
  }

  /**
   * Gateway通知重连
   */
  @Post('gateway/:gatewayId/notify-reconnect')
  @HttpCode(HttpStatus.OK)
  notifyGatewayReconnect(
    @Param('gatewayId') gatewayId: string,
    @Body() body: { reason?: string; gracePeriod?: number }
  ) {
    return this.clusterAdminService.notifyGatewayReconnect(
      gatewayId,
      body.reason,
      body.gracePeriod
    );
  }

  /**
   * 开始滚动更新
   */
  @Post('rolling-update/start')
  @HttpCode(HttpStatus.OK)
  startRollingUpdate(
    @Body()
    body: {
      targetType: 'worker' | 'gateway';
      targetIds?: string[];
      newVersion?: string;
      config?: {
        maxConcurrent?: number;
        waitBetween?: number;
        healthCheckTimeout?: number;
        autoRollback?: boolean;
      };
    }
  ) {
    return this.clusterAdminService.startRollingUpdate(body);
  }

  /**
   * 查询滚动更新状态
   */
  @Get('rolling-update/:updateId/status')
  getRollingUpdateStatus(@Param('updateId') updateId: string) {
    return this.clusterAdminService.getRollingUpdateStatus(updateId);
  }

  /**
   * 暂停滚动更新
   */
  @Post('rolling-update/:updateId/pause')
  @HttpCode(HttpStatus.OK)
  pauseRollingUpdate(@Param('updateId') updateId: string) {
    return this.clusterAdminService.pauseRollingUpdate(updateId);
  }

  /**
   * 继续滚动更新
   */
  @Post('rolling-update/:updateId/resume')
  @HttpCode(HttpStatus.OK)
  resumeRollingUpdate(@Param('updateId') updateId: string) {
    return this.clusterAdminService.resumeRollingUpdate(updateId);
  }

  /**
   * 取消滚动更新
   */
  @Post('rolling-update/:updateId/cancel')
  @HttpCode(HttpStatus.OK)
  cancelRollingUpdate(@Param('updateId') updateId: string) {
    return this.clusterAdminService.cancelRollingUpdate(updateId);
  }
}

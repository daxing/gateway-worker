import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { LoadBalancerService, WorkerLoad, GatewayLoad } from '../loadbalancer/load-balancer.service';
import { MigrationPlannerService, MigrationPlan } from '../loadbalancer/migration-planner.service';
import { RedisService } from '../redis/redis.service';
import { ConnectionService } from '../connection/connection.service';
import { ConfigService } from '../config/config.service';

/**
 * 迁移执行状态
 */
interface MigrationExecution {
  migrationId: string;
  plan: MigrationPlan;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: {
    total: number;
    completed: number;
    failed: number;
    percentage: number;
  };
  startTime: number;
  endTime?: number;
  errors: Array<{ roomId: string; error: string; timestamp: number }>;
}

/**
 * 滚动更新状态
 */
interface RollingUpdate {
  updateId: string;
  targetType: 'worker' | 'gateway';
  targetIds: string[];
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  currentNodeIndex: number;
  nodes: Array<{
    nodeId: string;
    status: 'pending' | 'migrating' | 'restarting' | 'verifying' | 'completed' | 'failed';
    progress?: number;
    startTime?: number;
    endTime?: number;
    error?: string;
  }>;
  startTime: number;
  config: {
    maxConcurrent: number;
    waitBetween: number;
    healthCheckTimeout: number;
    autoRollback: boolean;
  };
}

/**
 * 集群管理服务
 */
@Injectable()
export class ClusterAdminService {
  private readonly logger = new Logger(ClusterAdminService.name);

  // 活跃的迁移任务
  private activeMigrations = new Map<string, MigrationExecution>();
  
  // 活跃的滚动更新
  private activeRollingUpdates = new Map<string, RollingUpdate>();

  constructor(
    private readonly loadBalancerService: LoadBalancerService,
    private readonly migrationPlannerService: MigrationPlannerService,
    private readonly redisService: RedisService,
    private readonly connectionService: ConnectionService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * 获取集群状态
   */
  async getClusterStatus() {
    const workers = await this.loadBalancerService.getAllWorkerLoads();
    const gateways = await this.loadBalancerService.getAllGatewayLoads();

    const totalRooms = workers.reduce((sum, w) => sum + w.roomCount, 0);
    const totalPlayers = workers.reduce((sum, w) => sum + w.playerCount, 0);
    const totalConnections = gateways.reduce((sum, g) => sum + g.connectionCount, 0);

    const healthyWorkers = workers.filter(w => w.status === 'active').length;
    const healthyGateways = gateways.filter(g => g.status === 'active').length;
    const drainingNodes = 
      workers.filter(w => w.status === 'draining').length +
      gateways.filter(g => g.status === 'draining').length;

    return {
      timestamp: Date.now(),
      gateways: gateways.map(g => ({
        id: g.gatewayId,
        status: g.status,
        connectionCount: g.connectionCount,
        maxConnections: g.maxConnections,
        utilization: g.connectionUtilization,
        score: g.score,
      })),
      workers: workers.map(w => ({
        id: w.workerId,
        status: w.status,
        roomCount: w.roomCount,
        playerCount: w.playerCount,
        maxRooms: w.maxRooms,
        utilization: w.roomUtilization,
        score: w.score,
        gameTypes: w.gameTypes,
      })),
      summary: {
        totalGateways: gateways.length,
        totalWorkers: workers.length,
        totalConnections,
        totalRooms,
        totalPlayers,
        healthyNodes: healthyWorkers + healthyGateways,
        drainingNodes,
      },
      activeMigrations: this.activeMigrations.size,
      activeRollingUpdates: this.activeRollingUpdates.size,
    };
  }

  /**
   * 获取Worker负载详情
   */
  async getWorkerLoad(workerId: string) {
    const load = await this.loadBalancerService.getWorkerLoad(workerId);
    
    if (!load) {
      throw new NotFoundException(`Worker ${workerId} not found`);
    }

    const available = load.maxRooms - load.roomCount;
    const canAcceptMigration = load.status === 'active' && load.roomUtilization < 0.85;

    return {
      workerId: load.workerId,
      load: {
        score: load.score,
        roomCount: load.roomCount,
        playerCount: load.playerCount,
        maxRooms: load.maxRooms,
        roomUtilization: load.roomUtilization,
        playerDensity: load.playerDensity,
        memoryUsage: load.memoryUsage,
        cpuUsage: load.cpuUsage,
        avgResponseTime: load.avgResponseTime,
        lastHeartbeat: load.lastHeartbeat,
        status: load.status,
        gameTypes: load.gameTypes,
      },
      recommendations: {
        shouldScale: load.roomUtilization > 0.8,
        canAcceptMigration,
        availableCapacity: available,
        suggestedAction: this.getSuggestedAction(load),
      },
    };
  }

  /**
   * 获取Gateway负载详情
   */
  async getGatewayLoad(gatewayId: string) {
    const load = await this.loadBalancerService.getGatewayLoad(gatewayId);
    
    if (!load) {
      throw new NotFoundException(`Gateway ${gatewayId} not found`);
    }

    return {
      gatewayId: load.gatewayId,
      load: {
        score: load.score,
        connectionCount: load.connectionCount,
        maxConnections: load.maxConnections,
        connectionUtilization: load.connectionUtilization,
        lastHeartbeat: load.lastHeartbeat,
        status: load.status,
      },
      recommendations: {
        shouldScale: load.connectionUtilization > 0.8,
        availableCapacity: load.maxConnections - load.connectionCount,
      },
    };
  }

  /**
   * 获取建议操作
   */
  private getSuggestedAction(load: WorkerLoad): string {
    if (load.roomUtilization > 0.9) {
      return 'Scale up: Worker is near capacity';
    }
    if (load.roomUtilization > 0.8) {
      return 'Monitor: Worker is at 80% capacity';
    }
    if (load.status === 'draining') {
      return 'Draining: Migrate rooms to other workers';
    }
    if (load.roomUtilization < 0.2 && load.roomCount > 0) {
      return 'Consider consolidation: Low utilization';
    }
    return 'Normal: No action needed';
  }

  /**
   * 创建迁移计划
   */
  async createMigrationPlan(
    sourceWorkerId: string,
    strategy: 'balanced' | 'affinity' | 'manual' = 'balanced',
    targetWorkerIds?: string[]
  ) {
    const plan = await this.migrationPlannerService.createMigrationPlan(
      sourceWorkerId,
      strategy,
      targetWorkerIds
    );

    const validation = await this.migrationPlannerService.validatePlan(plan);

    return {
      plan,
      validation,
    };
  }

  /**
   * 执行迁移
   */
  async executeMigration(options: {
    sourceWorkerId: string;
    targetWorkerIds?: string[];
    strategy?: 'balanced' | 'affinity';
    config?: {
      parallelism?: number;
      timeout?: number;
    };
  }) {
    const { sourceWorkerId, targetWorkerIds, strategy = 'balanced', config = {} } = options;

    // 生成迁移计划
    const plan = await this.migrationPlannerService.createMigrationPlan(
      sourceWorkerId,
      strategy,
      targetWorkerIds
    );

    // 验证计划
    const validation = await this.migrationPlannerService.validatePlan(plan);
    if (!validation.valid) {
      return {
        success: false,
        errors: validation.errors,
      };
    }

    // 创建迁移执行
    const migrationId = `mig-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const execution: MigrationExecution = {
      migrationId,
      plan,
      status: 'pending',
      progress: {
        total: plan.totalRooms,
        completed: 0,
        failed: 0,
        percentage: 0,
      },
      startTime: Date.now(),
      errors: [],
    };

    this.activeMigrations.set(migrationId, execution);

    // 异步执行迁移
    this.executeMigrationAsync(migrationId, plan, config).catch(error => {
      this.logger.error(`Migration ${migrationId} failed:`, error);
      execution.status = 'failed';
      execution.endTime = Date.now();
    });

    return {
      success: true,
      migrationId,
      status: 'started',
      estimatedTime: plan.estimatedTime,
    };
  }

  /**
   * 异步执行迁移
   */
  private async executeMigrationAsync(
    migrationId: string,
    plan: MigrationPlan,
    config: { parallelism?: number; timeout?: number }
  ) {
    const execution = this.activeMigrations.get(migrationId);
    if (!execution) return;

    execution.status = 'running';

    const parallelism = config.parallelism || 10;
    let completed = 0;
    let failed = 0;

    // 遍历每个分配
    for (const assignment of plan.assignments) {
      const { targetWorkerId, roomIds } = assignment;

      // 批量迁移（按并发数分批）
      for (let i = 0; i < roomIds.length; i += parallelism) {
        const batch = roomIds.slice(i, i + parallelism);
        
        const results = await Promise.allSettled(
          batch.map(roomId => this.migrateRoom(roomId, plan.sourceWorkerId, targetWorkerId))
        );

        for (let j = 0; j < results.length; j++) {
          const result = results[j];
          const roomId = batch[j];

          if (result.status === 'fulfilled' && result.value) {
            completed++;
          } else {
            failed++;
            execution.errors.push({
              roomId,
              error: result.status === 'rejected' ? result.reason.message : 'Migration failed',
              timestamp: Date.now(),
            });
          }
        }

        // 更新进度
        execution.progress.completed = completed;
        execution.progress.failed = failed;
        execution.progress.percentage = Math.round((completed + failed) / execution.progress.total * 100);
      }
    }

    // 完成
    execution.status = failed > execution.progress.total * 0.1 ? 'failed' : 'completed';
    execution.endTime = Date.now();

    this.logger.log(
      `Migration ${migrationId} ${execution.status}: ${completed} succeeded, ${failed} failed`
    );
  }

  /**
   * 迁移单个房间（通过Redis RPC）
   */
  private async migrateRoom(
    roomId: string,
    sourceWorkerId: string,
    targetWorkerId: string
  ): Promise<boolean> {
    // 通过Redis发送迁移请求给Worker
    // Worker的MigrationService会处理实际迁移
    const requestId = `migrate-${roomId}-${Date.now()}`;
    
    await this.redisService.publish(`gw:rpc:worker:${sourceWorkerId}`, {
      type: 'migration:start',
      requestId,
      roomId,
      targetWorkerId,
    });

    // 简化实现：实际应该等待响应
    // 这里先返回true，实际实现需要通过Redis等待Worker响应
    return true;
  }

  /**
   * 获取迁移状态
   */
  getMigrationStatus(migrationId: string) {
    const execution = this.activeMigrations.get(migrationId);
    
    if (!execution) {
      throw new NotFoundException(`Migration ${migrationId} not found`);
    }

    const estimatedCompletionTime = execution.status === 'running'
      ? execution.startTime + execution.plan.estimatedTime
      : undefined;

    return {
      migrationId: execution.migrationId,
      status: execution.status,
      progress: execution.progress,
      startTime: execution.startTime,
      endTime: execution.endTime,
      estimatedCompletionTime,
      errors: execution.errors.slice(-10), // 最近10个错误
      plan: {
        sourceWorkerId: execution.plan.sourceWorkerId,
        totalRooms: execution.plan.totalRooms,
        strategy: execution.plan.strategy,
        assignments: execution.plan.assignments.map(a => ({
          targetWorkerId: a.targetWorkerId,
          roomCount: a.roomCount,
        })),
      },
    };
  }

  /**
   * 获取所有活跃迁移
   */
  getActiveMigrations() {
    return Array.from(this.activeMigrations.values()).map(execution => ({
      migrationId: execution.migrationId,
      status: execution.status,
      progress: execution.progress,
      startTime: execution.startTime,
      sourceWorkerId: execution.plan.sourceWorkerId,
    }));
  }

  /**
   * 取消迁移
   */
  cancelMigration(migrationId: string) {
    const execution = this.activeMigrations.get(migrationId);
    
    if (!execution) {
      throw new NotFoundException(`Migration ${migrationId} not found`);
    }

    if (execution.status === 'completed' || execution.status === 'failed') {
      return {
        success: false,
        error: `Cannot cancel ${execution.status} migration`,
      };
    }

    execution.status = 'cancelled';
    execution.endTime = Date.now();

    this.logger.log(`Migration ${migrationId} cancelled`);

    return {
      success: true,
      migrationId,
      status: 'cancelled',
    };
  }

  /**
   * Gateway通知重连
   */
  async notifyGatewayReconnect(
    gatewayId: string,
    reason: string = 'server_update',
    gracePeriod: number = 5000
  ) {
    // 检查是否是当前Gateway
    if (gatewayId !== this.configService.gatewayId) {
      // 如果是其他Gateway，通过Redis发送通知
      await this.redisService.publish(`gw:rpc:gateway:${gatewayId}`, {
        type: 'notify_reconnect',
        reason,
        gracePeriod,
      });

      this.logger.log(`Sent reconnect notification to gateway ${gatewayId} via Redis`);

      return {
        success: true,
        gatewayId,
        reason,
        gracePeriod,
        method: 'redis',
      };
    }

    // 当前Gateway：直接广播到所有连接
    const result = this.connectionService.broadcastReconnect(reason, gracePeriod);

    this.logger.log(
      `Notified gateway ${gatewayId} to trigger reconnect: ` +
      `${result.notified} succeeded, ${result.failed} failed`
    );

    return {
      success: true,
      gatewayId,
      reason,
      gracePeriod,
      notifiedConnections: result.notified,
      failedNotifications: result.failed,
      method: 'direct',
    };
  }

  /**
   * 开始滚动更新
   */
  async startRollingUpdate(options: {
    targetType: 'worker' | 'gateway';
    targetIds?: string[];
    newVersion?: string;
    config?: {
      maxConcurrent?: number;
      waitBetween?: number;
      healthCheckTimeout?: number;
      autoRollback?: boolean;
    };
  }) {
    const {
      targetType,
      targetIds,
      newVersion,
      config = {},
    } = options;

    // 获取目标节点列表
    let targets: string[];
    if (targetIds && targetIds.length > 0) {
      targets = targetIds;
    } else {
      // 获取所有节点
      if (targetType === 'worker') {
        const workers = await this.loadBalancerService.getAllWorkerLoads();
        targets = workers.map(w => w.workerId);
      } else {
        const gateways = await this.loadBalancerService.getAllGatewayLoads();
        targets = gateways.map(g => g.gatewayId);
      }
    }

    const updateId = `upd-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const rollingUpdate: RollingUpdate = {
      updateId,
      targetType,
      targetIds: targets,
      status: 'pending',
      currentNodeIndex: 0,
      nodes: targets.map(id => ({
        nodeId: id,
        status: 'pending',
      })),
      startTime: Date.now(),
      config: {
        maxConcurrent: config.maxConcurrent || 1,
        waitBetween: config.waitBetween || 30,
        healthCheckTimeout: config.healthCheckTimeout || 60,
        autoRollback: config.autoRollback !== false,
      },
    };

    this.activeRollingUpdates.set(updateId, rollingUpdate);

    this.logger.log(
      `Started rolling update ${updateId}: ${targetType}, ${targets.length} nodes`
    );

    // 异步执行
    this.executeRollingUpdateAsync(updateId).catch(error => {
      this.logger.error(`Rolling update ${updateId} failed:`, error);
      rollingUpdate.status = 'failed';
    });

    return {
      success: true,
      updateId,
      affectedNodes: targets,
      estimatedDuration: targets.length * (config.waitBetween || 30) + targets.length * 60,
    };
  }

  /**
   * 异步执行滚动更新
   */
  private async executeRollingUpdateAsync(updateId: string) {
    const update = this.activeRollingUpdates.get(updateId);
    if (!update) return;

    update.status = 'running';

    // 简化实现：实际需要调用K8s API或Docker API来重启节点
    // 这里只是框架，展示流程
    
    this.logger.log(`Rolling update ${updateId} would execute here`);
    
    // 标记为完成（实际实现会逐个处理节点）
    update.status = 'completed';
  }

  /**
   * 获取滚动更新状态
   */
  getRollingUpdateStatus(updateId: string) {
    const update = this.activeRollingUpdates.get(updateId);
    
    if (!update) {
      throw new NotFoundException(`Rolling update ${updateId} not found`);
    }

    const completed = update.nodes.filter(n => n.status === 'completed').length;
    const failed = update.nodes.filter(n => n.status === 'failed').length;

    return {
      updateId: update.updateId,
      status: update.status,
      currentNode: update.nodes[update.currentNodeIndex]?.nodeId,
      progress: {
        total: update.nodes.length,
        completed,
        failed,
        percentage: Math.round((completed + failed) / update.nodes.length * 100),
      },
      nodes: update.nodes,
      startTime: update.startTime,
    };
  }

  /**
   * 暂停滚动更新
   */
  pauseRollingUpdate(updateId: string) {
    const update = this.activeRollingUpdates.get(updateId);
    
    if (!update) {
      throw new NotFoundException(`Rolling update ${updateId} not found`);
    }

    if (update.status !== 'running') {
      return {
        success: false,
        error: `Cannot pause ${update.status} update`,
      };
    }

    update.status = 'paused';

    return {
      success: true,
      updateId,
      status: 'paused',
    };
  }

  /**
   * 继续滚动更新
   */
  resumeRollingUpdate(updateId: string) {
    const update = this.activeRollingUpdates.get(updateId);
    
    if (!update) {
      throw new NotFoundException(`Rolling update ${updateId} not found`);
    }

    if (update.status !== 'paused') {
      return {
        success: false,
        error: `Cannot resume ${update.status} update`,
      };
    }

    update.status = 'running';

    return {
      success: true,
      updateId,
      status: 'running',
    };
  }

  /**
   * 取消滚动更新
   */
  cancelRollingUpdate(updateId: string) {
    const update = this.activeRollingUpdates.get(updateId);
    
    if (!update) {
      throw new NotFoundException(`Rolling update ${updateId} not found`);
    }

    if (update.status === 'completed' || update.status === 'failed') {
      return {
        success: false,
        error: `Cannot cancel ${update.status} update`,
      };
    }

    update.status = 'cancelled';

    return {
      success: true,
      updateId,
      status: 'cancelled',
    };
  }
}

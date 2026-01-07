import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { LoadBalancerService, WorkerLoad } from '../loadbalancer/load-balancer.service';
import { RedisKeys } from '@roomkit/core';

/**
 * 迁移计划
 */
export interface MigrationPlan {
  sourceWorkerId: string;
  totalRooms: number;
  strategy: 'balanced' | 'affinity' | 'manual';
  assignments: MigrationAssignment[];
  estimatedTime: number;  // 毫秒
  risks: string[];
}

/**
 * 迁移分配
 */
export interface MigrationAssignment {
  targetWorkerId: string;
  roomIds: string[];
  roomCount: number;
}

/**
 * 房间信息（用于迁移规划）
 */
export interface RoomInfo {
  roomId: string;
  gameType: string;
  playerCount: number;
  age: number;  // 房间存在时间（毫秒）
}

/**
 * 迁移策略
 */
export type MigrationStrategy = 'balanced' | 'affinity' | 'manual';

/**
 * 迁移规划器配置
 */
export interface MigrationPlannerConfig {
  // 时间估算
  avgMigrationTimePerRoom: number;  // 每个房间平均迁移时间（毫秒）
  parallelism: number;               // 并发迁移数量
  
  // 容量检查
  minAvailableCapacity: number;      // 最小剩余容量（百分比）
  maxTargetUtilization: number;      // 目标Worker最大利用率
  
  // 风险评估
  maxFailureRate: number;            // 最大可接受失败率
}

const DEFAULT_CONFIG: MigrationPlannerConfig = {
  avgMigrationTimePerRoom: 200,
  parallelism: 10,
  minAvailableCapacity: 0.1,
  maxTargetUtilization: 0.85,
  maxFailureRate: 0.05,
};

/**
 * 迁移规划服务
 * 负责生成和验证迁移计划
 */
@Injectable()
export class MigrationPlannerService {
  private readonly logger = new Logger(MigrationPlannerService.name);
  private config: MigrationPlannerConfig = DEFAULT_CONFIG;

  constructor(
    private readonly redisService: RedisService,
    private readonly loadBalancerService: LoadBalancerService,
  ) {}

  /**
   * 更新配置
   */
  updateConfig(config: Partial<MigrationPlannerConfig>) {
    this.config = { ...this.config, ...config };
    this.logger.log('MigrationPlanner config updated');
  }

  /**
   * 生成迁移计划
   */
  async createMigrationPlan(
    sourceWorkerId: string,
    strategy: MigrationStrategy = 'balanced',
    targetWorkerIds?: string[]
  ): Promise<MigrationPlan> {
    this.logger.log(`Creating migration plan for ${sourceWorkerId} with strategy: ${strategy}`);

    // 1. 获取源Worker上的所有房间
    const rooms = await this.getRoomsByWorker(sourceWorkerId);
    
    if (rooms.length === 0) {
      return {
        sourceWorkerId,
        totalRooms: 0,
        strategy,
        assignments: [],
        estimatedTime: 0,
        risks: [],
      };
    }

    // 2. 获取可用的目标Worker
    let availableWorkers: WorkerLoad[];
    if (targetWorkerIds && targetWorkerIds.length > 0) {
      // 手动指定目标Worker
      availableWorkers = [];
      for (const workerId of targetWorkerIds) {
        const load = await this.loadBalancerService.getWorkerLoad(workerId);
        if (load && load.status === 'active') {
          availableWorkers.push(load);
        }
      }
    } else {
      // 自动选择目标Worker
      availableWorkers = await this.loadBalancerService.getAllWorkerLoads();
      availableWorkers = availableWorkers.filter(
        w => w.workerId !== sourceWorkerId && 
             w.status === 'active' &&
             w.roomUtilization < this.config.maxTargetUtilization
      );
    }

    if (availableWorkers.length === 0) {
      throw new Error('No available target workers for migration');
    }

    // 3. 根据策略生成分配方案
    let assignments: MigrationAssignment[];
    
    switch (strategy) {
      case 'affinity':
        assignments = this.createAffinityAssignments(rooms, availableWorkers);
        break;
      case 'manual':
        if (!targetWorkerIds || targetWorkerIds.length === 0) {
          throw new Error('Manual strategy requires targetWorkerIds');
        }
        assignments = this.createManualAssignments(rooms, availableWorkers);
        break;
      case 'balanced':
      default:
        assignments = this.createBalancedAssignments(rooms, availableWorkers);
        break;
    }

    // 4. 计算预估时间
    const estimatedTime = this.estimateMigrationTime(rooms.length);

    // 5. 评估风险
    const risks = this.assessRisks(rooms, assignments, availableWorkers);

    const plan: MigrationPlan = {
      sourceWorkerId,
      totalRooms: rooms.length,
      strategy,
      assignments,
      estimatedTime,
      risks,
    };

    this.logger.log(
      `Migration plan created: ${rooms.length} rooms → ${assignments.length} targets, ` +
      `estimated ${(estimatedTime / 1000).toFixed(1)}s`
    );

    return plan;
  }

  /**
   * 获取Worker上的所有房间
   */
  private async getRoomsByWorker(workerId: string): Promise<RoomInfo[]> {
    // 从Redis获取该Worker上的所有房间ID
    const roomIds = await this.redisService.client.smembers(`gw:worker:${workerId}:rooms`);
    const rooms: RoomInfo[] = [];

    for (const roomId of roomIds) {
      const roomData = await this.redisService.client.hgetall(`gw:room:${roomId}`);
      
      if (roomData && roomData.gameType) {
        rooms.push({
          roomId,
          gameType: roomData.gameType,
          playerCount: parseInt(roomData.playerCount || '0'),
          age: Date.now() - parseInt(roomData.createdAt || '0'),
        });
      }
    }

    return rooms;
  }

  /**
   * 创建均衡分配方案
   */
  private createBalancedAssignments(
    rooms: RoomInfo[],
    workers: WorkerLoad[]
  ): MigrationAssignment[] {
    // 按Worker的可用容量比例分配房间
    
    // 1. 计算每个Worker的可用容量
    const capacities = workers.map(w => ({
      workerId: w.workerId,
      available: w.maxRooms - w.roomCount,
      score: w.score,
    }));

    // 2. 计算总可用容量
    const totalCapacity = capacities.reduce((sum, c) => sum + c.available, 0);

    if (totalCapacity < rooms.length) {
      this.logger.warn(
        `Insufficient total capacity: need ${rooms.length}, have ${totalCapacity}`
      );
      // 继续执行，尽可能分配
    }

    // 3. 按容量比例分配
    const assignments: MigrationAssignment[] = [];
    let remainingRooms = [...rooms];

    for (let i = 0; i < capacities.length && remainingRooms.length > 0; i++) {
      const capacity = capacities[i];
      
      // 计算该Worker应分配的房间数
      const targetCount = i === capacities.length - 1
        ? remainingRooms.length  // 最后一个Worker接收所有剩余
        : Math.ceil((capacity.available / totalCapacity) * rooms.length);

      const assigned = remainingRooms.splice(0, Math.min(targetCount, capacity.available));

      if (assigned.length > 0) {
        assignments.push({
          targetWorkerId: capacity.workerId,
          roomIds: assigned.map(r => r.roomId),
          roomCount: assigned.length,
        });
      }
    }

    return assignments;
  }

  /**
   * 创建基于游戏类型亲和性的分配方案
   */
  private createAffinityAssignments(
    rooms: RoomInfo[],
    workers: WorkerLoad[]
  ): MigrationAssignment[] {
    // 按游戏类型分组
    const roomsByType = this.groupRoomsByGameType(rooms);
    
    const assignments: MigrationAssignment[] = [];
    const workerAssignmentMap = new Map<string, string[]>();

    // 为每种游戏类型选择最佳Worker
    for (const [gameType, typeRooms] of roomsByType) {
      // 找到支持该游戏类型的Worker
      const suitableWorkers = workers.filter(w => w.gameTypes.includes(gameType));

      if (suitableWorkers.length === 0) {
        // 如果没有专门支持的Worker，使用所有Worker
        this.logger.warn(`No workers support game type ${gameType}, using all workers`);
        this.assignRoomsToWorkers(typeRooms, workers, workerAssignmentMap);
      } else {
        // 按负载评分排序，选择最佳Worker
        suitableWorkers.sort((a, b) => a.score - b.score);
        
        // 优先分配给评分最低的Worker
        const bestWorker = suitableWorkers[0];
        const available = bestWorker.maxRooms - bestWorker.roomCount;

        if (available >= typeRooms.length) {
          // 单个Worker可以接收所有房间
          if (!workerAssignmentMap.has(bestWorker.workerId)) {
            workerAssignmentMap.set(bestWorker.workerId, []);
          }
          workerAssignmentMap.get(bestWorker.workerId)!.push(...typeRooms.map(r => r.roomId));
        } else {
          // 需要分散到多个Worker
          this.assignRoomsToWorkers(typeRooms, suitableWorkers, workerAssignmentMap);
        }
      }
    }

    // 转换为assignments格式
    for (const [workerId, roomIds] of workerAssignmentMap) {
      assignments.push({
        targetWorkerId: workerId,
        roomIds,
        roomCount: roomIds.length,
      });
    }

    return assignments;
  }

  /**
   * 创建手动指定的分配方案
   */
  private createManualAssignments(
    rooms: RoomInfo[],
    workers: WorkerLoad[]
  ): MigrationAssignment[] {
    // 手动模式：均匀分配到指定的Worker
    return this.createBalancedAssignments(rooms, workers);
  }

  /**
   * 按游戏类型分组房间
   */
  private groupRoomsByGameType(rooms: RoomInfo[]): Map<string, RoomInfo[]> {
    const groups = new Map<string, RoomInfo[]>();

    for (const room of rooms) {
      if (!groups.has(room.gameType)) {
        groups.set(room.gameType, []);
      }
      groups.get(room.gameType)!.push(room);
    }

    return groups;
  }

  /**
   * 将房间分配到Workers
   */
  private assignRoomsToWorkers(
    rooms: RoomInfo[],
    workers: WorkerLoad[],
    assignmentMap: Map<string, string[]>
  ): void {
    let remainingRooms = [...rooms];
    let workerIndex = 0;

    while (remainingRooms.length > 0 && workers.length > 0) {
      const worker = workers[workerIndex % workers.length];
      const available = worker.maxRooms - worker.roomCount;

      if (available > 0) {
        const assigned = remainingRooms.shift()!;
        
        if (!assignmentMap.has(worker.workerId)) {
          assignmentMap.set(worker.workerId, []);
        }
        assignmentMap.get(worker.workerId)!.push(assigned.roomId);
      }

      workerIndex++;
    }
  }

  /**
   * 估算迁移时间
   */
  private estimateMigrationTime(totalRooms: number): number {
    const { avgMigrationTimePerRoom, parallelism } = this.config;
    
    // 计算批次数
    const batches = Math.ceil(totalRooms / parallelism);
    
    // 每批次时间 = 平均迁移时间
    const estimatedTime = batches * avgMigrationTimePerRoom;
    
    return estimatedTime;
  }

  /**
   * 评估迁移风险
   */
  private assessRisks(
    rooms: RoomInfo[],
    assignments: MigrationAssignment[],
    workers: WorkerLoad[]
  ): string[] {
    const risks: string[] = [];

    // 1. 检查容量风险
    for (const assignment of assignments) {
      const worker = workers.find(w => w.workerId === assignment.targetWorkerId);
      
      if (!worker) {
        risks.push(`Target worker ${assignment.targetWorkerId} not found`);
        continue;
      }

      const available = worker.maxRooms - worker.roomCount;
      const utilization = (worker.roomCount + assignment.roomCount) / worker.maxRooms;

      if (available < assignment.roomCount) {
        risks.push(
          `Worker ${worker.workerId} insufficient capacity: ` +
          `need ${assignment.roomCount}, have ${available}`
        );
      } else if (utilization > 0.9) {
        risks.push(
          `Worker ${worker.workerId} will be highly loaded after migration: ` +
          `${(utilization * 100).toFixed(1)}%`
        );
      }
    }

    // 2. 检查负载均衡风险
    const roomsPerWorker = assignments.map(a => a.roomCount);
    const avgRooms = roomsPerWorker.reduce((sum, c) => sum + c, 0) / assignments.length;
    const maxDeviation = Math.max(...roomsPerWorker.map(c => Math.abs(c - avgRooms)));

    if (maxDeviation > avgRooms * 0.5) {
      risks.push(`Unbalanced distribution detected: max deviation ${maxDeviation.toFixed(0)} rooms`);
    }

    // 3. 检查大房间风险
    const largeRooms = rooms.filter(r => r.playerCount > 20);
    if (largeRooms.length > rooms.length * 0.2) {
      risks.push(`${largeRooms.length} large rooms (>20 players) may take longer to migrate`);
    }

    // 4. 检查总容量风险
    const totalCapacity = workers.reduce((sum, w) => sum + (w.maxRooms - w.roomCount), 0);
    if (totalCapacity < rooms.length * (1 + this.config.minAvailableCapacity)) {
      risks.push(
        `Low total capacity margin: ` +
        `${((totalCapacity - rooms.length) / rooms.length * 100).toFixed(1)}% reserve`
      );
    }

    return risks;
  }

  /**
   * 验证迁移计划
   */
  async validatePlan(plan: MigrationPlan): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];

    // 1. 检查源Worker存在
    const sourceWorker = await this.loadBalancerService.getWorkerLoad(plan.sourceWorkerId);
    if (!sourceWorker) {
      errors.push(`Source worker ${plan.sourceWorkerId} not found`);
      return { valid: false, errors };
    }

    // 2. 检查目标Worker存在且健康
    for (const assignment of plan.assignments) {
      const targetWorker = await this.loadBalancerService.getWorkerLoad(assignment.targetWorkerId);
      
      if (!targetWorker) {
        errors.push(`Target worker ${assignment.targetWorkerId} not found`);
      } else if (targetWorker.status !== 'active') {
        errors.push(`Target worker ${assignment.targetWorkerId} is not active (${targetWorker.status})`);
      } else {
        const available = targetWorker.maxRooms - targetWorker.roomCount;
        if (available < assignment.roomCount) {
          errors.push(
            `Target worker ${assignment.targetWorkerId} insufficient capacity: ` +
            `need ${assignment.roomCount}, have ${available}`
          );
        }
      }
    }

    // 3. 检查房间总数匹配
    const totalAssigned = plan.assignments.reduce((sum, a) => sum + a.roomCount, 0);
    if (totalAssigned !== plan.totalRooms) {
      errors.push(
        `Room count mismatch: plan has ${plan.totalRooms}, assigned ${totalAssigned}`
      );
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { RedisKeys } from '@roomkit/core';

/**
 * Worker负载信息
 */
export interface WorkerLoad {
  workerId: string;
  roomCount: number;
  playerCount: number;
  maxRooms: number;
  roomUtilization: number;      // 0-1
  playerDensity: number;         // 平均玩家数/房间
  memoryUsage?: number;          // 0-100
  cpuUsage?: number;             // 0-100
  avgResponseTime?: number;      // 毫秒
  lastHeartbeat: number;
  status: 'active' | 'draining';
  gameTypes: string[];
  score: number;                 // 综合负载评分 (0-100)
}

/**
 * Gateway负载信息
 */
export interface GatewayLoad {
  gatewayId: string;
  connectionCount: number;
  maxConnections: number;
  connectionUtilization: number; // 0-1
  lastHeartbeat: number;
  status: 'active' | 'draining';
  score: number;
}

/**
 * 负载均衡配置
 */
export interface LoadBalancerConfig {
  // Worker评分权重
  workerWeights: {
    room: number;       // 房间利用率权重
    player: number;     // 玩家密度权重
    memory: number;     // 内存使用率权重
    response: number;   // 响应时间权重
  };
  // Gateway评分权重
  gatewayWeights: {
    connection: number; // 连接利用率权重
    memory: number;     // 内存使用率权重
  };
  // 健康检查
  heartbeatTimeout: number;  // 心跳超时时间（毫秒）
  // 负载阈值
  maxUtilization: number;    // 最大利用率（0-1）
}

const DEFAULT_CONFIG: LoadBalancerConfig = {
  workerWeights: {
    room: 40,
    player: 30,
    memory: 20,
    response: 10,
  },
  gatewayWeights: {
    connection: 70,
    memory: 30,
  },
  heartbeatTimeout: 30000,
  maxUtilization: 0.9,
};

/**
 * 负载均衡服务
 * 负责智能选择Worker/Gateway节点
 */
@Injectable()
export class LoadBalancerService {
  private readonly logger = new Logger(LoadBalancerService.name);
  private config: LoadBalancerConfig = DEFAULT_CONFIG;

  constructor(private readonly redisService: RedisService) {}

  /**
   * 更新配置
   */
  updateConfig(config: Partial<LoadBalancerConfig>) {
    this.config = { ...this.config, ...config };
    this.logger.log('LoadBalancer config updated');
  }

  /**
   * 获取所有Worker的负载信息
   */
  async getAllWorkerLoads(): Promise<WorkerLoad[]> {
    const workerIds = await this.redisService.client.smembers(RedisKeys.workersAll());
    const loads: WorkerLoad[] = [];

    for (const workerId of workerIds) {
      const load = await this.getWorkerLoad(workerId);
      if (load) {
        loads.push(load);
      }
    }

    return loads;
  }

  /**
   * 获取单个Worker的负载信息
   */
  async getWorkerLoad(workerId: string): Promise<WorkerLoad | null> {
    const data = await this.redisService.client.hgetall(RedisKeys.worker(workerId));

    if (!data || !data.lastHeartbeat) {
      return null;
    }

    const roomCount = parseInt(data.roomCount || '0');
    const playerCount = parseInt(data.playerCount || '0');
    const maxRooms = parseInt(data.maxRooms || '100');
    const roomUtilization = roomCount / maxRooms;
    const playerDensity = roomCount > 0 ? playerCount / roomCount : 0;

    const load: WorkerLoad = {
      workerId,
      roomCount,
      playerCount,
      maxRooms,
      roomUtilization,
      playerDensity,
      memoryUsage: data.memoryUsage ? parseFloat(data.memoryUsage) : undefined,
      cpuUsage: data.cpuUsage ? parseFloat(data.cpuUsage) : undefined,
      avgResponseTime: data.avgResponseTime ? parseFloat(data.avgResponseTime) : undefined,
      lastHeartbeat: parseInt(data.lastHeartbeat),
      status: (data.status as 'active' | 'draining') || 'active',
      gameTypes: data.gameTypes ? JSON.parse(data.gameTypes) : [],
      score: 0,
    };

    // 计算负载评分
    load.score = this.calculateWorkerScore(load);

    return load;
  }

  /**
   * 计算Worker负载评分 (0-100，越低越好)
   */
  calculateWorkerScore(worker: WorkerLoad): number {
    const weights = this.config.workerWeights;
    let score = 0;

    // 1. 房间利用率 (0-40分)
    score += worker.roomUtilization * weights.room;

    // 2. 玩家密度 (0-30分)
    // 假设50人/房间为高负载
    const densityRatio = Math.min(worker.playerDensity / 50, 1);
    score += densityRatio * weights.player;

    // 3. 内存使用率 (0-20分)
    if (worker.memoryUsage !== undefined) {
      score += (worker.memoryUsage / 100) * weights.memory;
    }

    // 4. 响应时间 (0-10分)
    if (worker.avgResponseTime !== undefined) {
      // 假设1000ms为高延迟
      const responseRatio = Math.min(worker.avgResponseTime / 1000, 1);
      score += responseRatio * weights.response;
    }

    // 5. Draining状态惩罚
    if (worker.status === 'draining') {
      score += 1000; // 极高惩罚，基本不会被选中
    }

    return Math.min(score, 100);
  }

  /**
   * 选择最佳Worker（负载最低）
   */
  async selectBestWorker(
    gameType?: string,
    excludeWorkerIds?: string[]
  ): Promise<WorkerLoad | null> {
    let workers = await this.getAllWorkerLoads();

    // 过滤：游戏类型
    if (gameType) {
      const typeWorkers = workers.filter(w => w.gameTypes.includes(gameType));
      if (typeWorkers.length > 0) {
        workers = typeWorkers;
      }
      // 如果没有专门的Worker，使用全部Worker
    }

    // 过滤：排除指定Worker
    if (excludeWorkerIds && excludeWorkerIds.length > 0) {
      workers = workers.filter(w => !excludeWorkerIds.includes(w.workerId));
    }

    // 过滤：健康检查
    workers = this.filterHealthyWorkers(workers);

    // 过滤：容量检查
    workers = workers.filter(w => w.roomUtilization < this.config.maxUtilization);

    if (workers.length === 0) {
      this.logger.warn('No available workers found');
      return null;
    }

    // 按评分排序（评分低的优先）
    workers.sort((a, b) => a.score - b.score);

    const best = workers[0];
    this.logger.debug(
      `Selected worker ${best.workerId} (score: ${best.score.toFixed(2)}, ` +
      `rooms: ${best.roomCount}/${best.maxRooms}, ` +
      `utilization: ${(best.roomUtilization * 100).toFixed(1)}%)`
    );

    return best;
  }

  /**
   * 选择多个Worker（用于分散负载）
   */
  async selectMultipleWorkers(
    count: number,
    gameType?: string,
    excludeWorkerIds?: string[]
  ): Promise<WorkerLoad[]> {
    let workers = await this.getAllWorkerLoads();

    if (gameType) {
      const typeWorkers = workers.filter(w => w.gameTypes.includes(gameType));
      if (typeWorkers.length > 0) {
        workers = typeWorkers;
      }
    }

    if (excludeWorkerIds && excludeWorkerIds.length > 0) {
      workers = workers.filter(w => !excludeWorkerIds.includes(w.workerId));
    }

    workers = this.filterHealthyWorkers(workers);
    workers = workers.filter(w => w.roomUtilization < this.config.maxUtilization);

    // 按评分排序
    workers.sort((a, b) => a.score - b.score);

    return workers.slice(0, count);
  }

  /**
   * 过滤健康的Worker
   */
  private filterHealthyWorkers(workers: WorkerLoad[]): WorkerLoad[] {
    const now = Date.now();
    return workers.filter(w => {
      // 检查心跳
      const heartbeatOk = now - w.lastHeartbeat <= this.config.heartbeatTimeout;
      
      // 检查状态
      const statusOk = w.status === 'active';

      return heartbeatOk && statusOk;
    });
  }

  /**
   * 获取所有Gateway的负载信息
   */
  async getAllGatewayLoads(): Promise<GatewayLoad[]> {
    const gatewayIds = await this.redisService.client.smembers(RedisKeys.gatewaysAll());
    const loads: GatewayLoad[] = [];

    for (const gatewayId of gatewayIds) {
      const load = await this.getGatewayLoad(gatewayId);
      if (load) {
        loads.push(load);
      }
    }

    return loads;
  }

  /**
   * 获取单个Gateway的负载信息
   */
  async getGatewayLoad(gatewayId: string): Promise<GatewayLoad | null> {
    const data = await this.redisService.client.hgetall(RedisKeys.gateway(gatewayId));

    if (!data || !data.lastHeartbeat) {
      return null;
    }

    const connectionCount = parseInt(data.connectionCount || '0');
    const maxConnections = parseInt(data.maxConnections || '10000');
    const connectionUtilization = connectionCount / maxConnections;

    const load: GatewayLoad = {
      gatewayId,
      connectionCount,
      maxConnections,
      connectionUtilization,
      lastHeartbeat: parseInt(data.lastHeartbeat),
      status: (data.status as 'active' | 'draining') || 'active',
      score: 0,
    };

    load.score = this.calculateGatewayScore(load);

    return load;
  }

  /**
   * 计算Gateway负载评分 (0-100，越低越好)
   */
  calculateGatewayScore(gateway: GatewayLoad): number {
    const weights = this.config.gatewayWeights;
    let score = 0;

    // 连接利用率
    score += gateway.connectionUtilization * weights.connection;

    // Draining状态惩罚
    if (gateway.status === 'draining') {
      score += 1000;
    }

    return Math.min(score, 100);
  }

  /**
   * 选择最佳Gateway
   */
  async selectBestGateway(excludeGatewayIds?: string[]): Promise<GatewayLoad | null> {
    let gateways = await this.getAllGatewayLoads();

    if (excludeGatewayIds && excludeGatewayIds.length > 0) {
      gateways = gateways.filter(g => !excludeGatewayIds.includes(g.gatewayId));
    }

    gateways = this.filterHealthyGateways(gateways);
    gateways = gateways.filter(g => g.connectionUtilization < this.config.maxUtilization);

    if (gateways.length === 0) {
      this.logger.warn('No available gateways found');
      return null;
    }

    gateways.sort((a, b) => a.score - b.score);

    const best = gateways[0];
    this.logger.debug(
      `Selected gateway ${best.gatewayId} (score: ${best.score.toFixed(2)}, ` +
      `connections: ${best.connectionCount}/${best.maxConnections})`
    );

    return best;
  }

  /**
   * 过滤健康的Gateway
   */
  private filterHealthyGateways(gateways: GatewayLoad[]): GatewayLoad[] {
    const now = Date.now();
    return gateways.filter(g => {
      const heartbeatOk = now - g.lastHeartbeat <= this.config.heartbeatTimeout;
      const statusOk = g.status === 'active';
      return heartbeatOk && statusOk;
    });
  }

  /**
   * 获取集群负载摘要
   */
  async getClusterLoadSummary() {
    const workers = await this.getAllWorkerLoads();
    const gateways = await this.getAllGatewayLoads();

    const totalRooms = workers.reduce((sum, w) => sum + w.roomCount, 0);
    const totalPlayers = workers.reduce((sum, w) => sum + w.playerCount, 0);
    const totalConnections = gateways.reduce((sum, g) => sum + g.connectionCount, 0);

    const healthyWorkers = workers.filter(w => w.status === 'active');
    const healthyGateways = gateways.filter(g => g.status === 'active');

    const avgWorkerScore = workers.length > 0
      ? workers.reduce((sum, w) => sum + w.score, 0) / workers.length
      : 0;

    const avgGatewayScore = gateways.length > 0
      ? gateways.reduce((sum, g) => sum + g.score, 0) / gateways.length
      : 0;

    return {
      timestamp: Date.now(),
      workers: {
        total: workers.length,
        healthy: healthyWorkers.length,
        draining: workers.filter(w => w.status === 'draining').length,
        totalRooms,
        totalPlayers,
        avgScore: avgWorkerScore,
        topWorkers: workers.slice(0, 5).map(w => ({
          workerId: w.workerId,
          score: w.score,
          utilization: w.roomUtilization,
        })),
      },
      gateways: {
        total: gateways.length,
        healthy: healthyGateways.length,
        draining: gateways.filter(g => g.status === 'draining').length,
        totalConnections,
        avgScore: avgGatewayScore,
        topGateways: gateways.slice(0, 5).map(g => ({
          gatewayId: g.gatewayId,
          score: g.score,
          utilization: g.connectionUtilization,
        })),
      },
    };
  }
}

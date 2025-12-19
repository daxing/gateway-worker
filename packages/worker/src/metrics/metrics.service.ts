import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  Registry,
  Counter,
  Gauge,
  Histogram,
  collectDefaultMetrics,
} from 'prom-client';
import { ConfigService } from '../config/config.service';

/**
 * Worker Prometheus 指标服务
 * 提供房间、玩家、熔断器等监控指标
 */
@Injectable()
export class MetricsService implements OnModuleInit {
  private readonly registry: Registry;

  // 房间指标
  readonly roomsTotal: Counter;
  readonly roomsCurrent: Gauge;
  readonly roomsActive: Gauge;
  readonly roomLifetime: Histogram;
  readonly roomsByType: Gauge;

  // 玩家指标
  readonly playersTotal: Counter;
  readonly playersCurrent: Gauge;
  readonly playersPerRoom: Histogram;
  readonly playerSessionDuration: Histogram;

  // 消息处理指标
  readonly messagesProcessed: Counter;
  readonly messageProcessingTime: Histogram;
  readonly messageErrors: Counter;

  // 熔断器指标
  readonly circuitBreakerState: Gauge;
  readonly circuitBreakerTrips: Counter;
  readonly circuitBreakerResets: Counter;
  readonly pendingRequests: Gauge;

  // 迁移指标
  readonly migrationsTotal: Counter;
  readonly migrationsSuccessful: Counter;
  readonly migrationsFailed: Counter;
  readonly migrationDuration: Histogram;

  // 系统指标
  readonly uptime: Gauge;
  readonly memoryUsage: Gauge;
  readonly cpuUsage: Gauge;

  constructor(private readonly configService: ConfigService) {
    this.registry = new Registry();

    // 设置默认标签
    this.registry.setDefaultLabels({
      app: 'worker',
      instance: this.configService.workerId,
    });

    // 房间指标
    this.roomsTotal = new Counter({
      name: 'worker_rooms_total',
      help: 'Total number of rooms created',
      labelNames: ['game_type', 'status'], // created, disposed, migrated
      registers: [this.registry],
    });

    this.roomsCurrent = new Gauge({
      name: 'worker_rooms_current',
      help: 'Current number of active rooms',
      registers: [this.registry],
    });

    this.roomsActive = new Gauge({
      name: 'worker_rooms_active',
      help: 'Number of rooms in active/playing state',
      registers: [this.registry],
    });

    this.roomLifetime = new Histogram({
      name: 'worker_room_lifetime_seconds',
      help: 'Room lifetime in seconds',
      buckets: [60, 300, 600, 1800, 3600, 7200, 14400],
      labelNames: ['game_type'],
      registers: [this.registry],
    });

    this.roomsByType = new Gauge({
      name: 'worker_rooms_by_type',
      help: 'Number of rooms by game type',
      labelNames: ['game_type'],
      registers: [this.registry],
    });

    // 玩家指标
    this.playersTotal = new Counter({
      name: 'worker_players_total',
      help: 'Total number of players joined',
      labelNames: ['action'], // joined, left
      registers: [this.registry],
    });

    this.playersCurrent = new Gauge({
      name: 'worker_players_current',
      help: 'Current number of players across all rooms',
      registers: [this.registry],
    });

    this.playersPerRoom = new Histogram({
      name: 'worker_players_per_room',
      help: 'Distribution of players per room',
      buckets: [1, 2, 3, 4, 6, 8, 10, 15, 20, 50],
      registers: [this.registry],
    });

    this.playerSessionDuration = new Histogram({
      name: 'worker_player_session_duration_seconds',
      help: 'Player session duration in seconds',
      buckets: [30, 60, 180, 300, 600, 1200, 1800, 3600],
      registers: [this.registry],
    });

    // 消息处理指标
    this.messagesProcessed = new Counter({
      name: 'worker_messages_processed_total',
      help: 'Total number of messages processed',
      labelNames: ['msg_type', 'status'], // success, error
      registers: [this.registry],
    });

    this.messageProcessingTime = new Histogram({
      name: 'worker_message_processing_seconds',
      help: 'Message processing time in seconds',
      buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
      labelNames: ['msg_type'],
      registers: [this.registry],
    });

    this.messageErrors = new Counter({
      name: 'worker_message_errors_total',
      help: 'Total number of message processing errors',
      labelNames: ['msg_type', 'error_type'],
      registers: [this.registry],
    });

    // 熔断器指标
    this.circuitBreakerState = new Gauge({
      name: 'worker_circuit_breaker_state',
      help: 'Circuit breaker state (0=closed, 1=half-open, 2=open)',
      registers: [this.registry],
    });

    this.circuitBreakerTrips = new Counter({
      name: 'worker_circuit_breaker_trips_total',
      help: 'Total number of circuit breaker trips',
      labelNames: ['reason'], // failures, manual
      registers: [this.registry],
    });

    this.circuitBreakerResets = new Counter({
      name: 'worker_circuit_breaker_resets_total',
      help: 'Total number of circuit breaker resets',
      labelNames: ['type'], // auto, manual
      registers: [this.registry],
    });

    this.pendingRequests = new Gauge({
      name: 'worker_pending_requests',
      help: 'Number of pending requests in circuit breaker',
      registers: [this.registry],
    });

    // 迁移指标
    this.migrationsTotal = new Counter({
      name: 'worker_migrations_total',
      help: 'Total number of room migrations',
      labelNames: ['direction'], // incoming, outgoing
      registers: [this.registry],
    });

    this.migrationsSuccessful = new Counter({
      name: 'worker_migrations_successful_total',
      help: 'Total number of successful migrations',
      labelNames: ['direction'],
      registers: [this.registry],
    });

    this.migrationsFailed = new Counter({
      name: 'worker_migrations_failed_total',
      help: 'Total number of failed migrations',
      labelNames: ['direction', 'reason'],
      registers: [this.registry],
    });

    this.migrationDuration = new Histogram({
      name: 'worker_migration_duration_seconds',
      help: 'Room migration duration in seconds',
      buckets: [0.1, 0.5, 1, 2, 5, 10, 30],
      labelNames: ['direction'],
      registers: [this.registry],
    });

    // 系统指标
    this.uptime = new Gauge({
      name: 'worker_uptime_seconds',
      help: 'Worker uptime in seconds',
      registers: [this.registry],
    });

    this.memoryUsage = new Gauge({
      name: 'worker_memory_usage_bytes',
      help: 'Memory usage in bytes',
      labelNames: ['type'],
      registers: [this.registry],
    });

    this.cpuUsage = new Gauge({
      name: 'worker_cpu_usage_percent',
      help: 'CPU usage percentage',
      registers: [this.registry],
    });
  }

  onModuleInit() {
    // 收集默认的 Node.js 指标
    collectDefaultMetrics({
      register: this.registry,
      prefix: 'worker_nodejs_',
    });

    // 定期更新系统指标
    this.startMetricsCollection();
  }

  /**
   * 启动定期指标收集
   */
  private startMetricsCollection() {
    const startTime = Date.now();

    setInterval(() => {
      // 更新运行时间
      this.uptime.set((Date.now() - startTime) / 1000);

      // 更新内存使用
      const memory = process.memoryUsage();
      this.memoryUsage.labels('heap_used').set(memory.heapUsed);
      this.memoryUsage.labels('heap_total').set(memory.heapTotal);
      this.memoryUsage.labels('rss').set(memory.rss);
      this.memoryUsage.labels('external').set(memory.external);
    }, 5000);
  }

  /**
   * 获取所有指标（Prometheus 格式）
   */
  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  /**
   * 获取指标 Content-Type
   */
  getContentType(): string {
    return this.registry.contentType;
  }

  // ============ 房间指标方法 ============

  recordRoomCreated(gameType: string) {
    this.roomsTotal.labels(gameType, 'created').inc();
  }

  recordRoomDisposed(gameType: string, lifetimeSeconds: number) {
    this.roomsTotal.labels(gameType, 'disposed').inc();
    this.roomLifetime.labels(gameType).observe(lifetimeSeconds);
  }

  updateRoomCounts(total: number, active: number, byType: Record<string, number>) {
    this.roomsCurrent.set(total);
    this.roomsActive.set(active);
    
    for (const [gameType, count] of Object.entries(byType)) {
      this.roomsByType.labels(gameType).set(count);
    }
  }

  // ============ 玩家指标方法 ============

  recordPlayerJoined() {
    this.playersTotal.labels('joined').inc();
  }

  recordPlayerLeft(sessionDurationSeconds: number) {
    this.playersTotal.labels('left').inc();
    this.playerSessionDuration.observe(sessionDurationSeconds);
  }

  updatePlayerCount(total: number) {
    this.playersCurrent.set(total);
  }

  recordPlayersPerRoom(count: number) {
    this.playersPerRoom.observe(count);
  }

  // ============ 消息指标方法 ============

  recordMessageProcessed(msgType: string, durationSeconds: number, success: boolean) {
    this.messagesProcessed.labels(msgType, success ? 'success' : 'error').inc();
    this.messageProcessingTime.labels(msgType).observe(durationSeconds);
  }

  recordMessageError(msgType: string, errorType: string) {
    this.messageErrors.labels(msgType, errorType).inc();
  }

  // ============ 熔断器指标方法 ============

  updateCircuitBreakerState(state: 'closed' | 'half-open' | 'open') {
    const stateValue = state === 'closed' ? 0 : state === 'half-open' ? 1 : 2;
    this.circuitBreakerState.set(stateValue);
  }

  recordCircuitBreakerTrip(reason: string) {
    this.circuitBreakerTrips.labels(reason).inc();
  }

  recordCircuitBreakerReset(type: string) {
    this.circuitBreakerResets.labels(type).inc();
  }

  updatePendingRequests(count: number) {
    this.pendingRequests.set(count);
  }

  // ============ 迁移指标方法 ============

  recordMigrationStarted(direction: 'incoming' | 'outgoing') {
    this.migrationsTotal.labels(direction).inc();
  }

  recordMigrationSuccess(direction: 'incoming' | 'outgoing', durationSeconds: number) {
    this.migrationsSuccessful.labels(direction).inc();
    this.migrationDuration.labels(direction).observe(durationSeconds);
  }

  recordMigrationFailed(direction: 'incoming' | 'outgoing', reason: string) {
    this.migrationsFailed.labels(direction, reason).inc();
  }
}

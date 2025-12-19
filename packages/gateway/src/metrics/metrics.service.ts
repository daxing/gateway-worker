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
 * Gateway Prometheus 指标服务
 * 提供连接、消息、限流等监控指标
 */
@Injectable()
export class MetricsService implements OnModuleInit {
  private readonly registry: Registry;

  // 连接指标
  readonly connectionsTotal: Counter;
  readonly connectionsCurrent: Gauge;
  readonly connectionsAuthenticated: Gauge;
  readonly connectionDuration: Histogram;

  // 消息指标
  readonly messagesReceived: Counter;
  readonly messagesSent: Counter;
  readonly messageProcessingTime: Histogram;
  readonly messagesByType: Counter;

  // 限流指标
  readonly rateLimitRejections: Counter;
  readonly connectionRateLimitHits: Counter;
  readonly messageRateLimitHits: Counter;

  // 系统指标
  readonly uptime: Gauge;
  readonly memoryUsage: Gauge;

  // WebSocket 指标
  readonly wsErrors: Counter;
  readonly wsReconnections: Counter;

  constructor(private readonly configService: ConfigService) {
    this.registry = new Registry();

    // 设置默认标签
    this.registry.setDefaultLabels({
      app: 'gateway',
      instance: this.configService.gatewayId,
    });

    // 连接指标
    this.connectionsTotal = new Counter({
      name: 'gateway_connections_total',
      help: 'Total number of WebSocket connections',
      labelNames: ['status'], // connected, disconnected, rejected
      registers: [this.registry],
    });

    this.connectionsCurrent = new Gauge({
      name: 'gateway_connections_current',
      help: 'Current number of active WebSocket connections',
      registers: [this.registry],
    });

    this.connectionsAuthenticated = new Gauge({
      name: 'gateway_connections_authenticated',
      help: 'Number of authenticated connections',
      registers: [this.registry],
    });

    this.connectionDuration = new Histogram({
      name: 'gateway_connection_duration_seconds',
      help: 'Duration of WebSocket connections in seconds',
      buckets: [1, 5, 15, 30, 60, 120, 300, 600, 1800, 3600],
      registers: [this.registry],
    });

    // 消息指标
    this.messagesReceived = new Counter({
      name: 'gateway_messages_received_total',
      help: 'Total number of messages received from clients',
      labelNames: ['msg_type'],
      registers: [this.registry],
    });

    this.messagesSent = new Counter({
      name: 'gateway_messages_sent_total',
      help: 'Total number of messages sent to clients',
      labelNames: ['msg_type'],
      registers: [this.registry],
    });

    this.messageProcessingTime = new Histogram({
      name: 'gateway_message_processing_seconds',
      help: 'Time spent processing messages',
      buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
      labelNames: ['msg_type'],
      registers: [this.registry],
    });

    this.messagesByType = new Counter({
      name: 'gateway_messages_by_type_total',
      help: 'Messages count by message type',
      labelNames: ['direction', 'msg_id'],
      registers: [this.registry],
    });

    // 限流指标
    this.rateLimitRejections = new Counter({
      name: 'gateway_rate_limit_rejections_total',
      help: 'Total number of rate limit rejections',
      labelNames: ['type'], // connection, message, global
      registers: [this.registry],
    });

    this.connectionRateLimitHits = new Counter({
      name: 'gateway_connection_rate_limit_hits_total',
      help: 'Number of connection rate limit hits',
      registers: [this.registry],
    });

    this.messageRateLimitHits = new Counter({
      name: 'gateway_message_rate_limit_hits_total',
      help: 'Number of message rate limit hits',
      labelNames: ['connection_id'],
      registers: [this.registry],
    });

    // 系统指标
    this.uptime = new Gauge({
      name: 'gateway_uptime_seconds',
      help: 'Gateway uptime in seconds',
      registers: [this.registry],
    });

    this.memoryUsage = new Gauge({
      name: 'gateway_memory_usage_bytes',
      help: 'Memory usage in bytes',
      labelNames: ['type'], // heap_used, heap_total, rss, external
      registers: [this.registry],
    });

    // WebSocket 指标
    this.wsErrors = new Counter({
      name: 'gateway_websocket_errors_total',
      help: 'Total number of WebSocket errors',
      labelNames: ['error_type'],
      registers: [this.registry],
    });

    this.wsReconnections = new Counter({
      name: 'gateway_websocket_reconnections_total',
      help: 'Total number of WebSocket reconnection attempts',
      registers: [this.registry],
    });
  }

  onModuleInit() {
    // 收集默认的 Node.js 指标
    collectDefaultMetrics({
      register: this.registry,
      prefix: 'gateway_nodejs_',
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

  /**
   * 记录新连接
   */
  recordNewConnection() {
    this.connectionsTotal.labels('connected').inc();
  }

  /**
   * 记录连接断开
   */
  recordDisconnection(durationSeconds: number) {
    this.connectionsTotal.labels('disconnected').inc();
    this.connectionDuration.observe(durationSeconds);
  }

  /**
   * 记录连接被拒绝
   */
  recordConnectionRejected(reason: string) {
    this.connectionsTotal.labels('rejected').inc();
    if (reason === 'rate_limit') {
      this.rateLimitRejections.labels('connection').inc();
      this.connectionRateLimitHits.inc();
    }
  }

  /**
   * 更新当前连接数
   */
  updateCurrentConnections(total: number, authenticated: number) {
    this.connectionsCurrent.set(total);
    this.connectionsAuthenticated.set(authenticated);
  }

  /**
   * 记录收到的消息
   */
  recordMessageReceived(msgId: number) {
    this.messagesReceived.labels(String(msgId)).inc();
    this.messagesByType.labels('inbound', String(msgId)).inc();
  }

  /**
   * 记录发送的消息
   */
  recordMessageSent(msgId: number) {
    this.messagesSent.labels(String(msgId)).inc();
    this.messagesByType.labels('outbound', String(msgId)).inc();
  }

  /**
   * 记录消息处理时间
   */
  recordMessageProcessingTime(msgId: number, durationSeconds: number) {
    this.messageProcessingTime.labels(String(msgId)).observe(durationSeconds);
  }

  /**
   * 记录消息限流
   */
  recordMessageRateLimited(connectionId: string) {
    this.rateLimitRejections.labels('message').inc();
    this.messageRateLimitHits.labels(connectionId).inc();
  }

  /**
   * 记录全局限流
   */
  recordGlobalRateLimited() {
    this.rateLimitRejections.labels('global').inc();
  }

  /**
   * 记录 WebSocket 错误
   */
  recordWsError(errorType: string) {
    this.wsErrors.labels(errorType).inc();
  }
}

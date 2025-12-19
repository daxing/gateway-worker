import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '../config/config.service';

/**
 * 熔断器状态
 */
export type CircuitState = 'closed' | 'open' | 'half-open';

/**
 * 熔断器统计信息
 */
export interface CircuitStats {
  state: CircuitState;
  failures: number;
  successes: number;
  lastFailureTime?: number;
  lastOpenTime?: number;
  pendingRequests: number;
}

/**
 * 熔断器服务
 * 
 * 状态说明：
 * - closed: 正常状态，请求正常处理
 * - open: 熔断状态，拒绝所有请求
 * - half-open: 半开状态，允许少量请求测试恢复
 */
@Injectable()
export class CircuitBreakerService {
  private readonly logger = new Logger(CircuitBreakerService.name);

  // 熔断状态
  private state: CircuitState = 'closed';

  // 连续失败计数
  private consecutiveFailures = 0;
  // 半开状态成功计数
  private halfOpenSuccesses = 0;
  // 上次熔断开启时间
  private lastOpenTime = 0;
  // 上次失败时间
  private lastFailureTime = 0;

  // 待处理请求数
  private pendingRequests = 0;

  // 配置参数
  private readonly failureThreshold: number;
  private readonly successThreshold: number;
  private readonly openTimeout: number;
  private readonly maxPendingRequests: number;
  private readonly halfOpenMaxRequests: number;

  constructor(private readonly configService: ConfigService) {
    this.failureThreshold = configService.circuitFailureThreshold ?? 10;
    this.successThreshold = configService.circuitSuccessThreshold ?? 5;
    this.openTimeout = configService.circuitOpenTimeout ?? 30000;
    this.maxPendingRequests = configService.maxPendingRequests ?? 1000;
    this.halfOpenMaxRequests = 3;

    this.logger.log(
      `CircuitBreaker initialized: failureThreshold=${this.failureThreshold}, ` +
        `successThreshold=${this.successThreshold}, openTimeout=${this.openTimeout}ms`,
    );
  }

  /**
   * 检查是否允许请求通过
   * @returns { allowed: boolean, reason?: string }
   */
  canProcess(): { allowed: boolean; reason?: string } {
    // 检查待处理请求数
    if (this.pendingRequests >= this.maxPendingRequests) {
      return { allowed: false, reason: 'WORKER_OVERLOADED' };
    }

    switch (this.state) {
      case 'closed':
        return { allowed: true };

      case 'open':
        // 检查是否可以进入半开状态
        if (Date.now() - this.lastOpenTime >= this.openTimeout) {
          this.transitionTo('half-open');
          return { allowed: true };
        }
        return { allowed: false, reason: 'CIRCUIT_OPEN' };

      case 'half-open':
        // 半开状态允许有限的请求
        if (this.pendingRequests < this.halfOpenMaxRequests) {
          return { allowed: true };
        }
        return { allowed: false, reason: 'CIRCUIT_HALF_OPEN_LIMIT' };

      default:
        return { allowed: true };
    }
  }

  /**
   * 开始处理请求
   */
  startRequest(): void {
    this.pendingRequests++;
  }

  /**
   * 请求处理成功
   */
  onSuccess(): void {
    this.pendingRequests = Math.max(0, this.pendingRequests - 1);
    this.consecutiveFailures = 0;

    if (this.state === 'half-open') {
      this.halfOpenSuccesses++;
      if (this.halfOpenSuccesses >= this.successThreshold) {
        this.transitionTo('closed');
      }
    }
  }

  /**
   * 请求处理失败
   */
  onFailure(error?: Error): void {
    this.pendingRequests = Math.max(0, this.pendingRequests - 1);
    this.consecutiveFailures++;
    this.lastFailureTime = Date.now();

    if (this.state === 'half-open') {
      // 半开状态失败，立即回到熔断
      this.transitionTo('open');
      return;
    }

    if (this.state === 'closed' && this.consecutiveFailures >= this.failureThreshold) {
      this.transitionTo('open');
      this.logger.warn(
        `Circuit breaker opened after ${this.consecutiveFailures} consecutive failures`,
        error?.message,
      );
    }
  }

  /**
   * 状态转换
   */
  private transitionTo(newState: CircuitState): void {
    const oldState = this.state;
    this.state = newState;

    switch (newState) {
      case 'open':
        this.lastOpenTime = Date.now();
        this.halfOpenSuccesses = 0;
        break;
      case 'half-open':
        this.halfOpenSuccesses = 0;
        break;
      case 'closed':
        this.consecutiveFailures = 0;
        this.halfOpenSuccesses = 0;
        break;
    }

    this.logger.log(`Circuit breaker state: ${oldState} -> ${newState}`);
  }

  /**
   * 手动重置熔断器
   */
  reset(): void {
    this.transitionTo('closed');
    this.consecutiveFailures = 0;
    this.halfOpenSuccesses = 0;
    this.logger.log('Circuit breaker manually reset');
  }

  /**
   * 手动触发熔断
   */
  trip(reason?: string): void {
    this.transitionTo('open');
    this.logger.warn(`Circuit breaker manually tripped: ${reason || 'manual'}`);
  }

  /**
   * 获取当前状态
   */
  getState(): CircuitState {
    return this.state;
  }

  /**
   * 获取统计信息
   */
  getStats(): CircuitStats {
    return {
      state: this.state,
      failures: this.consecutiveFailures,
      successes: this.halfOpenSuccesses,
      lastFailureTime: this.lastFailureTime || undefined,
      lastOpenTime: this.lastOpenTime || undefined,
      pendingRequests: this.pendingRequests,
    };
  }

  /**
   * 是否处于健康状态
   */
  isHealthy(): boolean {
    return this.state === 'closed' && this.pendingRequests < this.maxPendingRequests * 0.8;
  }

  /**
   * 装饰器：包装函数以应用熔断逻辑
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const check = this.canProcess();
    if (!check.allowed) {
      throw new Error(check.reason);
    }

    this.startRequest();
    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure(error as Error);
      throw error;
    }
  }
}

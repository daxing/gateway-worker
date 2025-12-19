import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '../config/config.service';

/**
 * 滑动窗口计数器
 */
interface SlidingWindow {
  counts: number[];
  windowStartTime: number;
}

/**
 * 限流服务
 * 提供连接限流和消息限流功能
 */
@Injectable()
export class RateLimiterService {
  private readonly logger = new Logger(RateLimiterService.name);

  // 连接速率限制（每秒新连接数）
  private readonly connectionRateLimit: number;
  // 消息速率限制（每连接每秒）
  private readonly messageRateLimitPerConnection: number;
  // 消息突发上限
  private readonly messageBurstLimit: number;
  // 全局消息速率限制（每秒）
  private readonly globalMessageRateLimit: number;

  // 滑动窗口大小（毫秒）
  private readonly windowSize = 1000;
  // 窗口分片数量
  private readonly windowSlots = 10;
  // 每个分片时长
  private readonly slotDuration: number;

  // 连接速率计数
  private connectionWindow: SlidingWindow;
  // 全局消息速率计数
  private globalMessageWindow: SlidingWindow;
  // 每连接消息速率计数
  private connectionMessageWindows = new Map<string, SlidingWindow>();
  // 每连接突发计数（短时间内）
  private connectionBurstCounts = new Map<string, { count: number; resetTime: number }>();

  constructor(private readonly configService: ConfigService) {
    // 从配置读取限流参数，使用合理的默认值
    this.connectionRateLimit = configService.connectionRateLimit ?? 100;
    this.messageRateLimitPerConnection = configService.messageRateLimitPerConnection ?? 50;
    this.messageBurstLimit = configService.messageBurstLimit ?? 100;
    this.globalMessageRateLimit = configService.globalMessageRateLimit ?? 50000;

    this.slotDuration = this.windowSize / this.windowSlots;

    // 初始化滑动窗口
    this.connectionWindow = this.createWindow();
    this.globalMessageWindow = this.createWindow();

    // 定期清理过期的连接计数器
    setInterval(() => this.cleanupExpiredWindows(), 60000);

    this.logger.log(
      `RateLimiter initialized: connRate=${this.connectionRateLimit}/s, ` +
        `msgRate=${this.messageRateLimitPerConnection}/s, ` +
        `burst=${this.messageBurstLimit}, globalRate=${this.globalMessageRateLimit}/s`,
    );
  }

  /**
   * 创建新的滑动窗口
   */
  private createWindow(): SlidingWindow {
    return {
      counts: new Array(this.windowSlots).fill(0),
      windowStartTime: Date.now(),
    };
  }

  /**
   * 获取当前窗口分片索引
   */
  private getCurrentSlot(window: SlidingWindow): number {
    const elapsed = Date.now() - window.windowStartTime;
    return Math.floor(elapsed / this.slotDuration) % this.windowSlots;
  }

  /**
   * 滑动窗口并返回总计数
   */
  private slideAndCount(window: SlidingWindow): number {
    const now = Date.now();
    const elapsed = now - window.windowStartTime;

    // 如果超过一个完整窗口，重置
    if (elapsed >= this.windowSize) {
      const slotsToReset = Math.min(
        Math.floor(elapsed / this.slotDuration),
        this.windowSlots,
      );

      for (let i = 0; i < slotsToReset; i++) {
        const slotIndex = (this.getCurrentSlot(window) - i + this.windowSlots) % this.windowSlots;
        window.counts[slotIndex] = 0;
      }

      window.windowStartTime = now - (elapsed % this.windowSize);
    }

    return window.counts.reduce((sum, count) => sum + count, 0);
  }

  /**
   * 增加窗口计数
   */
  private incrementWindow(window: SlidingWindow): void {
    this.slideAndCount(window); // 先滑动窗口
    const slot = this.getCurrentSlot(window);
    window.counts[slot]++;
  }

  /**
   * 检查连接速率限制
   * @returns true 如果允许连接，false 如果被限流
   */
  checkConnectionRate(): boolean {
    const currentRate = this.slideAndCount(this.connectionWindow);

    if (currentRate >= this.connectionRateLimit) {
      this.logger.warn(`Connection rate limit exceeded: ${currentRate}/${this.connectionRateLimit}`);
      return false;
    }

    this.incrementWindow(this.connectionWindow);
    return true;
  }

  /**
   * 检查消息速率限制
   * @param connectionId 连接ID
   * @returns { allowed: boolean, retryAfter?: number }
   */
  checkMessageRate(connectionId: string): { allowed: boolean; retryAfter?: number } {
    const now = Date.now();

    // 1. 检查突发限制
    const burst = this.connectionBurstCounts.get(connectionId);
    if (burst) {
      if (now < burst.resetTime) {
        if (burst.count >= this.messageBurstLimit) {
          const retryAfter = burst.resetTime - now;
          return { allowed: false, retryAfter };
        }
        burst.count++;
      } else {
        this.connectionBurstCounts.set(connectionId, { count: 1, resetTime: now + 1000 });
      }
    } else {
      this.connectionBurstCounts.set(connectionId, { count: 1, resetTime: now + 1000 });
    }

    // 2. 检查连接消息速率
    let connWindow = this.connectionMessageWindows.get(connectionId);
    if (!connWindow) {
      connWindow = this.createWindow();
      this.connectionMessageWindows.set(connectionId, connWindow);
    }

    const connRate = this.slideAndCount(connWindow);
    if (connRate >= this.messageRateLimitPerConnection) {
      return { allowed: false, retryAfter: 1000 };
    }

    // 3. 检查全局消息速率
    const globalRate = this.slideAndCount(this.globalMessageWindow);
    if (globalRate >= this.globalMessageRateLimit) {
      this.logger.warn(`Global message rate limit exceeded: ${globalRate}/${this.globalMessageRateLimit}`);
      return { allowed: false, retryAfter: 500 };
    }

    // 更新计数
    this.incrementWindow(connWindow);
    this.incrementWindow(this.globalMessageWindow);

    return { allowed: true };
  }

  /**
   * 移除连接的限流计数器
   */
  removeConnection(connectionId: string): void {
    this.connectionMessageWindows.delete(connectionId);
    this.connectionBurstCounts.delete(connectionId);
  }

  /**
   * 清理过期的窗口数据
   */
  private cleanupExpiredWindows(): void {
    const now = Date.now();
    const expireThreshold = now - this.windowSize * 2;

    for (const [connId, window] of this.connectionMessageWindows) {
      if (window.windowStartTime < expireThreshold) {
        this.connectionMessageWindows.delete(connId);
      }
    }

    for (const [connId, burst] of this.connectionBurstCounts) {
      if (burst.resetTime < now) {
        this.connectionBurstCounts.delete(connId);
      }
    }
  }

  /**
   * 获取当前统计信息
   */
  getStats(): {
    connectionRate: number;
    globalMessageRate: number;
    trackedConnections: number;
  } {
    return {
      connectionRate: this.slideAndCount(this.connectionWindow),
      globalMessageRate: this.slideAndCount(this.globalMessageWindow),
      trackedConnections: this.connectionMessageWindows.size,
    };
  }
}

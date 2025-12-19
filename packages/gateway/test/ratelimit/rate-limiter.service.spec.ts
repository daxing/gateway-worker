/// <reference types="jest" />
import { RateLimiterService } from '../../src/ratelimit/rate-limiter.service';
import { ConfigService } from '../../src/config/config.service';

describe('RateLimiterService', () => {
  let service: RateLimiterService;
  let configService: jest.Mocked<ConfigService>;

  beforeEach(() => {
    configService = {
      connectionRateLimit: 10,
      messageRateLimitPerConnection: 5,
      messageBurstLimit: 10,
      globalMessageRateLimit: 100,
    } as jest.Mocked<ConfigService>;

    service = new RateLimiterService(configService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('checkConnectionRate', () => {
    it('should allow connections under the limit', () => {
      for (let i = 0; i < 5; i++) {
        expect(service.checkConnectionRate()).toBe(true);
      }
    });

    it('should reject connections over the limit', () => {
      // 使用所有配额
      for (let i = 0; i < 10; i++) {
        service.checkConnectionRate();
      }

      // 下一个连接应该被拒绝
      expect(service.checkConnectionRate()).toBe(false);
    });

    it('should reset after window expires', async () => {
      // 使用所有配额
      for (let i = 0; i < 10; i++) {
        service.checkConnectionRate();
      }

      expect(service.checkConnectionRate()).toBe(false);

      // 等待窗口过期（1秒+）
      await new Promise((resolve) => setTimeout(resolve, 1100));

      // 现在应该允许
      expect(service.checkConnectionRate()).toBe(true);
    });
  });

  describe('checkMessageRate', () => {
    const connectionId = 'conn-1';

    it('should allow messages under the limit', () => {
      for (let i = 0; i < 5; i++) {
        const result = service.checkMessageRate(connectionId);
        expect(result.allowed).toBe(true);
      }
    });

    it('should reject messages over per-connection limit', () => {
      // 使用所有配额
      for (let i = 0; i < 5; i++) {
        service.checkMessageRate(connectionId);
      }

      // 下一个消息应该被拒绝
      const result = service.checkMessageRate(connectionId);
      expect(result.allowed).toBe(false);
      expect(result.retryAfter).toBeDefined();
    });

    it('should track connections separately', () => {
      // conn-1 使用完配额
      for (let i = 0; i < 5; i++) {
        service.checkMessageRate('conn-1');
      }

      // conn-2 应该仍然可用
      const result = service.checkMessageRate('conn-2');
      expect(result.allowed).toBe(true);
    });

    it('should enforce burst limit', () => {
      // 创建一个较大突发限制的服务
      const burstConfig = {
        ...configService,
        messageRateLimitPerConnection: 100,
        messageBurstLimit: 5,
      } as jest.Mocked<ConfigService>;
      const burstService = new RateLimiterService(burstConfig);

      // 快速发送消息直到突发限制
      for (let i = 0; i < 5; i++) {
        const result = burstService.checkMessageRate(connectionId);
        expect(result.allowed).toBe(true);
      }

      // 下一个消息应该因突发限制被拒绝
      const result = burstService.checkMessageRate(connectionId);
      expect(result.allowed).toBe(false);
    });
  });

  describe('removeConnection', () => {
    it('should clean up connection data', () => {
      const connectionId = 'conn-1';

      // 发送一些消息
      service.checkMessageRate(connectionId);

      // 移除连接
      service.removeConnection(connectionId);

      // 应该不会报错
      expect(() => service.removeConnection(connectionId)).not.toThrow();
    });
  });

  describe('getStats', () => {
    it('should return current statistics', () => {
      // 创建一些活动
      service.checkConnectionRate();
      service.checkConnectionRate();
      service.checkMessageRate('conn-1');
      service.checkMessageRate('conn-2');

      const stats = service.getStats();

      expect(stats.connectionRate).toBe(2);
      expect(stats.globalMessageRate).toBe(2);
      expect(stats.trackedConnections).toBe(2);
    });

    it('should return zero stats initially', () => {
      const stats = service.getStats();

      expect(stats.connectionRate).toBe(0);
      expect(stats.globalMessageRate).toBe(0);
      expect(stats.trackedConnections).toBe(0);
    });
  });

  describe('sliding window behavior', () => {
    it('should slide window and reset old counts', async () => {
      // 发送一些连接
      for (let i = 0; i < 5; i++) {
        service.checkConnectionRate();
      }

      const statsBefore = service.getStats();
      expect(statsBefore.connectionRate).toBe(5);

      // 等待窗口滑动
      await new Promise((resolve) => setTimeout(resolve, 1100));

      // 再检查一次以触发滑动
      service.checkConnectionRate();

      const statsAfter = service.getStats();
      // 旧的计数应该被清除，只剩下最新的1个
      expect(statsAfter.connectionRate).toBeLessThanOrEqual(2);
    });
  });
});

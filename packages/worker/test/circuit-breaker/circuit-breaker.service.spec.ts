/// <reference types="jest" />
import { CircuitBreakerService, CircuitState } from '../../src/circuit-breaker/circuit-breaker.service';
import { ConfigService } from '../../src/config/config.service';

describe('CircuitBreakerService', () => {
  let service: CircuitBreakerService;
  let configService: jest.Mocked<ConfigService>;

  beforeEach(() => {
    configService = {
      circuitFailureThreshold: 3,
      circuitSuccessThreshold: 2,
      circuitOpenTimeout: 1000,
      maxPendingRequests: 5,
    } as jest.Mocked<ConfigService>;

    service = new CircuitBreakerService(configService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('initial state', () => {
    it('should start in closed state', () => {
      expect(service.getState()).toBe('closed');
    });

    it('should be healthy initially', () => {
      expect(service.isHealthy()).toBe(true);
    });

    it('should have zero stats initially', () => {
      const stats = service.getStats();
      expect(stats.state).toBe('closed');
      expect(stats.failures).toBe(0);
      expect(stats.successes).toBe(0);
      expect(stats.pendingRequests).toBe(0);
    });
  });

  describe('canProcess', () => {
    it('should allow requests in closed state', () => {
      const result = service.canProcess();
      expect(result.allowed).toBe(true);
    });

    it('should reject requests when overloaded', () => {
      // 填满待处理请求
      for (let i = 0; i < 5; i++) {
        service.startRequest();
      }

      const result = service.canProcess();
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe('WORKER_OVERLOADED');
    });

    it('should reject requests in open state', () => {
      // 触发熔断
      for (let i = 0; i < 3; i++) {
        service.startRequest();
        service.onFailure();
      }

      expect(service.getState()).toBe('open');

      const result = service.canProcess();
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe('CIRCUIT_OPEN');
    });
  });

  describe('state transitions', () => {
    it('should transition to open after threshold failures', () => {
      for (let i = 0; i < 3; i++) {
        service.startRequest();
        service.onFailure();
      }

      expect(service.getState()).toBe('open');
    });

    it('should transition to half-open after timeout', async () => {
      // 触发熔断
      for (let i = 0; i < 3; i++) {
        service.startRequest();
        service.onFailure();
      }

      expect(service.getState()).toBe('open');

      // 等待超时
      await new Promise((resolve) => setTimeout(resolve, 1100));

      // 下一次检查应该进入半开状态
      const result = service.canProcess();
      expect(result.allowed).toBe(true);
      expect(service.getState()).toBe('half-open');
    });

    it('should transition to closed after success threshold in half-open', async () => {
      // 触发熔断
      for (let i = 0; i < 3; i++) {
        service.startRequest();
        service.onFailure();
      }

      // 等待超时进入半开
      await new Promise((resolve) => setTimeout(resolve, 1100));
      service.canProcess();
      expect(service.getState()).toBe('half-open');

      // 成功处理足够多的请求
      for (let i = 0; i < 2; i++) {
        service.startRequest();
        service.onSuccess();
      }

      expect(service.getState()).toBe('closed');
    });

    it('should transition back to open on failure in half-open', async () => {
      // 触发熔断
      for (let i = 0; i < 3; i++) {
        service.startRequest();
        service.onFailure();
      }

      // 等待超时进入半开
      await new Promise((resolve) => setTimeout(resolve, 1100));
      service.canProcess();
      expect(service.getState()).toBe('half-open');

      // 失败一次
      service.startRequest();
      service.onFailure();

      expect(service.getState()).toBe('open');
    });
  });

  describe('onSuccess', () => {
    it('should reset consecutive failures', () => {
      service.startRequest();
      service.onFailure();
      service.startRequest();
      service.onFailure();

      const statsBefore = service.getStats();
      expect(statsBefore.failures).toBe(2);

      service.startRequest();
      service.onSuccess();

      const statsAfter = service.getStats();
      expect(statsAfter.failures).toBe(0);
    });

    it('should decrement pending requests', () => {
      service.startRequest();
      service.startRequest();
      expect(service.getStats().pendingRequests).toBe(2);

      service.onSuccess();
      expect(service.getStats().pendingRequests).toBe(1);
    });
  });

  describe('onFailure', () => {
    it('should increment consecutive failures', () => {
      service.startRequest();
      service.onFailure();

      expect(service.getStats().failures).toBe(1);
    });

    it('should decrement pending requests', () => {
      service.startRequest();
      service.startRequest();
      expect(service.getStats().pendingRequests).toBe(2);

      service.onFailure();
      expect(service.getStats().pendingRequests).toBe(1);
    });
  });

  describe('reset', () => {
    it('should reset to closed state', () => {
      // 触发熔断
      for (let i = 0; i < 3; i++) {
        service.startRequest();
        service.onFailure();
      }

      expect(service.getState()).toBe('open');

      service.reset();

      expect(service.getState()).toBe('closed');
      expect(service.getStats().failures).toBe(0);
    });
  });

  describe('trip', () => {
    it('should manually trigger circuit open', () => {
      expect(service.getState()).toBe('closed');

      service.trip('manual test');

      expect(service.getState()).toBe('open');
    });
  });

  describe('isHealthy', () => {
    it('should return true when closed and low load', () => {
      expect(service.isHealthy()).toBe(true);
    });

    it('should return false when open', () => {
      service.trip();
      expect(service.isHealthy()).toBe(false);
    });

    it('should return false when overloaded', () => {
      // 80% 以上负载
      for (let i = 0; i < 4; i++) {
        service.startRequest();
      }

      expect(service.isHealthy()).toBe(false);
    });
  });

  describe('execute', () => {
    it('should execute function and track success', async () => {
      const fn = jest.fn().mockResolvedValue('result');

      const result = await service.execute(fn);

      expect(result).toBe('result');
      expect(fn).toHaveBeenCalled();
    });

    it('should execute function and track failure', async () => {
      const error = new Error('test error');
      const fn = jest.fn().mockRejectedValue(error);

      await expect(service.execute(fn)).rejects.toThrow('test error');
      expect(service.getStats().failures).toBe(1);
    });

    it('should reject when circuit is open', async () => {
      service.trip();

      const fn = jest.fn().mockResolvedValue('result');

      await expect(service.execute(fn)).rejects.toThrow('CIRCUIT_OPEN');
      expect(fn).not.toHaveBeenCalled();
    });
  });

  describe('getStats', () => {
    it('should return accurate statistics', () => {
      service.startRequest();
      service.startRequest();
      service.onSuccess();
      service.startRequest();
      service.onFailure();

      const stats = service.getStats();
      expect(stats.pendingRequests).toBe(1);
      expect(stats.failures).toBe(1);
    });
  });
});

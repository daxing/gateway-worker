/// <reference types="jest" />
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AdminController } from '../../src/admin/admin.controller';
import { AdminService } from '../../src/admin/admin.service';
import { ConfigService } from '../../src/config/config.service';
import { RedisService } from '../../src/redis/redis.service';
import { RoomManagerService } from '../../src/room/room-manager.service';
import { CircuitBreakerService } from '../../src/circuit-breaker/circuit-breaker.service';

/**
 * Worker Admin API 集成测试
 * 只测试 Admin API 模块，使用 mock 依赖
 */
describe('Worker Admin API (Integration)', () => {
  let app: INestApplication;
  let adminService: AdminService;

  const mockConfigService = {
    workerId: 'worker-test-integration',
    redisHost: process.env.REDIS_HOST || 'localhost',
    redisPort: parseInt(process.env.REDIS_PORT || '6379', 10),
    redisPassword: process.env.REDIS_PASSWORD,
    adminPort: 18082,
    heartbeatInterval: 30000,
    maxRooms: 500,
    circuitFailureThreshold: 10,
    circuitSuccessThreshold: 5,
    circuitOpenTimeout: 30000,
    maxPendingRequests: 1000,
  };

  const mockRedisService = {
    client: {
      status: 'ready',
    },
    publish: jest.fn().mockResolvedValue(1),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
  };

  const mockRoomManagerService = {
    getAllRooms: jest.fn().mockReturnValue(new Map()),
    getRoom: jest.fn().mockReturnValue(null),
    getRoomCount: jest.fn().mockReturnValue(0),
    getTotalPlayerCount: jest.fn().mockReturnValue(0),
    closeRoom: jest.fn().mockResolvedValue(true),
    closeAllRooms: jest.fn().mockResolvedValue({ closed: 0, failed: 0 }),
    canAcceptNewRoom: jest.fn().mockReturnValue(true),
    getRegisteredRoomTypes: jest.fn().mockReturnValue(['test', 'echo']),
    getRegisteredGameTypes: jest.fn().mockReturnValue(['test', 'echo']),
  };

  let circuitBreakerState = 'closed';
  const mockCircuitBreakerService = {
    getState: jest.fn().mockImplementation(() => circuitBreakerState),
    getStats: jest.fn().mockImplementation(() => ({
      state: circuitBreakerState,
      failures: 0,
      successes: 0,
      lastFailure: null,
      lastSuccess: null,
      pendingRequests: 0,
    })),
    isOpen: jest.fn().mockImplementation(() => circuitBreakerState === 'open'),
    isHealthy: jest.fn().mockImplementation(() => circuitBreakerState === 'closed'),
    reset: jest.fn().mockImplementation(() => {
      circuitBreakerState = 'closed';
    }),
    trip: jest.fn().mockImplementation(() => {
      circuitBreakerState = 'open';
    }),
    forceOpen: jest.fn().mockImplementation(() => {
      circuitBreakerState = 'open';
    }),
    forceClose: jest.fn().mockImplementation(() => {
      circuitBreakerState = 'closed';
    }),
    getConfig: jest.fn().mockReturnValue({
      failureThreshold: 10,
      successThreshold: 5,
      openTimeout: 30000,
      maxPendingRequests: 1000,
    }),
    getPendingRequestsCount: jest.fn().mockReturnValue(0),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AdminController],
      providers: [
        AdminService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: RedisService, useValue: mockRedisService },
        { provide: RoomManagerService, useValue: mockRoomManagerService },
        { provide: CircuitBreakerService, useValue: mockCircuitBreakerService },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    adminService = moduleFixture.get<AdminService>(AdminService);
    await app.init();
  });

  beforeEach(() => {
    // 每个测试前重置熔断器状态
    circuitBreakerState = 'closed';
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /admin/health', () => {
    it('should return health status', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/health')
        .expect(200);

      expect(response.body).toHaveProperty('status', 'ok');
      expect(response.body).toHaveProperty('workerId');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('circuitBreaker');
    });
  });

  describe('GET /admin/status', () => {
    it('should return system status', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/status')
        .expect(200);

      expect(response.body).toHaveProperty('workerId');
      expect(response.body).toHaveProperty('uptime');
      expect(response.body).toHaveProperty('draining', false);
      expect(response.body).toHaveProperty('rooms');
      expect(response.body.rooms).toHaveProperty('count');
      expect(response.body).toHaveProperty('circuitBreaker');
      expect(response.body).toHaveProperty('memory');
    });
  });

  describe('GET /admin/rooms', () => {
    it('should return empty rooms list initially', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/rooms')
        .expect(200);

      expect(response.body).toHaveProperty('count', 0);
      expect(response.body).toHaveProperty('rooms');
      expect(response.body.rooms).toEqual([]);
    });
  });

  describe('GET /admin/rooms/:id', () => {
    it('should return 404 for non-existent room', async () => {
      await request(app.getHttpServer())
        .get('/admin/rooms/non-existent-room')
        .expect(404);
    });
  });

  describe('GET /admin/circuit-breaker', () => {
    it('should return circuit breaker status', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/circuit-breaker')
        .expect(200);

      expect(response.body).toHaveProperty('state', 'closed');
      expect(response.body).toHaveProperty('failures');
      expect(response.body).toHaveProperty('successes');
      expect(response.body).toHaveProperty('pendingRequests');
      expect(response.body).toHaveProperty('isHealthy', true);
      expect(response.body).toHaveProperty('config');
    });
  });

  describe('POST /admin/circuit-breaker/trip', () => {
    it('should manually trip circuit breaker', async () => {
      const response = await request(app.getHttpServer())
        .post('/admin/circuit-breaker/trip')
        .send({ reason: 'test trip' })
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('state', 'open');
    });
  });

  describe('POST /admin/circuit-breaker/reset', () => {
    it('should reset circuit breaker', async () => {
      // First trip it
      await request(app.getHttpServer())
        .post('/admin/circuit-breaker/trip')
        .send({ reason: 'test' });

      // Then reset
      const response = await request(app.getHttpServer())
        .post('/admin/circuit-breaker/reset')
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('state', 'closed');
    });
  });

  describe('GET /admin/redis/status', () => {
    it('should return Redis status', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/redis/status')
        .expect(200);

      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('host');
      expect(response.body).toHaveProperty('port');
    });
  });

  describe('GET /admin/game-types', () => {
    it('should return registered game types', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/game-types')
        .expect(200);

      expect(response.body).toHaveProperty('count');
      expect(response.body).toHaveProperty('gameTypes');
      expect(response.body.gameTypes).toContain('test');
      expect(response.body.gameTypes).toContain('echo');
    });
  });

  describe('GET /admin/metrics', () => {
    it('should return metrics data', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/metrics')
        .expect(200);

      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('worker');
      expect(response.body).toHaveProperty('rooms');
      expect(response.body).toHaveProperty('circuitBreaker');
      expect(response.body).toHaveProperty('memory');
    });
  });

  describe('POST /admin/drain', () => {
    it('should set worker to draining mode', async () => {
      const response = await request(app.getHttpServer())
        .post('/admin/drain')
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('status', 'draining');
    });
  });

  describe('POST /admin/resume', () => {
    it('should resume worker from draining mode', async () => {
      // First drain
      await request(app.getHttpServer())
        .post('/admin/drain');

      // Then resume
      const response = await request(app.getHttpServer())
        .post('/admin/resume')
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('status', 'ok');
    });
  });
});

/// <reference types="jest" />
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AdminController } from '../../src/admin/admin.controller';
import { AdminService } from '../../src/admin/admin.service';
import { ConfigService } from '../../src/config/config.service';
import { ConnectionService } from '../../src/connection/connection.service';
import { RedisService } from '../../src/redis/redis.service';
import { RateLimiterService } from '../../src/ratelimit/rate-limiter.service';

/**
 * Gateway Admin API 集成测试
 * 只测试 Admin API 模块，不启动 WebSocket
 */
describe('Gateway Admin API (Integration)', () => {
  let app: INestApplication;

  const mockConfigService = {
    gatewayId: 'gateway-test-integration',
    port: 18080,
    adminPort: 18081,
    redisHost: process.env.REDIS_HOST || 'localhost',
    redisPort: parseInt(process.env.REDIS_PORT || '6379', 10),
    redisPassword: process.env.REDIS_PASSWORD,
    heartbeatInterval: 30000,
    heartbeatTimeout: 90000,
    maxConnections: 10000,
    connectionRateLimit: 100,
    messageRateLimitPerConnection: 50,
    messageBurstLimit: 100,
    globalMessageRateLimit: 50000,
  };

  const mockConnectionService = {
    getConnectionCount: jest.fn().mockReturnValue(0),
    getAuthenticatedCount: jest.fn().mockReturnValue(0),
    getAllConnections: jest.fn().mockReturnValue(new Map()),
    getConnection: jest.fn().mockReturnValue(null),
    getConnectionByUserId: jest.fn().mockReturnValue(null),
    getConnectionIdByUserId: jest.fn().mockReturnValue(null),
    getAllUsers: jest.fn().mockReturnValue([]),
    broadcast: jest.fn().mockReturnValue({ success: 0, failed: 0 }),
    removeConnection: jest.fn(),
    send: jest.fn(),
  };

  const mockRedisService = {
    client: {
      status: 'ready',
    },
  };

  const mockRateLimiterService = {
    getCurrentConnectionRate: jest.fn().mockReturnValue(0),
    getCurrentGlobalMessageRate: jest.fn().mockReturnValue(0),
    getConnectionRateLimitStats: jest.fn().mockReturnValue({
      count: 0,
      window: 1000,
      limit: 100,
    }),
    getMessageRateLimitStats: jest.fn().mockReturnValue({
      trackedConnections: 0,
      totalMessages: 0,
    }),
    getGlobalMessageRateLimitStats: jest.fn().mockReturnValue({
      count: 0,
      window: 1000,
      limit: 50000,
    }),
    getTrackedConnectionsCount: jest.fn().mockReturnValue(0),
    getConfig: jest.fn().mockReturnValue({
      connectionRateLimit: 100,
      messageRateLimitPerConnection: 50,
      messageBurstLimit: 100,
      globalMessageRateLimit: 50000,
    }),
    getStats: jest.fn().mockReturnValue({
      connectionRate: {
        current: 0,
        limit: 100,
        window: 1000,
      },
      globalMessageRate: {
        current: 0,
        limit: 50000,
        window: 1000,
      },
      trackedConnections: 0,
    }),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AdminController],
      providers: [
        AdminService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: ConnectionService, useValue: mockConnectionService },
        { provide: RedisService, useValue: mockRedisService },
        { provide: RateLimiterService, useValue: mockRateLimiterService },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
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
      expect(response.body).toHaveProperty('gatewayId');
      expect(response.body).toHaveProperty('timestamp');
    });
  });

  describe('GET /admin/status', () => {
    it('should return system status', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/status')
        .expect(200);

      expect(response.body).toHaveProperty('gatewayId');
      expect(response.body).toHaveProperty('uptime');
      expect(response.body).toHaveProperty('connections');
      expect(response.body.connections).toHaveProperty('total');
      expect(response.body.connections).toHaveProperty('authenticated');
      expect(response.body).toHaveProperty('memory');
    });
  });

  describe('GET /admin/connections', () => {
    it('should return empty connections list initially', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/connections')
        .expect(200);

      expect(response.body).toHaveProperty('count', 0);
      expect(response.body).toHaveProperty('connections');
      expect(response.body.connections).toEqual([]);
    });
  });

  describe('GET /admin/connections/:id', () => {
    it('should return 404 for non-existent connection', async () => {
      await request(app.getHttpServer())
        .get('/admin/connections/non-existent-id')
        .expect(404);
    });
  });

  describe('GET /admin/ratelimit/stats', () => {
    it('should return rate limit statistics', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/ratelimit/stats')
        .expect(200);

      expect(response.body).toHaveProperty('connectionRate');
      expect(response.body).toHaveProperty('globalMessageRate');
      expect(response.body).toHaveProperty('trackedConnections');
      expect(response.body).toHaveProperty('config');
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

  describe('GET /admin/users', () => {
    it('should return empty users list initially', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/users')
        .expect(200);

      expect(response.body).toHaveProperty('count', 0);
      expect(response.body).toHaveProperty('users');
      expect(response.body.users).toEqual([]);
    });
  });

  describe('GET /admin/users/:id', () => {
    it('should return 404 for non-existent user', async () => {
      await request(app.getHttpServer())
        .get('/admin/users/non-existent-user')
        .expect(404);
    });
  });

  describe('POST /admin/users/:id/kick', () => {
    it('should return 404 for non-existent user', async () => {
      await request(app.getHttpServer())
        .post('/admin/users/non-existent-user/kick')
        .send({ reason: 'test' })
        .expect(404);
    });
  });

  describe('POST /admin/broadcast', () => {
    it('should broadcast message (0 recipients when no connections)', async () => {
      const response = await request(app.getHttpServer())
        .post('/admin/broadcast')
        .send({ msgId: 9999, payload: { message: 'test' } })
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('sent', 0);
      expect(response.body).toHaveProperty('total', 0);
    });
  });

  describe('GET /admin/metrics', () => {
    it('should return metrics data', async () => {
      const response = await request(app.getHttpServer())
        .get('/admin/metrics')
        .expect(200);

      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('gateway');
      expect(response.body).toHaveProperty('connections');
      expect(response.body).toHaveProperty('rateLimit');
      expect(response.body).toHaveProperty('memory');
    });
  });
});

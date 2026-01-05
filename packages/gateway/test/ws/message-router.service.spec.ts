/// <reference types="jest" />
import { MessageRouterService } from '../../src/ws/message-router.service';
import { ConfigService } from '../../src/config/config.service';
import { RedisService } from '../../src/redis/redis.service';
import { ConnectionService } from '../../src/connection/connection.service';
import { MessageType, Connection } from '@roomkit/core';

describe('MessageRouterService', () => {
  let service: MessageRouterService;
  let configService: jest.Mocked<ConfigService>;
  let redisService: jest.Mocked<RedisService>;
  let connectionService: jest.Mocked<ConnectionService>;

  const mockGatewayId = 'gateway-test-001';
  const mockWorkerId = 'worker-test-001';

  beforeEach(() => {
    // 创建模拟的依赖服务
    configService = {
      gatewayId: mockGatewayId,
    } as jest.Mocked<ConfigService>;

    redisService = {
      client: {
        get: jest.fn(),
        setnx: jest.fn(),
        smembers: jest.fn(),
        srandmember: jest.fn(),
        hgetall: jest.fn(),
        set: jest.fn(),
        del: jest.fn(),
      },
      publish: jest.fn().mockResolvedValue(undefined),
      evalScript: jest.fn().mockResolvedValue(null),
    } as unknown as jest.Mocked<RedisService>;

    connectionService = {
      touch: jest.fn(),
      send: jest.fn().mockReturnValue(true),
      sendByType: jest.fn().mockReturnValue(true),
      updateStatus: jest.fn(),
      setRoom: jest.fn(),
      getConnection: jest.fn(),
    } as unknown as jest.Mocked<ConnectionService>;

    const sessionService = {
      createOrUpdateSession: jest.fn(),
      getSessionByUserId: jest.fn(),
      getSessionByToken: jest.fn(),
      updateConnectionInfo: jest.fn(),
      addRoomToSession: jest.fn(),
      removeRoomFromSession: jest.fn(),
    } as any;

    service = new MessageRouterService(configService, redisService, connectionService, sessionService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('handleMessage - Heartbeat', () => {
    it('should respond to heartbeat directly without forwarding to worker', async () => {
      const connection: Connection = {
        id: 'conn-1',
        status: 'identified',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      const message = {
        msgType: MessageType.MSG_HEARTBEAT,
        payload: { timestamp: 1234567890 },
      };

      await service.handleMessage(connection, message);

      // 应该更新活动时间
      expect(connectionService.touch).toHaveBeenCalledWith(connection.id);

      // 应该直接响应心跳
      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_HEARTBEAT_ACK,
        expect.objectContaining({
          timestamp: 1234567890,
          serverTime: expect.any(Number),
        }),
      );

      // 不应发布到Redis
      expect(redisService.publish).not.toHaveBeenCalled();
    });
  });

  describe('handleMessage - Auth', () => {
    it('should reject auth request if connection is not in connected state', async () => {
      const connection: Connection = {
        id: 'conn-1',
        status: 'identified', // 已认证状态
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      const message = {
        msgType: MessageType.MSG_AUTH,
        payload: { token: 'test-token' },
      };

      await service.handleMessage(connection, message);

      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_AUTH_FAIL,
        expect.objectContaining({
          success: false,
          error: 'INVALID_STATE',
        }),
      );
    });

    it('should reject auth request with invalid payload', async () => {
      const connection: Connection = {
        id: 'conn-1',
        status: 'connected',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      const message = {
        msgType: MessageType.MSG_AUTH,
        payload: {}, // 缺少必需的 token 字段
      };

      await service.handleMessage(connection, message);

      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_AUTH_FAIL,
        expect.objectContaining({
          success: false,
          error: 'INVALID_PAYLOAD',
        }),
      );
    });

    it('should forward valid auth request to worker', async () => {
      const connection: Connection = {
        id: 'conn-1',
        status: 'connected',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      // 模拟有可用的 Worker
      (redisService.client.smembers as jest.Mock).mockResolvedValue([mockWorkerId]);
      (redisService.client.srandmember as jest.Mock).mockResolvedValue(mockWorkerId);

      const message = {
        msgType: MessageType.MSG_AUTH,
        payload: { token: 'valid-token' },
      };

      await service.handleMessage(connection, message);

      // 应该更新状态为 authenticating
      expect(connectionService.updateStatus).toHaveBeenCalledWith(connection.id, 'authenticating');

      // 应该发布消息到 Worker
      expect(redisService.publish).toHaveBeenCalledWith(
        expect.stringContaining('worker'),
        expect.objectContaining({
          type: 'auth',
          gatewayId: mockGatewayId,
          connectionId: connection.id,
          msgType: MessageType.MSG_AUTH,
        }),
      );
    });

    it('should reject auth when no worker available', async () => {
      const connection: Connection = {
        id: 'conn-1',
        status: 'connected',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      // 模拟没有可用的 Worker
      (redisService.client.smembers as jest.Mock).mockResolvedValue([]);

      const message = {
        msgType: MessageType.MSG_AUTH,
        payload: { token: 'valid-token' },
      };

      await service.handleMessage(connection, message);

      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_AUTH_FAIL,
        expect.objectContaining({
          success: false,
          error: 'NO_WORKER_AVAILABLE',
        }),
      );
    });
  });

  describe('handleMessage - Unauthenticated access', () => {
    it('should reject non-auth messages from unauthenticated connection', async () => {
      const connection: Connection = {
        id: 'conn-1',
        status: 'connected', // 未认证
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      const message = {
        msgType: MessageType.MSG_ROOM_CREATE,
        payload: { gameType: 'echo' },
      };

      await service.handleMessage(connection, message);

      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_ERROR,
        expect.objectContaining({
          error: 'NOT_AUTHENTICATED',
        }),
      );
    });
  });

  describe('handleMessage - Create Room', () => {
    it('should reject create room with invalid payload', async () => {
      const connection: Connection = {
        id: 'conn-1',
        userId: 'user-1',
        status: 'identified',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      const message = {
        msgType: MessageType.MSG_ROOM_CREATE,
        payload: {}, // 缺少 gameType
      };

      await service.handleMessage(connection, message);

      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_ROOM_CREATE_FAIL,
        expect.objectContaining({
          success: false,
          error: 'INVALID_PAYLOAD',
        }),
      );
    });

    it('should reject create room when no worker available', async () => {
      const connection: Connection = {
        id: 'conn-1',
        userId: 'user-1',
        status: 'identified',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      // 模拟没有可用的 Worker
      (redisService.client.smembers as jest.Mock).mockResolvedValue([]);

      const message = {
        msgType: MessageType.MSG_ROOM_CREATE,
        payload: { gameType: 'echo', maxPlayers: 10 },
      };

      await service.handleMessage(connection, message);

      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_ROOM_CREATE_FAIL,
        expect.objectContaining({
          success: false,
          error: 'NO_WORKER_AVAILABLE',
        }),
      );
    });

    it('should reject duplicate room creation', async () => {
      const connection: Connection = {
        id: 'conn-1',
        userId: 'user-1',
        status: 'identified',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      (redisService.client.smembers as jest.Mock).mockResolvedValue([mockWorkerId]);
      (redisService.client.srandmember as jest.Mock).mockResolvedValue(mockWorkerId);
      // 模拟房间已存在（setnx 返回 0）
      (redisService.client.setnx as jest.Mock).mockResolvedValue(0);

      const message = {
        msgType: MessageType.MSG_ROOM_CREATE,
        payload: { roomId: 'existing-room', gameType: 'echo', maxPlayers: 10 },
      };

      await service.handleMessage(connection, message);

      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_ROOM_CREATE_FAIL,
        expect.objectContaining({
          success: false,
          error: 'ROOM_ALREADY_EXISTS',
        }),
      );
    });

    it('should forward valid create room request to worker', async () => {
      const connection: Connection = {
        id: 'conn-1',
        userId: 'user-1',
        status: 'identified',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      (redisService.client.smembers as jest.Mock).mockResolvedValue([mockWorkerId]);
      (redisService.client.srandmember as jest.Mock).mockResolvedValue(mockWorkerId);
      // 模拟房间不存在（setnx 返回 1）
      (redisService.client.setnx as jest.Mock).mockResolvedValue(1);

      const message = {
        msgType: MessageType.MSG_ROOM_CREATE,
        payload: { gameType: 'echo', maxPlayers: 10, config: {} },
      };

      await service.handleMessage(connection, message);

      expect(redisService.publish).toHaveBeenCalledWith(
        expect.stringContaining('worker'),
        expect.objectContaining({
          type: 'client-message',
          msgType: MessageType.MSG_ROOM_CREATE,
          userId: 'user-1',
        }),
      );
    });
  });

  describe('handleMessage - Join Room', () => {
    it('should reject join room when room not found', async () => {
      const connection: Connection = {
        id: 'conn-1',
        userId: 'user-1',
        status: 'identified',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      // 模拟房间不存在
      (redisService.client.get as jest.Mock).mockResolvedValue(null);

      const message = {
        msgType: MessageType.MSG_ROOM_JOIN,
        payload: { roomId: 'non-existent-room' },
      };

      await service.handleMessage(connection, message);

      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_ROOM_JOIN_FAIL,
        expect.objectContaining({
          success: false,
          error: 'ROOM_NOT_FOUND',
        }),
      );
    });

    it('should forward valid join room request to worker', async () => {
      const connection: Connection = {
        id: 'conn-1',
        userId: 'user-1',
        status: 'identified',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      // 模拟房间存在
      (redisService.client.get as jest.Mock).mockResolvedValue(mockWorkerId);

      const message = {
        msgType: MessageType.MSG_ROOM_JOIN,
        payload: { roomId: 'room-123' },
      };

      await service.handleMessage(connection, message);

      expect(redisService.publish).toHaveBeenCalledWith(
        expect.stringContaining('worker'),
        expect.objectContaining({
          type: 'client-message',
          msgType: MessageType.MSG_ROOM_JOIN,
          roomId: 'room-123',
        }),
      );
    });
  });

  describe('handleMessage - Leave Room', () => {
    it('should reject leave room when not in room', async () => {
      const connection: Connection = {
        id: 'conn-1',
        userId: 'user-1',
        status: 'identified',
        currentRoom: undefined, // 不在房间中
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      const message = {
        msgType: MessageType.MSG_ROOM_LEAVE,
        payload: {},
      };

      await service.handleMessage(connection, message);

      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_ERROR,
        expect.objectContaining({
          success: false,
          error: 'NOT_IN_ROOM',
        }),
      );
    });

    it('should forward leave room request to worker', async () => {
      const connection: Connection = {
        id: 'conn-1',
        userId: 'user-1',
        status: 'in-room',
        currentRoom: 'room-123',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      (redisService.client.get as jest.Mock).mockResolvedValue(mockWorkerId);

      const message = {
        msgType: MessageType.MSG_ROOM_LEAVE,
        payload: {},
      };

      await service.handleMessage(connection, message);

      expect(redisService.publish).toHaveBeenCalledWith(
        expect.stringContaining('worker'),
        expect.objectContaining({
          type: 'client-message',
          msgType: MessageType.MSG_ROOM_LEAVE,
          roomId: 'room-123',
        }),
      );
    });
  });

  describe('handleMessage - Game Logic', () => {
    it('should reject game message when not in room', async () => {
      const connection: Connection = {
        id: 'conn-1',
        userId: 'user-1',
        status: 'identified',
        currentRoom: undefined,
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      const message = {
        msgType: 'chat',
        payload: { message: 'Hello!' },
      };

      await service.handleMessage(connection, message);

      expect(connectionService.sendByType).toHaveBeenCalledWith(
        connection.id,
        MessageType.MSG_ERROR,
        expect.objectContaining({
          error: 'NOT_IN_ROOM',
        }),
      );
    });

    it('should forward game message to worker when in room', async () => {
      const connection: Connection = {
        id: 'conn-1',
        userId: 'user-1',
        status: 'in-room',
        currentRoom: 'room-123',
        lastActivity: Date.now(),
        createdAt: Date.now(),
        rooms: new Set(),
      };

      (redisService.client.get as jest.Mock).mockResolvedValue(mockWorkerId);

      const message = {
        msgType: 'chat',
        payload: { message: 'Hello!' },
      };

      await service.handleMessage(connection, message);

      expect(redisService.publish).toHaveBeenCalledWith(
        expect.stringContaining('worker'),
        expect.objectContaining({
          type: 'client-message',
          msgType: 'chat',
          userId: 'user-1',
          roomId: 'room-123',
        }),
      );
    });
  });
});

/// <reference types="jest" />
import { RoomManagerService } from '../../src/room/room-manager.service';
import { ConfigService } from '../../src/config/config.service';
import { RedisService } from '../../src/redis/redis.service';
import { RoomPersistenceService } from '../../src/room/room-persistence.service';
import { GameRoom } from '../../src/room/game-room';
import { ClientProxy } from '../../src/room/client-proxy';
import { MessageType } from '@roomkit/core';

/**
 * 测试用房间实现
 */
class MockGameRoom extends GameRoom {
  async onCreate(): Promise<void> {}
  async onJoin(): Promise<void> {}
  async onLeave(): Promise<void> {}
  async onMessage(): Promise<void> {}
  async onDispose(): Promise<void> {}
}

describe('RoomManagerService', () => {
  let service: RoomManagerService;
  let configService: jest.Mocked<ConfigService>;
  let redisService: jest.Mocked<RedisService>;
  let persistenceService: jest.Mocked<RoomPersistenceService>;
  let mockClient: jest.Mocked<ClientProxy>;

  const workerId = 'worker-test-001';

  beforeEach(() => {
    configService = {
      workerId,
      maxRooms: 100,
    } as jest.Mocked<ConfigService>;

    redisService = {
      client: {
        hset: jest.fn().mockResolvedValue(1),
        hdel: jest.fn().mockResolvedValue(1),
        del: jest.fn().mockResolvedValue(1),
        set: jest.fn().mockResolvedValue('OK'),
        sadd: jest.fn().mockResolvedValue(1),
        srem: jest.fn().mockResolvedValue(1),
      },
      publish: jest.fn().mockResolvedValue(undefined),
      updateStats: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<RedisService>;

    persistenceService = {
      startPersistence: jest.fn().mockResolvedValue(undefined),
      stopPersistence: jest.fn().mockResolvedValue(undefined),
      recordEvent: jest.fn(),
      cleanupRoomData: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<RoomPersistenceService>;

    service = new RoomManagerService(configService, redisService, persistenceService);

    // 注册测试房间类型
    service.registerRoomType('test', MockGameRoom);

    mockClient = {
      userId: 'user-123',
      connectionId: 'conn-456',
      gatewayId: 'gateway-001',
      workerId,
      roomId: undefined,
      send: jest.fn().mockResolvedValue(undefined),
      sendSuccess: jest.fn().mockResolvedValue(undefined),
      sendError: jest.fn().mockResolvedValue(undefined),
      broadcast: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<ClientProxy>;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('registerRoomType', () => {
    it('should register a room type', () => {
      service.registerRoomType('echo', MockGameRoom);

      const types = service.getRegisteredGameTypes();
      expect(types).toContain('echo');
    });

    it('should return all registered types', () => {
      service.registerRoomType('chess', MockGameRoom);
      service.registerRoomType('poker', MockGameRoom);

      const types = service.getRegisteredGameTypes();
      expect(types).toContain('test');
      expect(types).toContain('chess');
      expect(types).toContain('poker');
    });
  });

  describe('createRoom', () => {
    it('should create a room with valid parameters', async () => {
      const room = await service.createRoom(
        'room-1',
        'test',
        4,
        {},
        mockClient,
      );

      expect(room).not.toBeNull();
      expect(room?.roomId).toBe('room-1');
      expect(room?.gameType).toBe('test');
      expect(room?.maxPlayers).toBe(4);
      expect(room?.status).toBe('waiting');
    });

    it('should store room in memory', async () => {
      await service.createRoom('room-1', 'test', 4, {}, mockClient);

      expect(service.getRoom('room-1')).toBeDefined();
      expect(service.getRoomCount()).toBe(1);
    });

    it('should update room in Redis', async () => {
      await service.createRoom('room-1', 'test', 4, {}, mockClient);

      expect(redisService.client.set).toHaveBeenCalled();
      expect(redisService.client.sadd).toHaveBeenCalled();
    });

    it('should return null for unknown game type', async () => {
      const room = await service.createRoom(
        'room-1',
        'unknown-type',
        4,
        {},
        mockClient,
      );

      expect(room).toBeNull();
    });

    it('should return null when max rooms reached', async () => {
      // 创建一个新的服务实例，配置 maxRooms 为 1
      const limitedConfigService = {
        workerId: workerId,
        maxRooms: 1,
      } as jest.Mocked<ConfigService>;
      const limitedPersistenceService = {
        startPersistence: jest.fn().mockResolvedValue(undefined),
        stopPersistence: jest.fn().mockResolvedValue(undefined),
        recordEvent: jest.fn(),
        cleanupRoomData: jest.fn().mockResolvedValue(undefined),
      } as unknown as jest.Mocked<RoomPersistenceService>;
      const limitedService = new RoomManagerService(limitedConfigService, redisService, limitedPersistenceService);
      limitedService.registerRoomType('test', MockGameRoom);

      await limitedService.createRoom('room-1', 'test', 4, {}, mockClient);
      const room2 = await limitedService.createRoom('room-2', 'test', 4, {}, mockClient);

      expect(room2).toBeNull();
    });

    it('should update stats after creation', async () => {
      await service.createRoom('room-1', 'test', 4, {}, mockClient);

      expect(redisService.updateStats).toHaveBeenCalled();
    });
  });

  describe('getRoom', () => {
    it('should return room by ID', async () => {
      await service.createRoom('room-1', 'test', 4, {}, mockClient);

      const room = service.getRoom('room-1');

      expect(room).toBeDefined();
      expect(room?.roomId).toBe('room-1');
    });

    it('should return undefined for non-existent room', () => {
      expect(service.getRoom('non-existent')).toBeUndefined();
    });
  });

  describe('joinRoom', () => {
    let room: GameRoom;

    beforeEach(async () => {
      room = (await service.createRoom('room-1', 'test', 4, {}, mockClient))!;
    });

    it('should add player to room', async () => {
      const result = await service.joinRoom(room, mockClient);

      expect(result).toBe(true);
      expect(room.hasPlayer(mockClient.userId)).toBe(true);
    });

    it('should update Redis room members', async () => {
      await service.joinRoom(room, mockClient);

      expect(redisService.client.hset).toHaveBeenCalled();
    });

    it('should notify gateway about user joining', async () => {
      await service.joinRoom(room, mockClient);

      expect(redisService.publish).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          type: 'user-joined-room',
          userId: mockClient.userId,
          roomId: room.roomId,
        }),
      );
    });

    it('should return false when room is full', async () => {
      // 创建一个只能容纳1人的房间
      const smallRoom = (await service.createRoom('small-room', 'test', 1, {}, mockClient))!;
      await service.joinRoom(smallRoom, mockClient);

      const client2 = { ...mockClient, userId: 'user-2' } as jest.Mocked<ClientProxy>;
      const result = await service.joinRoom(smallRoom, client2);

      expect(result).toBe(false);
    });

    it('should return false when room is disposed', async () => {
      room.status = 'disposed';

      const result = await service.joinRoom(room, mockClient);

      expect(result).toBe(false);
    });

    it('should update room status to active when enough players', async () => {
      const client2 = { ...mockClient, userId: 'user-2' } as jest.Mocked<ClientProxy>;

      await service.joinRoom(room, mockClient);
      await service.joinRoom(room, client2);

      expect(room.status).toBe('active');
    });
  });

  describe('leaveRoom', () => {
    let room: GameRoom;

    beforeEach(async () => {
      room = (await service.createRoom('room-1', 'test', 4, {}, mockClient))!;
      await service.joinRoom(room, mockClient);
    });

    it('should remove player from room', async () => {
      await service.leaveRoom(room, mockClient.userId, 'voluntary');

      expect(room.hasPlayer(mockClient.userId)).toBe(false);
    });

    it('should clean up Redis data', async () => {
      await service.leaveRoom(room, mockClient.userId, 'voluntary');

      expect(redisService.client.hdel).toHaveBeenCalled();
      expect(redisService.client.del).toHaveBeenCalled();
    });

    it('should notify gateway about user leaving', async () => {
      await service.leaveRoom(room, mockClient.userId, 'voluntary');

      expect(redisService.publish).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          type: 'user-left-room',
          userId: mockClient.userId,
          roomId: room.roomId,
          reason: 'voluntary',
        }),
      );
    });

    it('should dispose empty room when autoDispose is true', async () => {
      room.autoDispose = true;

      await service.leaveRoom(room, mockClient.userId, 'voluntary');

      expect(service.getRoom('room-1')).toBeUndefined();
    });

    it('should not dispose when there are other players', async () => {
      const client2 = { ...mockClient, userId: 'user-2' } as jest.Mocked<ClientProxy>;
      await service.joinRoom(room, client2);

      await service.leaveRoom(room, mockClient.userId, 'voluntary');

      expect(service.getRoom('room-1')).toBeDefined();
    });

    it('should do nothing for non-existent player', async () => {
      await service.leaveRoom(room, 'non-existent-user', 'voluntary');

      // 不应报错
      expect(room.playerCount).toBe(1);
    });
  });

  describe('disposeRoom', () => {
    let room: GameRoom;

    beforeEach(async () => {
      room = (await service.createRoom('room-1', 'test', 4, {}, mockClient))!;
    });

    it('should remove room from memory', async () => {
      await service.disposeRoom('room-1');

      expect(service.getRoom('room-1')).toBeUndefined();
      expect(service.getRoomCount()).toBe(0);
    });

    it('should clean up Redis data', async () => {
      await service.disposeRoom('room-1');

      expect(redisService.client.del).toHaveBeenCalled();
      expect(redisService.client.srem).toHaveBeenCalled();
    });

    it('should notify players when room is disposed with players', async () => {
      await service.joinRoom(room, mockClient);

      await service.disposeRoom('room-1');

      expect(mockClient.send).toHaveBeenCalledWith(
        MessageType.ROOM_CLOSING,
        { reason: 'disposed' },
      );
    });

    it('should do nothing for non-existent room', async () => {
      await service.disposeRoom('non-existent');

      // 不应报错
      expect(service.getRoomCount()).toBe(1);
    });
  });

  describe('handleDisconnect', () => {
    it('should remove player when they disconnect', async () => {
      const room = (await service.createRoom('room-1', 'test', 4, {}, mockClient))!;
      await service.joinRoom(room, mockClient);

      await service.handleDisconnect('room-1', mockClient.userId);

      expect(room.hasPlayer(mockClient.userId)).toBe(false);
    });

    it('should do nothing for non-existent room', async () => {
      // 不应报错
      await service.handleDisconnect('non-existent', 'user-1');
    });
  });

  describe('getAllRooms', () => {
    it('should return all rooms as Map', async () => {
      await service.createRoom('room-1', 'test', 4, {}, mockClient);
      await service.createRoom('room-2', 'test', 4, {}, mockClient);

      const rooms = service.getAllRooms();

      expect(rooms.size).toBe(2);
      expect(rooms.has('room-1')).toBe(true);
      expect(rooms.has('room-2')).toBe(true);
    });
  });

  describe('getRoomCount', () => {
    it('should return correct count', async () => {
      expect(service.getRoomCount()).toBe(0);

      await service.createRoom('room-1', 'test', 4, {}, mockClient);
      expect(service.getRoomCount()).toBe(1);

      await service.createRoom('room-2', 'test', 4, {}, mockClient);
      expect(service.getRoomCount()).toBe(2);

      await service.disposeRoom('room-1');
      expect(service.getRoomCount()).toBe(1);
    });
  });
});

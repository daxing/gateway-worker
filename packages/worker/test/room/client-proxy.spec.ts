/// <reference types="jest" />
import { ClientProxy } from '../../src/room/client-proxy';
import { RedisService } from '../../src/redis/redis.service';
import { RedisChannels } from '@roomkit/core';

describe('ClientProxy', () => {
  let clientProxy: ClientProxy;
  let mockRedisService: jest.Mocked<RedisService>;

  const userId = 'user-123';
  const connectionId = 'conn-456';
  const gatewayId = 'gateway-001';
  const workerId = 'worker-001';
  const roomId = 'room-789';

  beforeEach(() => {
    mockRedisService = {
      publish: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<RedisService>;

    clientProxy = new ClientProxy(
      userId,
      connectionId,
      gatewayId,
      mockRedisService,
      workerId,
      roomId,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should initialize with correct properties', () => {
      expect(clientProxy.userId).toBe(userId);
      expect(clientProxy.connectionId).toBe(connectionId);
      expect(clientProxy.gatewayId).toBe(gatewayId);
      expect(clientProxy.workerId).toBe(workerId);
      expect(clientProxy.roomId).toBe(roomId);
    });

    it('should allow undefined roomId', () => {
      const proxy = new ClientProxy(userId, connectionId, gatewayId, mockRedisService, workerId);
      expect(proxy.roomId).toBeUndefined();
    });
  });

  describe('send', () => {
    it('should publish message to gateway channel', async () => {
      const msgId = 1001;
      const payload = { data: 'test' };

      await clientProxy.send(msgId, payload);

      expect(mockRedisService.publish).toHaveBeenCalledWith(
        RedisChannels.rpcGateway(gatewayId),
        expect.objectContaining({
          type: 'client-response',
          workerId,
          connectionId,
          msgId,
          payload,
          timestamp: expect.any(Number),
        }),
      );
    });

    it('should include correct timestamp', async () => {
      const before = Date.now();
      await clientProxy.send(1001, {});
      const after = Date.now();

      const publishedMessage = (mockRedisService.publish as jest.Mock).mock.calls[0][1];
      expect(publishedMessage.timestamp).toBeGreaterThanOrEqual(before);
      expect(publishedMessage.timestamp).toBeLessThanOrEqual(after);
    });
  });

  describe('sendSuccess', () => {
    it('should send success response with data', async () => {
      await clientProxy.sendSuccess(1002, { roomId: 'room-1' });

      expect(mockRedisService.publish).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          payload: { success: true, roomId: 'room-1' },
        }),
      );
    });

    it('should send success response without additional data', async () => {
      await clientProxy.sendSuccess(1002);

      expect(mockRedisService.publish).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          payload: { success: true },
        }),
      );
    });
  });

  describe('sendError', () => {
    it('should send error response', async () => {
      await clientProxy.sendError(1002, 'ROOM_NOT_FOUND');

      expect(mockRedisService.publish).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          payload: { success: false, error: 'ROOM_NOT_FOUND' },
        }),
      );
    });
  });

  describe('broadcast', () => {
    it('should publish to broadcast channel with excludeSelf=true', async () => {
      await clientProxy.broadcast('game:action', { message: 'hello' });

      expect(mockRedisService.publish).toHaveBeenCalledWith(
        RedisChannels.broadcast(),
        expect.objectContaining({
          type: 'room-broadcast',
          workerId,
          roomId,
          excludeUserId: userId,
          msgType: 'game:action',
          payload: { message: 'hello' },
        }),
      );
    });

    it('should publish without excludeUserId when excludeSelf=false', async () => {
      await clientProxy.broadcast('game:action', { message: 'hello' }, false);

      expect(mockRedisService.publish).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          excludeUserId: undefined,
        }),
      );
    });

    it('should not broadcast when roomId is undefined', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
      const proxyWithoutRoom = new ClientProxy(
        userId,
        connectionId,
        gatewayId,
        mockRedisService,
        workerId,
      );

      await proxyWithoutRoom.broadcast('game:action', { message: 'hello' });

      expect(mockRedisService.publish).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Cannot broadcast'));

      warnSpy.mockRestore();
    });
  });

  describe('broadcastAll', () => {
    it('should broadcast to all players including self', async () => {
      await clientProxy.broadcastAll('game:action', { message: 'hello' });

      expect(mockRedisService.publish).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          excludeUserId: undefined,
        }),
      );
    });
  });
});

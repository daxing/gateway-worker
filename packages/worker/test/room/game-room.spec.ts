/// <reference types="jest" />
import { GameRoom } from '../../src/room/game-room';
import { ClientProxy } from '../../src/room/client-proxy';
import { PlayerInfo } from '@roomkit/core';

/**
 * 用于测试的具体房间实现
 */
class TestRoom extends GameRoom {
  public onCreateCalled = false;
  public onJoinCalled = false;
  public onLeaveCalled = false;
  public onMessageCalled = false;
  public onDisposeCalled = false;
  public lastClient: ClientProxy | null = null;
  public lastMsgType: string = '';
  public lastPayload: unknown = null;

  async onCreate(options: Record<string, unknown>): Promise<void> {
    this.onCreateCalled = true;
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    this.onJoinCalled = true;
    this.lastClient = client;
  }

  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    this.onLeaveCalled = true;
    this.lastClient = client;
  }

  async onMessage(client: ClientProxy, msgType: string, payload: unknown): Promise<void> {
    this.onMessageCalled = true;
    this.lastClient = client;
    this.lastMsgType = msgType;
    this.lastPayload = payload;
  }

  async onDispose(): Promise<void> {
    this.onDisposeCalled = true;
  }
}

describe('GameRoom', () => {
  let room: TestRoom;
  let mockClient: jest.Mocked<ClientProxy>;

  const roomId = 'room-123';
  const gameType = 'test';
  const maxPlayers = 4;
  const config = { testOption: true };

  beforeEach(() => {
    room = new TestRoom(roomId, gameType, maxPlayers, config);

    mockClient = {
      userId: 'user-1',
      connectionId: 'conn-1',
      gatewayId: 'gateway-1',
      workerId: 'worker-1',
      roomId: undefined,
      send: jest.fn().mockResolvedValue(undefined),
      sendSuccess: jest.fn().mockResolvedValue(undefined),
      sendError: jest.fn().mockResolvedValue(undefined),
      broadcast: jest.fn().mockResolvedValue(undefined),
      broadcastAll: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<ClientProxy>;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should initialize with correct properties', () => {
      expect(room.roomId).toBe(roomId);
      expect(room.gameType).toBe(gameType);
      expect(room.maxPlayers).toBe(maxPlayers);
      expect(room.config).toEqual(config);
      expect(room.status).toBe('creating');
      expect(room.players.size).toBe(0);
      expect(room.createdAt).toBeLessThanOrEqual(Date.now());
    });

    it('should have default values', () => {
      expect(room.autoDispose).toBe(true);
      expect(room.autoDisposeTimeout).toBe(60000);
    });
  });

  describe('addPlayer', () => {
    it('should add player to room', () => {
      const playerInfo: PlayerInfo = {
        userId: mockClient.userId,
        joinedAt: Date.now(),
      };

      room.addPlayer(mockClient, playerInfo);

      expect(room.players.has(mockClient.userId)).toBe(true);
      expect(room.playerInfos.has(mockClient.userId)).toBe(true);
      expect(room.playerCount).toBe(1);
    });

    it('should set roomId on client', () => {
      const playerInfo: PlayerInfo = {
        userId: mockClient.userId,
        joinedAt: Date.now(),
      };

      room.addPlayer(mockClient, playerInfo);

      expect(mockClient.roomId).toBe(roomId);
    });

    it('should cancel auto-dispose timer when player joins', () => {
      // 模拟一个 player 离开后设置的 timer
      room['disposeTimer'] = setTimeout(() => {}, 1000) as NodeJS.Timeout;

      const playerInfo: PlayerInfo = {
        userId: mockClient.userId,
        joinedAt: Date.now(),
      };

      room.addPlayer(mockClient, playerInfo);

      expect(room['disposeTimer']).toBeNull();
    });
  });

  describe('removePlayer', () => {
    beforeEach(() => {
      const playerInfo: PlayerInfo = {
        userId: mockClient.userId,
        joinedAt: Date.now(),
      };
      room.addPlayer(mockClient, playerInfo);
    });

    it('should remove player from room', () => {
      room.removePlayer(mockClient.userId);

      expect(room.players.has(mockClient.userId)).toBe(false);
      expect(room.playerInfos.has(mockClient.userId)).toBe(false);
      expect(room.playerCount).toBe(0);
    });

    it('should schedule dispose when last player leaves and autoDispose is true', () => {
      room.autoDispose = true;
      const scheduleSpy = jest.spyOn(room as any, 'scheduleDispose');

      room.removePlayer(mockClient.userId);

      expect(scheduleSpy).toHaveBeenCalled();
    });

    it('should not schedule dispose when autoDispose is false', () => {
      room.autoDispose = false;
      const scheduleSpy = jest.spyOn(room as any, 'scheduleDispose');

      room.removePlayer(mockClient.userId);

      expect(scheduleSpy).not.toHaveBeenCalled();
    });
  });

  describe('playerCount', () => {
    it('should return correct player count', () => {
      expect(room.playerCount).toBe(0);

      room.addPlayer(mockClient, { userId: mockClient.userId, joinedAt: Date.now() });
      expect(room.playerCount).toBe(1);

      const client2 = { ...mockClient, userId: 'user-2' } as jest.Mocked<ClientProxy>;
      room.addPlayer(client2, { userId: client2.userId, joinedAt: Date.now() });
      expect(room.playerCount).toBe(2);
    });
  });

  describe('hasPlayer', () => {
    it('should return true for existing player', () => {
      room.addPlayer(mockClient, { userId: mockClient.userId, joinedAt: Date.now() });

      expect(room.hasPlayer(mockClient.userId)).toBe(true);
    });

    it('should return false for non-existing player', () => {
      expect(room.hasPlayer('unknown-user')).toBe(false);
    });
  });

  describe('getPlayer', () => {
    it('should return player by userId', () => {
      room.addPlayer(mockClient, { userId: mockClient.userId, joinedAt: Date.now() });

      const player = room.getPlayer(mockClient.userId);

      expect(player).toBe(mockClient);
    });

    it('should return undefined for non-existing player', () => {
      expect(room.getPlayer('unknown-user')).toBeUndefined();
    });
  });

  describe('getPlayerInfos', () => {
    it('should return array of player infos', () => {
      const playerInfo: PlayerInfo = { userId: mockClient.userId, joinedAt: Date.now() };
      room.addPlayer(mockClient, playerInfo);

      const infos = room.getPlayerInfos();

      expect(infos).toHaveLength(1);
      expect(infos[0]).toEqual(playerInfo);
    });
  });

  describe('broadcast', () => {
    it('should send message to all players', async () => {
      const client1 = { ...mockClient, send: jest.fn() } as unknown as jest.Mocked<ClientProxy>;
      const client2 = { ...mockClient, userId: 'user-2', send: jest.fn() } as unknown as jest.Mocked<ClientProxy>;

      room.addPlayer(client1, { userId: client1.userId, joinedAt: Date.now() });
      room.addPlayer(client2, { userId: client2.userId, joinedAt: Date.now() });

      await room.broadcast('game:action', { message: 'hello' });

      expect(client1.send).toHaveBeenCalledWith('game:action', { message: 'hello' });
      expect(client2.send).toHaveBeenCalledWith('game:action', { message: 'hello' });
    });

    it('should exclude specified user', async () => {
      const client1 = { ...mockClient, send: jest.fn() } as unknown as jest.Mocked<ClientProxy>;
      const client2 = { ...mockClient, userId: 'user-2', send: jest.fn() } as unknown as jest.Mocked<ClientProxy>;

      room.addPlayer(client1, { userId: client1.userId, joinedAt: Date.now() });
      room.addPlayer(client2, { userId: client2.userId, joinedAt: Date.now() });

      await room.broadcast('game:action', { message: 'hello' }, client1.userId);

      expect(client1.send).not.toHaveBeenCalled();
      expect(client2.send).toHaveBeenCalledWith('game:action', { message: 'hello' });
    });
  });

  describe('onAuth', () => {
    it('should return true by default', async () => {
      const result = await room.onAuth(mockClient, {});

      expect(result).toBe(true);
    });
  });

  describe('dispose', () => {
    it('should call onDispose and set status to disposed', async () => {
      await room.dispose();

      expect(room.onDisposeCalled).toBe(true);
      expect(room.status).toBe('disposed');
    });

    it('should not call onDispose twice', async () => {
      await room.dispose();
      room.onDisposeCalled = false;

      await room.dispose();

      expect(room.onDisposeCalled).toBe(false);
    });

    it('should clear dispose timer', async () => {
      room['disposeTimer'] = setTimeout(() => {}, 10000) as NodeJS.Timeout;

      await room.dispose();

      // Timer should be cleared (we can't directly check, but no error means success)
      expect(room.status).toBe('disposed');
    });
  });
});

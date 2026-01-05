/// <reference types="jest" />
import { GameRoom } from '../../src/room/game-room';
import { ClientProxy } from '../../src/room/client-proxy';
import { RoomSnapshot, PlayerInfo } from '@roomkit/core';

/**
 * 测试用游戏状态
 */
interface TestGameState {
  round: number;
  scores: Record<string, number>;
  customData: string;
}

/**
 * 测试用房间实现 - 带有可序列化的游戏状态
 */
class TestRoom extends GameRoom {
  private gameState: TestGameState = {
    round: 0,
    scores: {},
    customData: '',
  };

  async onCreate(options: Record<string, unknown>): Promise<void> {
    if (options.initialRound) {
      this.gameState.round = options.initialRound as number;
    }
    if (options.customData) {
      this.gameState.customData = options.customData as string;
    }
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    this.gameState.scores[client.userId] = 0;
  }

  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    delete this.gameState.scores[client.userId];
  }

  async onMessage(client: ClientProxy, msgType: string, payload: unknown): Promise<void> {
    // 简单的消息处理
    if (msgType === 'add:score') {
      // 增加分数
      this.gameState.scores[client.userId] = (this.gameState.scores[client.userId] || 0) + 1;
    }
  }

  async onDispose(): Promise<void> {
    this.gameState = { round: 0, scores: {}, customData: '' };
  }

  // 覆盖获取游戏状态
  protected getGameState(): TestGameState {
    return { ...this.gameState };
  }

  // 覆盖恢复游戏状态
  protected restoreGameState(state: unknown): void {
    const gameState = state as TestGameState;
    if (gameState) {
      this.gameState = { ...gameState };
    }
  }

  // 测试辅助方法
  getTestGameState(): TestGameState {
    return this.gameState;
  }

  setRound(round: number): void {
    this.gameState.round = round;
  }

  setScore(userId: string, score: number): void {
    this.gameState.scores[userId] = score;
  }
}

describe('GameRoom Migration', () => {
  let room: TestRoom;
  const workerId = 'worker-test-1';

  beforeEach(() => {
    room = new TestRoom('room-1', 'test-game', 4, { customSetting: true });
    room.status = 'active';
  });

  describe('createSnapshot', () => {
    it('should create a snapshot with basic room info', () => {
      const snapshot = room.createSnapshot(workerId);

      expect(snapshot.roomId).toBe('room-1');
      expect(snapshot.gameType).toBe('test-game');
      expect(snapshot.maxPlayers).toBe(4);
      expect(snapshot.config).toEqual({ customSetting: true });
      expect(snapshot.status).toBe('active');
      expect(snapshot.sourceWorkerId).toBe(workerId);
      expect(snapshot.snapshotVersion).toBe(1);
      expect(snapshot.snapshotTime).toBeDefined();
    });

    it('should include game state in snapshot', () => {
      room.setRound(5);
      room.setScore('user-1', 100);
      room.setScore('user-2', 75);

      const snapshot = room.createSnapshot(workerId);
      const gameState = snapshot.gameState as TestGameState;

      expect(gameState.round).toBe(5);
      expect(gameState.scores['user-1']).toBe(100);
      expect(gameState.scores['user-2']).toBe(75);
    });

    it('should include player information', () => {
      // 创建 mock ClientProxy
      const mockRedisService = {
        publish: jest.fn(),
      };
      // 构造函数参数顺序: userId, connectionId, gatewayId, redisService, workerId
      const mockClient1 = new (ClientProxy as any)(
        'user-1',
        'conn-1',
        'gateway-1',
        mockRedisService,
        workerId,
      );
      const mockClient2 = new (ClientProxy as any)(
        'user-2',
        'conn-2',
        'gateway-1',
        mockRedisService,
        workerId,
      );

      const playerInfo1: PlayerInfo = { userId: 'user-1', nickname: 'Player 1', joinedAt: Date.now() };
      const playerInfo2: PlayerInfo = { userId: 'user-2', nickname: 'Player 2', joinedAt: Date.now() };

      room.addPlayer(mockClient1, playerInfo1);
      room.addPlayer(mockClient2, playerInfo2);

      const snapshot = room.createSnapshot(workerId);

      expect(snapshot.players).toHaveLength(2);
      expect(snapshot.players[0].userId).toBe('user-1');
      expect(snapshot.players[0].gatewayId).toBe('gateway-1');
      expect(snapshot.players[0].connectionId).toBe('conn-1');
      expect(snapshot.players[0].playerInfo.nickname).toBe('Player 1');
    });
  });

  describe('restoreFromSnapshot', () => {
    it('should restore basic room state from snapshot', () => {
      const snapshot: RoomSnapshot = {
        roomId: 'room-1',
        gameType: 'test-game',
        maxPlayers: 4,
        config: {},
        status: 'active',
        createdAt: Date.now() - 60000,
        players: [],
        gameState: { round: 10, scores: {}, customData: 'test-data' },
        snapshotVersion: 1,
        snapshotTime: Date.now(),
        sourceWorkerId: 'old-worker',
      };

      room.restoreFromSnapshot(snapshot);

      expect(room.status).toBe('active');
      expect(room.sourceWorkerId).toBe('old-worker');
    });

    it('should restore game state from snapshot', () => {
      const gameState: TestGameState = {
        round: 15,
        scores: { 'user-1': 200, 'user-2': 150 },
        customData: 'restored-data',
      };

      const snapshot: RoomSnapshot = {
        roomId: 'room-1',
        gameType: 'test-game',
        maxPlayers: 4,
        config: {},
        status: 'active',
        createdAt: Date.now(),
        players: [],
        gameState,
        snapshotVersion: 1,
        snapshotTime: Date.now(),
        sourceWorkerId: 'old-worker',
      };

      room.restoreFromSnapshot(snapshot);

      const restoredState = room.getTestGameState();
      expect(restoredState.round).toBe(15);
      expect(restoredState.scores['user-1']).toBe(200);
      expect(restoredState.scores['user-2']).toBe(150);
      expect(restoredState.customData).toBe('restored-data');
    });

    it('should restore player infos from snapshot', () => {
      const snapshot: RoomSnapshot = {
        roomId: 'room-1',
        gameType: 'test-game',
        maxPlayers: 4,
        config: {},
        status: 'active',
        createdAt: Date.now(),
        players: [
          {
            userId: 'user-1',
            gatewayId: 'gateway-1',
            connectionId: 'conn-1',
            playerInfo: { userId: 'user-1', nickname: 'Test Player', joinedAt: Date.now() },
          },
        ],
        gameState: null,
        snapshotVersion: 1,
        snapshotTime: Date.now(),
        sourceWorkerId: 'old-worker',
      };

      room.restoreFromSnapshot(snapshot);

      // playerInfos 应该被恢复
      const playerInfo = room.playerInfos.get('user-1');
      expect(playerInfo).toBeDefined();
      expect(playerInfo?.nickname).toBe('Test Player');
    });
  });

  describe('migration lifecycle', () => {
    it('should set isMigrating flag on migration start', async () => {
      expect(room.isMigrating).toBe(false);

      await room.onMigrationStart();

      expect(room.isMigrating).toBe(true);
    });

    it('should clear isMigrating flag on migration complete', async () => {
      room.isMigrating = true;

      await room.onMigrationComplete();

      expect(room.isMigrating).toBe(false);
    });

    it('should clear isMigrating flag on migration failed', async () => {
      room.isMigrating = true;

      await room.onMigrationFailed('test error');

      expect(room.isMigrating).toBe(false);
    });
  });

  describe('snapshot round-trip', () => {
    it('should preserve all state through snapshot and restore', () => {
      // 设置初始状态
      room.status = 'active';
      room.setRound(25);
      room.setScore('player-a', 500);
      room.setScore('player-b', 350);

      // 创建快照
      const snapshot = room.createSnapshot(workerId);

      // 创建新房间并恢复
      const newRoom = new TestRoom('room-1', 'test-game', 4, {});
      newRoom.restoreFromSnapshot(snapshot);

      // 验证状态
      expect(newRoom.status).toBe('active');
      expect(newRoom.sourceWorkerId).toBe(workerId);

      const restoredState = newRoom.getTestGameState();
      expect(restoredState.round).toBe(25);
      expect(restoredState.scores['player-a']).toBe(500);
      expect(restoredState.scores['player-b']).toBe(350);
    });
  });
});

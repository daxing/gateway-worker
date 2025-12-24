import { RoomStatus, PlayerInfo, RoomSnapshot, MessageId } from '@gw/core';
import { ClientProxy } from './client-proxy';
import type { State, Patch, EncodedState } from '@gw/state';

/**
 * 游戏房间抽象基类
 * 类似 Colyseus 的 Room 设计
 * 支持 @gw/state 状态同步
 */
export abstract class GameRoom<T = any> {
  readonly roomId: string;
  readonly gameType: string;
  readonly maxPlayers: number;
  readonly config: Record<string, unknown>;

  status: RoomStatus = 'creating';
  players = new Map<string, ClientProxy>();
  playerInfos = new Map<string, PlayerInfo>();
  createdAt: number;

  autoDispose = true;
  autoDisposeTimeout = 60000; // 1分钟

  private disposeTimer: NodeJS.Timeout | null = null;
  
  // 迁移相关
  isMigrating = false;
  sourceWorkerId?: string; // 如果是从迁移恢复的，记录源 Worker
  
  // 状态同步相关
  protected state: T | null = null;
  private stateSyncInterval: NodeJS.Timeout | null = null;
  private stateSyncRate = 50; // 默认50ms

  constructor(
    roomId: string,
    gameType: string,
    maxPlayers: number,
    config: Record<string, unknown> = {},
  ) {
    this.roomId = roomId;
    this.gameType = gameType;
    this.maxPlayers = maxPlayers;
    this.config = config;
    this.createdAt = Date.now();
  }

  // ============ 生命周期钩子 ============

  /**
   * 房间创建时调用
   */
  abstract onCreate(options: Record<string, unknown>): Promise<void>;

  /**
   * 验证玩家是否可以加入
   */
  async onAuth(client: ClientProxy, options: Record<string, unknown>): Promise<boolean> {
    return true;
  }

  /**
   * 玩家加入后调用
   */
  abstract onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void>;

  /**
   * 玩家离开时调用
   */
  abstract onLeave(client: ClientProxy, reason: string): Promise<void>;

  /**
   * 收到玩家消息时调用
   */
  abstract onMessage(client: ClientProxy, msgId: number, payload: unknown): Promise<void>;

  /**
   * 房间销毁前调用
   */
  abstract onDispose(): Promise<void>;

  // ============ 公共方法 ============

  /**
   * 添加玩家
   */
  addPlayer(client: ClientProxy, playerInfo: PlayerInfo): void {
    this.players.set(client.userId, client);
    this.playerInfos.set(client.userId, playerInfo);
    client.roomId = this.roomId;

    // 取消自动销毁计时器
    if (this.disposeTimer) {
      clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
  }

  /**
   * 移除玩家
   */
  removePlayer(userId: string): void {
    this.players.delete(userId);
    this.playerInfos.delete(userId);

    // 如果房间为空且开启自动销毁
    if (this.players.size === 0 && this.autoDispose) {
      this.scheduleDispose();
    }
  }

  /**
   * 获取玩家数量
   */
  get playerCount(): number {
    return this.players.size;
  }

  /**
   * 获取所有玩家信息
   */
  getPlayerInfos(): PlayerInfo[] {
    return Array.from(this.playerInfos.values());
  }

  /**
   * 检查玩家是否在房间
   */
  hasPlayer(userId: string): boolean {
    return this.players.has(userId);
  }

  /**
   * 获取玩家
   */
  getPlayer(userId: string): ClientProxy | undefined {
    return this.players.get(userId);
  }

  /**
   * 广播给所有玩家
   */
  async broadcast(msgId: number, payload: unknown, excludeUserId?: string): Promise<void> {
    for (const [userId, client] of this.players) {
      if (excludeUserId && userId === excludeUserId) continue;
      await client.send(msgId, payload);
    }
  }
  
  /**
   * 发送消息给特定玩家
   */
  async send(userId: string, msgId: number, payload: unknown): Promise<void> {
    const client = this.players.get(userId);
    if (client) {
      await client.send(msgId, payload);
    }
  }
  
  /**
   * 设置状态同步间隔
   * @param intervalMs 间隔毫秒数，0 表示禁用自动同步
   */
  setStateSyncInterval(intervalMs: number): void {
    // 清除旧的定时器
    if (this.stateSyncInterval) {
      clearInterval(this.stateSyncInterval);
      this.stateSyncInterval = null;
    }
    
    this.stateSyncRate = intervalMs;
    
    // 设置新的定时器
    if (intervalMs > 0) {
      this.stateSyncInterval = setInterval(() => {
        this.syncState();
      }, intervalMs);
    }
  }
  
  /**
   * 同步状态（增量更新）
   */
  private async syncState(): Promise<void> {
    if (!this.state) return;
    
    // 检查状态是否是 State 实例且有变化
    const stateObj = this.state as any;
    if (typeof stateObj.hasChanges === 'function' && typeof stateObj.getPatches === 'function') {
      if (!stateObj.hasChanges()) return;
      
      const patches: Patch[] = stateObj.getPatches();
      if (patches.length === 0) return;
      
      // 广播增量更新
      await this.broadcast(MessageId.STATE_DELTA, {
        patches,
      });
      
      // 清除已发送的变化
      if (typeof stateObj.clearChanges === 'function') {
        stateObj.clearChanges();
      }
    }
  }
  
  /**
   * 发送完整状态给特定玩家
   */
  async sendFullState(userId: string): Promise<void> {
    if (!this.state) return;
    
    const client = this.players.get(userId);
    if (!client) return;
    
    const stateObj = this.state as any;
    let stateData: any;
    
    // 如果是 State 实例，使用 toJSON
    if (typeof stateObj.toJSON === 'function') {
      stateData = stateObj.toJSON();
    } else {
      stateData = this.state;
    }
    
    await client.send(MessageId.STATE_FULL, {
      state: stateData,
    });
  }
  
  /**
   * 广播完整状态给所有玩家
   */
  async broadcastFullState(): Promise<void> {
    if (!this.state) return;
    
    for (const userId of this.players.keys()) {
      await this.sendFullState(userId);
    }
  }
  
  /**
   * 获取客户端列表（兼容性方法）
   */
  get clients(): Map<string, ClientProxy> {
    return this.players;
  }

  /**
   * 计划销毁房间
   */
  private scheduleDispose(): void {
    this.disposeTimer = setTimeout(() => {
      if (this.players.size === 0) {
        this.dispose();
      }
    }, this.autoDisposeTimeout);
  }

  /**
   * 销毁房间
   * 需要子类或RoomManager调用
   */
  async dispose(): Promise<void> {
    if (this.status === 'disposed') return;

    this.status = 'disposed';

    if (this.disposeTimer) {
      clearTimeout(this.disposeTimer);
    }
    
    if (this.stateSyncInterval) {
      clearInterval(this.stateSyncInterval);
    }

    await this.onDispose();
  }

  // ============ 迁移相关方法 ============

  /**
   * 创建房间快照用于迁移
   * 子类可以覆盖 getGameState() 来序列化游戏特定状态
   */
  createSnapshot(workerId: string): RoomSnapshot {
    const players: RoomSnapshot['players'] = [];
    
    for (const [userId, client] of this.players) {
      const playerInfo = this.playerInfos.get(userId);
      if (playerInfo) {
        players.push({
          userId,
          gatewayId: client.gatewayId,
          connectionId: client.connectionId,
          playerInfo,
        });
      }
    }

    return {
      roomId: this.roomId,
      gameType: this.gameType,
      maxPlayers: this.maxPlayers,
      config: { ...this.config },
      status: this.status,
      createdAt: this.createdAt,
      players,
      gameState: this.getGameState(),
      snapshotVersion: 1,
      snapshotTime: Date.now(),
      sourceWorkerId: workerId,
    };
  }

  /**
   * 从快照恢复房间状态
   * 子类可以覆盖 restoreGameState() 来恢复游戏特定状态
   */
  restoreFromSnapshot(snapshot: RoomSnapshot): void {
    this.status = snapshot.status;
    this.sourceWorkerId = snapshot.sourceWorkerId;
    
    // 恢复玩家信息（ClientProxy 需要在 RoomManager 中重建）
    for (const player of snapshot.players) {
      this.playerInfos.set(player.userId, player.playerInfo);
    }
    
    // 恢复游戏状态
    this.restoreGameState(snapshot.gameState);
  }

  /**
   * 获取游戏特定状态（子类需要覆盖）
   * 返回可 JSON 序列化的对象
   */
  protected getGameState(): unknown {
    return null;
  }

  /**
   * 恢复游戏特定状态（子类需要覆盖）
   */
  protected restoreGameState(state: unknown): void {
    // 默认不做任何事情
  }

  /**
   * 迁移前的准备工作（可选覆盖）
   * 例如：暂停游戏逻辑、保存关键状态
   */
  async onMigrationStart(): Promise<void> {
    this.isMigrating = true;
  }

  /**
   * 迁移完成后的回调（可选覆盖）
   * 在新 Worker 上调用
   */
  async onMigrationComplete(): Promise<void> {
    this.isMigrating = false;
  }

  /**
   * 迁移失败时的回调（可选覆盖）
   */
  async onMigrationFailed(error: string): Promise<void> {
    this.isMigrating = false;
  }
}

import { RoomStatus, PlayerInfo } from '@gw/shared';
import { ClientProxy } from './client-proxy';

/**
 * 游戏房间抽象基类
 * 类似 Colyseus 的 Room 设计
 */
export abstract class GameRoom {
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

    await this.onDispose();
  }
}

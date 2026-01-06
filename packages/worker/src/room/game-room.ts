import { RoomStatus, PlayerInfo, RoomSnapshot, AuthContext, ServerError, MessageType } from '@roomkit/core';
import { ClientProxy } from './client-proxy';
import type { Patch, EncodedState } from '@roomkit/state';

/**
 * 状态编码配置
 * 参考 Colyseus 设计：使用二进制编码而非 JSON 切片
 */
export interface StateEncodingOptions {
  /** 是否使用二进制编码（默认 true，使用 @roomkit/state 的 encode 方法） */
  useBinaryEncoding: boolean;
  /** 是否压缩大状态（默认 true） */
  compressLargeState: boolean;
  /** 触发压缩的阈值字节数（默认 4KB） */
  compressionThreshold: number;
}

const DEFAULT_ENCODING_OPTIONS: StateEncodingOptions = {
  useBinaryEncoding: true,
  compressLargeState: true,
  compressionThreshold: 4 * 1024, // 4KB
};

// 导出认证相关类型供子类使用
export { AuthContext, ServerError } from '@roomkit/core';

/**
 * 游戏房间抽象基类
 * 类似 Colyseus 的 Room 设计
 * 支持 @roomkit/state 状态同步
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
  public state: T | null = null;
  private stateSyncInterval: NodeJS.Timeout | null = null;
  private stateSyncRate = 50; // 默认50ms
  
  // 状态编码配置（参考 Colyseus 设计）
  protected stateEncodingOptions: StateEncodingOptions = { ...DEFAULT_ENCODING_OPTIONS };
  
  // 持久化相关
  private stateVersion = 0; // 状态版本号
  public persistenceCallback?: (event: any) => void; // 持久化事件回调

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

  // ============ 静态鉴权（Colyseus 风格，推荐） ============

  /**
   * 静态认证方法（推荐）
   * 
   * 在创建房间实例前验证用户身份，适合需要在加入前验证 token 的场景。
   * 
   * @param token - 客户端传入的认证 token
   * @param options - 加入房间的选项
   * @param context - 认证上下文，包含 IP、headers 等信息
   * @returns 返回用户数据（truthy）允许加入，返回 falsy 或抛出错误拒绝加入
   * 
   * @example
   * ```typescript
   * static async onAuth(token: string, options: any, context: AuthContext) {
   *   // 验证 JWT
   *   const user = await JWT.verify(token);
   *   if (!user) throw new ServerError('INVALID_TOKEN', 'Token 无效');
   *   
   *   // 验证房间密码
   *   if (options.password !== 'secret') {
   *     throw new ServerError('WRONG_PASSWORD', '密码错误');
   *   }
   *   
   *   // 返回用户数据，会附加到 client.auth
   *   return { userId: user.id, username: user.name };
   * }
   * ```
   */
  static async onAuth(
    token: string,
    options: Record<string, unknown>,
    context: AuthContext
  ): Promise<unknown> {
    // 默认实现：信任 Gateway 层的认证
    return true;
  }

  // ============ 生命周期钩子 ============

  /**
   * 房间创建时调用（可选，提供默认空实现）
   */
  async onCreate(options: Record<string, unknown>): Promise<void> {
    // 默认空实现，子类可选择是否覆盖
  }

  /**
   * 实例鉴权方法（需要访问房间状态时使用）
   * 
   * 如果同时定义了 static onAuth 和实例 onAuth，两者都会被调用。
   * static onAuth 先执行，通过后再执行实例 onAuth。
   * 
   * @param client - 客户端代理，包含 userId、auth 等信息
   * @param options - 加入房间的选项
   * @param context - 认证上下文
   * @returns true 允许加入，false 或抛出错误拒绝加入
   * 
   * @example
   * ```typescript
   * async onAuth(client, options, context) {
   *   // 检查是否在黑名单
   *   if (this.blacklist.has(client.userId)) {
   *     await client.send(MessageType.ERROR, { 
   *       code: 'BANNED', 
   *       message: '你已被封禁' 
   *     });
   *     return false;
   *   }
   *   
   *   // 检查房间密码
   *   if (this.config.password && options.password !== this.config.password) {
   *     throw new ServerError('WRONG_PASSWORD', '密码错误');
   *   }
   *   
   *   return true;
   * }
   * ```
   */
  async onAuth(
    client: ClientProxy,
    options: Record<string, unknown>,
    context?: AuthContext
  ): Promise<boolean> {
    return true;
  }

  /**
   * 玩家加入后调用（可选，提供默认空实现）
   * 
   * @param client - 客户端代理
   * @param options - 加入房间的选项
   * @param auth - 来自 static onAuth 的返回值（如果定义了 static onAuth）
   */
  async onJoin(
    client: ClientProxy,
    options: Record<string, unknown>,
    auth?: unknown
  ): Promise<void> {
    // 默认空实现，子类可选择是否覆盖
  }

  /**
   * 玩家离开时调用（可选，提供默认空实现）
   */
  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    // 默认空实现，子类可选择是否覆盖
  }

  /**
   * 收到玩家消息时调用（可选，提供默认空实现）
   * @param client - 客户端代理
   * @param msgType - 消息类型（字符串）
   * @param payload - 消息载荷
   */
  async onMessage(client: ClientProxy, msgType: string, payload: unknown): Promise<void> {
    // 默认空实现，子类可选择是否覆盖
  }

  /**
   * 房间销毁前调用（可选，提供默认空实现）
   */
  async onDispose(): Promise<void> {
    // 默认空实现，子类可选择是否覆盖
  }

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
  async broadcast(msgType: string, payload: unknown, excludeUserId?: string): Promise<void> {
    for (const [userId, client] of this.players) {
      if (excludeUserId && userId === excludeUserId) continue;
      await client.send(msgType, payload);
    }
  }
  
  /**
   * 发送消息给特定玩家
   */
  async send(userId: string, msgType: string, payload: unknown): Promise<void> {
    const client = this.players.get(userId);
    if (client) {
      await client.send(msgType, payload);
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
      await this.broadcast(MessageType.MSG_STATE_DELTA, {
        patches,
      });
      
      // 清除已发送的变化
      if (typeof stateObj.clearChanges === 'function') {
        stateObj.clearChanges();
      }
    }
  }
  
  /**
   * 设置状态编码配置
   */
  setStateEncodingOptions(options: Partial<StateEncodingOptions>): void {
    this.stateEncodingOptions = { ...this.stateEncodingOptions, ...options };
  }
  
  /**
   * 发送完整状态给特定玩家
   * 
   * 参考 Colyseus 设计：
   * 1. 优先使用二进制编码（@roomkit/state 的 encode 方法）
   * 2. 如果状态实现了 encode(true)，使用二进制格式
   * 3. 否则回退到 JSON 格式
   */
  async sendFullState(userId: string): Promise<void> {
    if (!this.state) return;
    
    const client = this.players.get(userId);
    if (!client) return;
    
    const stateObj = this.state as any;
    
    // 优先使用二进制编码（如果状态支持）
    if (this.stateEncodingOptions.useBinaryEncoding && typeof stateObj.encode === 'function') {
      try {
        // 使用 @roomkit/state 的 encode(true) 获取二进制完整状态
        const encoded: EncodedState = stateObj.encode(true, {
          compressionOptions: {
            forceCompress: this.stateEncodingOptions.compressLargeState,
            compressionThreshold: this.stateEncodingOptions.compressionThreshold,
          }
        });
        
        // 发送二进制编码的状态
        await client.send(MessageType.MSG_STATE_FULL, {
          binary: true,
          data: Array.from(encoded.data), // Uint8Array 转为普通数组以便序列化
          compressed: encoded.compressed,
          originalSize: encoded.originalSize,
        });
        return;
      } catch (e) {
        // 二进制编码失败，回退到 JSON
        console.warn(`[GameRoom] Binary encoding failed, falling back to JSON:`, e);
      }
    }
    
    // 回退：使用 JSON 格式
    let stateData: any;
    if (typeof stateObj.toJSON === 'function') {
      stateData = stateObj.toJSON();
    } else {
      stateData = this.state;
    }
    
    await client.send(MessageType.MSG_STATE_FULL, {
      binary: false,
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

  // ============ 持久化辅助方法 ============

  /**
   * 获取当前状态（供持久化使用）
   */
  getState(): any {
    return {
      version: this.stateVersion,
      status: this.status,
      playerCount: this.playerCount,
      state: this.state,
      createdAt: this.createdAt,
    };
  }

  /**
   * 记录状态变更事件（供子类使用）
   */
  protected recordStateChange(type: string, data: any): void {
    this.stateVersion++;
    
    if (this.persistenceCallback) {
      this.persistenceCallback({
        type,
        version: this.stateVersion,
        data,
        timestamp: Date.now(),
      });
    }
  }
}

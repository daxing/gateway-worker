import { GameRoom, ClientProxy } from '@roomkit/worker';
import { State, Field, MapField, ArrayField } from '@roomkit/state';

/**
 * BattleRoom with @roomkit/state - 使用二进制状态同步的战斗房间
 *
 * 展示 @roomkit/state 的核心特性：
 * 1. ✅ 使用装饰器定义状态结构
 * 2. ✅ 自动追踪状态变化
 * 3. ✅ 二进制序列化（比 JSON 节省 70%+ 带宽）
 * 4. ✅ 增量更新（只发送改变的字段）
 * 
 * 注意：VSCode 可能显示 GameRoom 基类属性的类型错误，但运行时完全正常。
 */

/**
 * 玩家类 - 使用 @Field 装饰器定义可序列化字段
 */
export class Player {
  @Field('string') id: string = '';
  @Field('string') name: string = '';
  @Field('number') x: number = 0;
  @Field('number') y: number = 0;
  @Field('number') score: number = 0;
  @Field('boolean') isReady: boolean = false;
}

/**
 * 游戏状态类 - 继承 State 基类，使用装饰器定义字段
 */
export class GameRoomState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @Field('number') round: number = 1;
  @Field('string') status: string = 'waiting';
  @ArrayField('string') winners: string[] = [];
  @Field('number') startTime: number = 0;
}

/**
 * 战斗房间示例 - 使用 @roomkit/state 进行二进制状态同步
 * 
 * 特点：
 * - ✅ 复杂的游戏逻辑（移动、攻击、准备系统）
 * - ✅ 游戏循环（模拟高频更新）
 * - ✅ 展示如何管理多玩家状态
 * - ✅ 二进制编码节省 70%+ 带宽
 * - ✅ 增量更新只发送变化的字段
 */
export class BattleRoom extends GameRoom<GameRoomState> {
  private updateInterval?: NodeJS.Timeout;

  /**
   * 房间创建时调用
   */
  async onCreate(options: Record<string, unknown>): Promise<void> {
    console.log(`[BattleRoom ${this.roomId}] Creating room with options:`, options);
    
    // 创建状态实例
    this.state = new GameRoomState();
    this.state.startTime = Date.now();
    
    // ⚠️ 重要：必须调用 startTracking() 开始追踪状态变化
    this.state.startTracking();
    
    console.log(`[BattleRoom ${this.roomId}] Room created with binary state sync`);
  }

  /**
   * 用户加入房间
   */
  async onJoin(client: ClientProxy, options?: Record<string, unknown>): Promise<void> {
    console.log(`[BattleRoom ${this.roomId}] User ${client.userId} joined`);
    
    if (this.state) {
      // 创建新玩家实例
      const player = new Player();
      player.id = client.userId;
      player.name = (options?.name as string) || `Player-${client.userId.slice(0, 6)}`;
      player.x = Math.floor(Math.random() * 1000);
      player.y = Math.floor(Math.random() * 1000);
      player.score = 0;
      player.isReady = false;
      
      // 添加到状态 - 变化会被自动追踪
      this.state.players.set(client.userId, player);
      
      // 通知玩家初始化完成
      await client.send('playerJoined', {
        playerId: client.userId,
        totalPlayers: this.state.players.size,
      });
      
      console.log(`[BattleRoom ${this.roomId}] Player ${player.name} added, total: ${this.state.players.size}`);
      
      // 如果有 2 个玩家且都准备好了，开始游戏
      if (this.state.players.size >= 2 && this.state.status === 'waiting') {
        this.checkStartGame();
      }
    }
  }

  /**
   * 用户离开房间
   */
  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    console.log(`[BattleRoom ${this.roomId}] User ${client.userId} left, reason: ${reason}`);
    
    if (this.state) {
      // 从状态中移除玩家
      this.state.players.delete(client.userId);
      
      // 如果房间空了，停止游戏循环
      if (this.state.players.size === 0) {
        this.stopGameLoop();
      }
    }
    
    // 广播玩家离开消息
    await this.broadcast('playerLeft', { 
      playerId: client.userId,
      remainingPlayers: this.state?.players.size || 0,
    });
  }

  /**
   * 处理用户消息
   */
  async onMessage(client: ClientProxy, msgType: string, payload: unknown): Promise<void> {
    console.log(`[BattleRoom ${this.roomId}] Message from ${client.userId}:`, msgType);
    
    switch (msgType) {
      case 'move':
        await this.handleMove(client.userId, payload as { x: number; y: number });
        break;
        
      case 'ready':
        await this.handleReady(client.userId);
        break;
        
      case 'attack':
        await this.handleAttack(client.userId, payload as { targetId: string });
        break;
        
      default:
        console.warn(`[BattleRoom ${this.roomId}] Unknown message type: ${msgType}`);
    }
  }

  /**
   * 房间销毁时调用
   */
  async onDispose(): Promise<void> {
    console.log(`[BattleRoom ${this.roomId}] Disposing room`);
    this.stopGameLoop();
  }

  /**
   * 处理玩家移动
   */
  private async handleMove(userId: string, data: { x: number; y: number }): Promise<void> {
    if (!this.state) return;
    
    const player = this.state.players.get(userId);
    if (player) {
      // 直接修改状态
      player.x = Math.max(0, Math.min(1000, data.x));
      player.y = Math.max(0, Math.min(1000, data.y));
      
      console.log(`[BattleRoom ${this.roomId}] Player ${userId} moved to (${player.x}, ${player.y})`);
    }
  }

  /**
   * 处理玩家准备
   */
  private async handleReady(userId: string): Promise<void> {
    if (!this.state) return;
    
    const player = this.state.players.get(userId);
    if (player) {
      player.isReady = true;
      console.log(`[BattleRoom ${this.roomId}] Player ${userId} is ready`);
      
      await this.broadcast('playerReady', { playerId: userId });
      
      // 检查是否可以开始游戏
      this.checkStartGame();
    }
  }

  /**
   * 处理攻击
   */
  private async handleAttack(userId: string, data: { targetId: string }): Promise<void> {
    if (!this.state || this.state.status !== 'playing') return;
    
    const attacker = this.state.players.get(userId);
    const target = this.state.players.get(data.targetId);
    
    if (attacker && target) {
      // 计算距离
      const dx = target.x - attacker.x;
      const dy = target.y - attacker.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      
      // 如果距离足够近，造成伤害
      if (distance < 100) {
        attacker.score += 10;
        console.log(`[BattleRoom ${this.roomId}] Player ${userId} attacked ${data.targetId}`);
        
        await this.broadcast('attack', {
          attackerId: userId,
          targetId: data.targetId,
          success: true,
          newScore: attacker.score,
        });
      }
    }
  }

  /**
   * 检查是否可以开始游戏
   */
  private checkStartGame(): void {
    if (!this.state || this.state.status !== 'waiting') return;
    
    // 检查是否所有玩家都准备好了
    const allReady = Array.from(this.state.players.values()).every(p => p.isReady);
    
    if (allReady && this.state.players.size >= 2) {
      this.startGame();
    }
  }

  /**
   * 开始游戏
   */
  private startGame(): void {
    if (!this.state) return;
    
    this.state.status = 'playing';
    this.state.startTime = Date.now();
    
    console.log(`[BattleRoom ${this.roomId}] Game started!`);
    
    this.broadcast('gameStarted', {
      round: this.state.round,
      playerCount: this.state.players.size,
    });
    
    // 启动游戏循环
    this.startGameLoop();
  }

  /**
   * 启动游戏循环
   */
  private startGameLoop(): void {
    // 每 100ms 更新一次游戏状态（模拟高频更新场景）
    this.updateInterval = setInterval(() => {
      if (!this.state || this.state.status !== 'playing') {
        return;
      }
      
      // 模拟 AI 玩家随机移动（展示高频状态更新）
      this.state.players.forEach((player) => {
        player.x += Math.random() * 10 - 5;
        player.y += Math.random() * 10 - 5;
        
        // 边界检查
        player.x = Math.max(0, Math.min(1000, player.x));
        player.y = Math.max(0, Math.min(1000, player.y));
      });
      
    }, 100); // 10 updates per second
    
    console.log(`[BattleRoom ${this.roomId}] Game loop started (10 updates/sec)`);
  }

  /**
   * 停止游戏循环
   */
  private stopGameLoop(): void {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = undefined;
      console.log(`[BattleRoom ${this.roomId}] Game loop stopped`);
    }
  }
}

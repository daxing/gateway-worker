import { Room, ClientProxy } from '@roomkit/worker';
import { State, Field, MapField } from '@roomkit/state';

/**
 * 玩家状态类
 * 使用 @roomkit/state 装饰器定义可同步的状态
 */
class Player extends State {
  @Field('string') userId: string = '';
  @Field('string') username: string = '';
  @Field('number') score: number = 0;
  @Field('number') x: number = 0;
  @Field('number') y: number = 0;
  @Field('boolean') isReady: boolean = false;
}

/**
 * 游戏状态类
 * 使用 @roomkit/state 实现高性能二进制状态同步
 */
class GameState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @Field('string') status: 'waiting' | 'playing' | 'finished' = 'waiting';
  @Field('number') countdown: number = 0;
  @Field('number') timestamp: number = 0;
}

/**
 * StateExampleRoom - @roomkit/state 使用示例
 * 
 * 演示如何使用 @roomkit/state 实现高性能二进制状态同步：
 * - 比 JSON 节省 70%+ 带宽
 * - 增量更新，只同步变化的字段
 * - 类型安全的状态定义
 * - 适合高频更新场景（MMO、实时对战等）
 */
export class StateExampleRoom extends Room<GameState> {
  async onCreate(options: Record<string, unknown>): Promise<void> {
    // 初始化状态
    this.state = new GameState();
    this.state.status = 'waiting';
    this.state.timestamp = Date.now();

    // 启动状态追踪（自动收集变化）
    this.state.startTracking();

    console.log('StateExampleRoom created with binary state sync');
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    const username = (options.username as string) || `Player${this.state.players.size + 1}`;

    // 创建玩家状态
    const player = new Player();
    player.userId = client.userId;
    player.username = username;
    player.score = 0;
    player.x = Math.random() * 100;
    player.y = Math.random() * 100;
    player.isReady = false;

    // 添加到状态中（会自动同步到所有客户端）
    this.state.players.set(client.userId, player);

    console.log(`${username} joined, total players: ${this.state.players.size}`);

    // 当有2个玩家准备好时开始游戏
    this.checkGameStart();
  }

  async onMessage(client: ClientProxy, type: string, payload: unknown): Promise<void> {
    const player = this.state.players.get(client.userId);
    if (!player) return;

    switch (type) {
      case 'move':
        // 移动玩家位置
        const { x, y } = payload as { x: number; y: number };
        player.x = x;
        player.y = y;
        // 状态会自动同步，无需手动 broadcast
        break;

      case 'ready':
        // 玩家准备
        player.isReady = true;
        this.checkGameStart();
        break;

      case 'add-score':
        // 增加分数
        player.score += 1;
        break;

      default:
        console.log(`Unknown message type: ${type}`);
    }
  }

  async onLeave(client: ClientProxy, consented: boolean): Promise<void> {
    const player = this.state.players.get(client.userId);
    if (player) {
      console.log(`${player.username} left the game`);
      // 移除玩家（会自动同步到客户端）
      this.state.players.delete(client.userId);
    }

    // 如果玩家太少，重置游戏
    if (this.state.players.size < 2 && this.state.status === 'playing') {
      this.state.status = 'waiting';
      this.state.players.forEach(p => p.isReady = false);
    }
  }

  private checkGameStart(): void {
    if (this.state.status === 'waiting' && this.state.players.size >= 2) {
      const allReady = Array.from(this.state.players.values()).every(p => p.isReady);
      if (allReady) {
        this.startGame();
      }
    }
  }

  private startGame(): void {
    this.state.status = 'playing';
    this.state.countdown = 60; // 60秒倒计时

    console.log('Game started!');

    // 启动倒计时
    const interval = setInterval(() => {
      if (this.state.countdown > 0) {
        this.state.countdown--;
        this.state.timestamp = Date.now();
      } else {
        clearInterval(interval);
        this.endGame();
      }
    }, 1000);
  }

  private endGame(): void {
    this.state.status = 'finished';
    
    // 找出得分最高的玩家
    const players = Array.from(this.state.players.values());
    const winner = players.reduce((prev, current) => 
      current.score > prev.score ? current : prev
    );

    console.log(`Game ended! Winner: ${winner.username} with ${winner.score} points`);

    // 5秒后重置游戏
    setTimeout(() => {
      this.state.status = 'waiting';
      this.state.countdown = 0;
      this.state.players.forEach(p => {
        p.score = 0;
        p.isReady = false;
      });
    }, 5000);
  }

  async onDispose(): Promise<void> {
    console.log('StateExampleRoom disposed');
  }
}

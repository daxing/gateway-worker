import 'reflect-metadata';
import { Room, ClientProxy } from '@roomkit/worker';
import { MessageType } from '@roomkit/core';
import { State, Field, MapField } from '@roomkit/state';

class Player {
  @Field('string') id: string = '';
  @Field('string') name: string = '';
  @Field('number') x: number = 0;
  @Field('number') y: number = 0;
  @Field('number') score: number = 0;
  @Field('boolean') isReady: boolean = false;
}

class GameRoomState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @Field('number') round: number = 0;
  @Field('string') status: string = 'waiting';
  @Field('number') startTime: number = 0;
}

interface JoinOptions {
  name?: string;
}

interface MovePayload {
  x: number;
  y: number;
}

interface AttackPayload {
  targetId: string;
}

/**
 * 战斗游戏房间
 * 
 * 使用 @roomkit/state 二进制状态同步
 * - ✅ 使用装饰器 (@Field, @MapField) 定义状态
 * - ✅ 二进制编码（MessagePack）节省 70%+ 带宽
 * - ✅ 自动追踪变化并发送增量更新
 * - ✅ 高性能，适合实时游戏
 */
export class GameRoom extends Room<GameRoomState> {
  private get gameState(): GameRoomState {
    if (!this.state) throw new Error('State not initialized');
    return this.state;
  }

  async onCreate(options: Record<string, unknown>): Promise<void> {
    console.log(`[GameRoom ${this.roomId}] Creating room with options:`, options);

    // 初始化游戏状态
    this.state = new GameRoomState();
    this.state!.round = 0;
    this.state!.status = 'waiting';
    this.state!.startTime = Date.now();
    
    // 开始追踪变化
    this.state!.startTracking();
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    const joinOptions = options as JoinOptions;
    const playerName = joinOptions.name || `Player_${client.userId.slice(-4)}`;

    console.log(`[GameRoom ${this.roomId}] User ${client.userId} (${playerName}) joined`);

    // 创建玩家
    const player = new Player();
    player.id = client.userId;
    player.name = playerName;
    player.x = Math.random() * 1000;
    player.y = Math.random() * 1000;
    player.score = 0;
    player.isReady = false;

    this.state!.players.set(client.userId, player);

    // 发送完整状态给新加入的玩家（使用 @roomkit/state 编码）
    const encoded = this.state!.encode(true); // true = 完整状态
    await client.send(MessageType.MSG_STATE_FULL, {
      data: encoded.data,
      compressed: encoded.compressed,
    });

    // 通知所有人有新玩家加入
    await this.broadcast('playerJoined', {
      playerId: client.userId,
      totalPlayers: this.state!.players.size,
    });
  }

  async onMessage(
    client: ClientProxy,
    msgType: string,
    payload: Record<string, unknown>
  ): Promise<void> {
    console.log(`[GameRoom ${this.roomId}] Message from ${client.userId}: ${msgType}`, payload);

    switch (msgType) {
      case 'ready':
        await this.handleReady(client);
        break;
      case 'move':
        await this.handleMove(client, payload as unknown as MovePayload);
        break;
      case 'attack':
        await this.handleAttack(client, payload as unknown as AttackPayload);
        break;
      default:
        console.warn(`[GameRoom ${this.roomId}] Unknown message type: ${msgType}`);
    }
  }

  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    console.log(`[GameRoom ${this.roomId}] User ${client.userId} left, reason: ${reason}`);

    const player = this.state!.players.get(client.userId);
    if (player) {
      this.state!.players.delete(client.userId);
      
      // 通知其他玩家
      await this.broadcast('playerLeft', {
        playerId: client.userId,
        name: player.name,
      });

      // 广播状态更新
      await this.broadcastState();
    }

    // 如果房间空了，自动处理
    if (this.state!.players.size === 0) {
      console.log(`[GameRoom ${this.roomId}] Room is empty, disposing...`);
    }
  }

  async onDispose(): Promise<void> {
    console.log(`[GameRoom ${this.roomId}] Room disposed`);
  }

  // 处理玩家准备
  private async handleReady(client: ClientProxy): Promise<void> {
    const player = this.state!.players.get(client.userId);
    if (!player) return;

    player.isReady = true;
    console.log(`[GameRoom ${this.roomId}] Player ${player.name} is ready`);

    // 广播状态更新
    await this.broadcastState();

    // 检查是否所有人都准备好了
    const allReady = Array.from(this.state!.players.values()).every(p => p.isReady);
    if (allReady && this.state!.players.size >= 2 && this.state!.status === 'waiting') {
      await this.startGame();
    }
  }

  // 开始游戏
  private async startGame(): Promise<void> {
    this.state!.status = 'playing';
    this.state!.round = 1;
    this.state!.startTime = Date.now();

    console.log(`[GameRoom ${this.roomId}] Game started!`);

    await this.broadcast('gameStarted', {
      round: this.state!.round,
      startTime: this.state!.startTime,
    });

    await this.broadcastState();
  }

  // 处理玩家移动
  private async handleMove(client: ClientProxy, payload: MovePayload): Promise<void> {
    const player = this.state!.players.get(client.userId);
    if (!player) return;

    player.x = payload.x;
    player.y = payload.y;

    console.log(`[GameRoom ${this.roomId}] Player ${player.name} moved to (${payload.x}, ${payload.y})`);

    // 广播状态更新
    await this.broadcastState();
  }

  // 处理攻击
  private async handleAttack(client: ClientProxy, payload: AttackPayload): Promise<void> {
    const attacker = this.state!.players.get(client.userId);
    const target = this.state!.players.get(payload.targetId);

    if (!attacker || !target) {
      console.warn(`[GameRoom ${this.roomId}] Invalid attack: attacker or target not found`);
      return;
    }

    // 计算是否命中（基于距离）
    const dx = attacker.x - target.x;
    const dy = attacker.y - target.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const success = distance < 100; // 距离小于100才能命中

    if (success) {
      attacker.score += 10;
      console.log(`[GameRoom ${this.roomId}] ${attacker.name} attacked ${target.name} successfully! New score: ${attacker.score}`);
    } else {
      console.log(`[GameRoom ${this.roomId}] ${attacker.name} missed ${target.name} (distance: ${distance.toFixed(0)})`);
    }

    // 广播攻击事件
    await this.broadcast('attack', {
      attackerId: client.userId,
      targetId: payload.targetId,
      success,
      newScore: attacker.score,
    });

    // 广播状态更新
    await this.broadcastState();
  }

  // 广播状态给所有玩家（增量更新）
  private async broadcastState(): Promise<void> {
    // 使用 @roomkit/state 的增量编码
    const encoded = this.state!.encode(false); // false = 只编码变化
    
    if (encoded.data.length > 0) {
      await this.broadcast(MessageType.MSG_STATE_FULL, {
        data: encoded.data,
        compressed: encoded.compressed,
      });
      
      // 清除已发送的变化
      this.state!.clearChanges();
    }
  }
}

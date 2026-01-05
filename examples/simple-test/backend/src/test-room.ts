/**
 * TestRoom - 框架验证测试房间
 * 
 * 设计目标：
 * 1. 最简化实现 - 只包含必要的业务逻辑
 * 2. 可观察 - 所有操作都有日志输出
 * 3. 覆盖核心功能 - 消息收发、状态同步、玩家管理
 */

import { GameRoom, ClientProxy } from '@roomkit/worker';
import { MessageType } from '@roomkit/core';
import {
  TestMessageType,
  TestRoomState,
  TestPlayer,
  TestMessage,
  PingPayload,
  PongPayload,
  CounterPayload,
  SetNamePayload,
  BroadcastPayload,
} from './types.js';

// 日志前缀带颜色
const log = (tag: string, msg: string, ...args: any[]) => {
  const time = new Date().toISOString().slice(11, 23);
  console.log(`[${time}] [${tag}] ${msg}`, ...args);
};

/**
 * 测试房间实现
 * 
 * 功能：
 * - 计数器：可增减的共享计数器
 * - 玩家列表：实时同步的玩家列表
 * - 消息广播：玩家间消息传递
 * - Ping/Pong：延迟测试
 */
export class TestRoom extends GameRoom<TestRoomState> {
  protected state: TestRoomState;
  private messageIdCounter = 0;

  constructor(
    roomId: string,
    gameType: string,
    maxPlayers: number,
    config: Record<string, unknown>
  ) {
    super(roomId, gameType, maxPlayers, config);
    
    // 初始化状态
    this.state = {
      counter: 0,
      roomName: config.roomName as string || `Room-${roomId.slice(-6)}`,
      players: [],
      lastUpdated: Date.now(),
      messages: [],
    };
  }

  /**
   * 房间创建时调用
   */
  async onCreate(options: Record<string, unknown>): Promise<void> {
    log('TestRoom', `🎮 Room created: ${this.roomId}`);
    log('TestRoom', `   Options: ${JSON.stringify(options)}`);
    
    // 可配置的初始值
    if (typeof options.initialCounter === 'number') {
      this.state.counter = options.initialCounter;
    }
    if (typeof options.roomName === 'string') {
      this.state.roomName = options.roomName;
    }
  }

  /**
   * 玩家加入时调用
   */
  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    const playerName = options.name as string || `Player-${client.userId.slice(-4)}`;
    
    log('TestRoom', `👤 Player joined: ${playerName} (${client.userId})`);
    
    // 添加玩家到状态
    const player: TestPlayer = {
      userId: client.userId,
      name: playerName,
      joinedAt: Date.now(),
      score: 0,
    };
    this.state.players.push(player);
    this.state.lastUpdated = Date.now();
    
    // 发送完整状态给新玩家
    await client.send(MessageType.STATE_FULL, {
      state: this.state,
    });
    
    // 广播玩家加入通知给其他玩家
    await this.broadcast(MessageType.PLAYER_JOIN, {
      player,
    }, client.userId);
    
    log('TestRoom', `   Current players: ${this.state.players.length}`);
  }

  /**
   * 玩家离开时调用
   */
  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    const playerIndex = this.state.players.findIndex(p => p.userId === client.userId);
    
    if (playerIndex !== -1) {
      const player = this.state.players[playerIndex];
      log('TestRoom', `👋 Player left: ${player.name} (${reason})`);
      
      this.state.players.splice(playerIndex, 1);
      this.state.lastUpdated = Date.now();
      
      // 广播玩家离开通知
      await this.broadcast(MessageType.PLAYER_LEAVE, {
        userId: client.userId,
        name: player.name,
        reason,
      });
    }
    
    log('TestRoom', `   Remaining players: ${this.state.players.length}`);
  }

  /**
   * 收到消息时调用
   * @param client 客户端代理
   * @param msgType 消息类型（字符串格式）
   * @param payload 消息负载
   */
  async onMessage(client: ClientProxy, msgType: string, payload: unknown): Promise<void> {
    const player = this.state.players.find(p => p.userId === client.userId);
    const playerName = player?.name || client.userId;
    
    log('TestRoom', `📨 Message from ${playerName}: ${msgType}`);
    
    switch (msgType) {
      case TestMessageType.PING:
        await this.handlePing(client, payload as PingPayload);
        break;
        
      case TestMessageType.COUNTER_INC:
        await this.handleCounterChange(client, 1, payload as CounterPayload);
        break;
        
      case TestMessageType.COUNTER_DEC:
        await this.handleCounterChange(client, -1, payload as CounterPayload);
        break;
        
      case TestMessageType.SET_NAME:
        await this.handleSetName(client, payload as SetNamePayload);
        break;
        
      case TestMessageType.BROADCAST_MSG:
        await this.handleBroadcastMsg(client, payload as BroadcastPayload);
        break;
        
      default:
        log('TestRoom', `   ⚠️ Unknown message type: ${msgType}`);
    }
  }

  /**
   * 房间销毁时调用
   */
  async onDispose(): Promise<void> {
    log('TestRoom', `🗑️ Room disposed: ${this.roomId}`);
    log('TestRoom', `   Final state: counter=${this.state.counter}, players=${this.state.players.length}`);
  }

  // ============ 消息处理器 ============

  /**
   * 处理Ping消息
   */
  private async handlePing(client: ClientProxy, payload: PingPayload): Promise<void> {
    const pong: PongPayload = {
      clientTimestamp: payload.timestamp,
      serverTimestamp: Date.now(),
    };
    await client.send(TestMessageType.PONG, pong);
    log('TestRoom', `   ↩️ Pong sent`);
  }

  /**
   * 处理计数器变化
   */
  private async handleCounterChange(
    client: ClientProxy, 
    direction: 1 | -1, 
    payload: CounterPayload
  ): Promise<void> {
    const amount = payload.amount || 1;
    const change = direction * amount;
    
    this.state.counter += change;
    this.state.lastUpdated = Date.now();
    
    // 更新玩家分数
    const player = this.state.players.find(p => p.userId === client.userId);
    if (player) {
      player.score += Math.abs(change);
    }
    
    log('TestRoom', `   📊 Counter: ${this.state.counter - change} → ${this.state.counter}`);
    
    // 广播状态变化
    await this.broadcast(TestMessageType.COUNTER_CHANGED, {
      counter: this.state.counter,
      changedBy: client.userId,
      change,
    });
  }

  /**
   * 处理设置名称
   */
  private async handleSetName(client: ClientProxy, payload: SetNamePayload): Promise<void> {
    const player = this.state.players.find(p => p.userId === client.userId);
    
    if (player && payload.name) {
      const oldName = player.name;
      player.name = payload.name;
      this.state.lastUpdated = Date.now();
      
      log('TestRoom', `   ✏️ Name changed: ${oldName} → ${payload.name}`);
      
      // 广播名称变化
      await this.broadcast(TestMessageType.NAME_CHANGED, {
        userId: client.userId,
        oldName,
        newName: payload.name,
      });
    }
  }

  /**
   * 处理广播消息
   */
  private async handleBroadcastMsg(client: ClientProxy, payload: BroadcastPayload): Promise<void> {
    const player = this.state.players.find(p => p.userId === client.userId);
    
    if (player && payload.content) {
      const message: TestMessage = {
        id: ++this.messageIdCounter,
        userId: client.userId,
        content: payload.content,
        timestamp: Date.now(),
      };
      
      // 保留最近10条消息
      this.state.messages.push(message);
      if (this.state.messages.length > 10) {
        this.state.messages.shift();
      }
      this.state.lastUpdated = Date.now();
      
      log('TestRoom', `   💬 Message: "${payload.content}" from ${player.name}`);
      
      // 广播消息
      await this.broadcast(TestMessageType.USER_MESSAGE, {
        ...message,
        playerName: player.name,
      });
    }
  }
}

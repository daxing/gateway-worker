/**
 * Room - 房间抽象类
 * 类似 Colyseus 的 Room API
 */

import { MessageType } from '@roomkit/core';
import type { Client } from './Client.js';

export interface RoomOptions {
  [key: string]: unknown;
}

export type RoomEventMap<State = unknown> = {
  'stateChange': (state: State) => void;
  'join': () => void;
  'leave': (code: number) => void;
  'error': (code: number, message: string) => void;
  'message': (type: number, message: unknown) => void;
};

/**
 * Room 类 - 代表一个游戏房间
 *
 * @template State - 房间状态类型
 *
 * @example
 * ```typescript
 * // 定义你的状态类型
 * interface MyGameState {
 *   players: { id: string; score: number }[];
 *   status: 'waiting' | 'playing' | 'finished';
 * }
 *
 * // 创建房间时指定类型
 * const room = await client.joinOrCreate<MyGameState>('game_type', {
 *   maxPlayers: 4
 * });
 *
 * // 监听状态变化 - state 会被推断为 MyGameState
 * room.onStateChange((state) => {
 *   console.log('State updated:', state.players, state.status);
 * });
 *
 * // 监听自定义消息 - 可以指定消息类型
 * interface PlayerAction {
 *   type: 'move' | 'attack';
 *   x: number;
 *   y: number;
 * }
 *
 * room.onMessage<PlayerAction>('player_action', (message) => {
 *   console.log('Player action:', message.type, message.x, message.y);
 * });
 *
 * // 发送消息
 * room.send('my_action', { type: 'move', x: 10, y: 20 });
 *
 * // 离开房间
 * await room.leave();
 * ```
 */
export class Room<State = unknown> {
  public id: string;
  public sessionId: string;
  public name: string;
  
  private _state: State | null = null;
  private client: Client;
  private eventHandlers = new Map<string, Set<Function>>();
  private messageHandlers = new Map<number | string, Set<Function>>();
  private hasJoined = false;
  
  constructor(
    client: Client,
    roomId: string,
    roomName: string,
    sessionId: string,
  ) {
    this.client = client;
    this.id = roomId;
    this.name = roomName;
    this.sessionId = sessionId;
  }
  
  /**
   * 当前房间状态
   */
  get state(): State | null {
    return this._state;
  }
  
  /**
   * 更新房间状态（内部使用）
   */
  setState(state: State): void {
    const previousState = this._state;
    this._state = state;
    
    // 触发状态变化事件
    this.triggerEvent('stateChange', state, previousState);
  }
  
  /**
   * 监听状态变化
   */
  onStateChange(callback: (state: State, previousState?: State | null) => void): () => void {
    return this.on('stateChange', callback);
  }
  
  /**
   * 监听房间加入事件
   */
  onJoin(callback: () => void): () => void {
    return this.on('join', callback);
  }
  
  /**
   * 监听房间离开事件
   */
  onLeave(callback: (code: number) => void): () => void {
    return this.on('leave', callback);
  }
  
  /**
   * 监听错误事件
   */
  onError(callback: (code: number, message: string) => void): () => void {
    return this.on('error', callback);
  }
  
  /**
   * 监听二进制状态数据
   * 当服务端使用 @roomkit/state 的二进制编码时触发
   * 
   * @example
   * ```typescript
   * room.onBinaryState((data) => {
   *   // 使用你的 State 类解码
   *   const state = MyGameState.decode(data.data);
   *   room.setState(state);
   * });
   * ```
   */
  onBinaryState(callback: (data: { 
    data: Uint8Array; 
    compressed: boolean; 
    originalSize: number; 
  }) => void): () => void {
    return this.on('binaryState', callback);
  }
  
  /**
   * 监听自定义消息
   * @template T - 消息数据类型
   * @param type 消息类型（字符串或数字）
   * @param callback 回调函数，接收类型化的消息数据
   *
   * @example
   * ```typescript
   * // 定义消息类型
   * interface ChatMessage {
   *   userId: string;
   *   content: string;
   *   timestamp: number;
   * }
   *
   * // 使用类型参数获得类型推断
   * room.onMessage<ChatMessage>('chat', (message) => {
   *   console.log(`${message.userId}: ${message.content}`);
   * });
   *
   * // 不指定类型时，message 为 unknown，需要手动断言或检查
   * room.onMessage('event', (message) => {
   *   if (typeof message === 'object' && message !== null) {
   *     // 类型守卫或断言
   *   }
   * });
   * ```
   */
  onMessage<T = unknown>(type: number | string, callback: (message: T) => void): () => void {
    let handlers = this.messageHandlers.get(type);
    if (!handlers) {
      handlers = new Set();
      this.messageHandlers.set(type, handlers);
    }
    handlers.add(callback);
    
    return () => {
      handlers?.delete(callback);
    };
  }
  
  /**
   * 移除消息监听器
   */
  removeMessageListener(type: number | string, callback?: Function): void {
    if (callback) {
      this.messageHandlers.get(type)?.delete(callback);
    } else {
      this.messageHandlers.delete(type);
    }
  }
  
  /**
   * 发送消息到房间
   * @param type 消息类型（字符串或数字）
   * @param message 消息内容
   */
  send(type: number | string, message: any = {}): void {
    // 直接发送，Client.send 现在支持字符串和数字类型
    this.client.send(type, message, this.id);
  }
  
  /**
   * 发送请求并等待响应
   * @template T - 响应数据类型
   * @param type 消息类型（字符串或数字）
   * @param message 消息内容
   *
   * @example
   * ```typescript
   * interface GameInfo {
   *   gameId: string;
   *   players: string[];
   * }
   *
   * const info = await room.request<GameInfo>('getGameInfo');
   * console.log(info.gameId, info.players);
   * ```
   */
  async request<T = unknown>(type: number | string, message?: any): Promise<T> {
    // 直接发送，Client.request 现在支持字符串和数字类型
    return this.client.request<T>(type, message, this.id);
  }
  
  /**
   * 离开房间
   */
  async leave(consented: boolean = true): Promise<void> {
    if (!this.hasJoined) return;
    
    try {
      await this.client.request(MessageType.MSG_ROOM_LEAVE, { 
        roomId: this.id 
      });
      this.hasJoined = false;
      this.triggerEvent('leave', consented ? 1000 : 4000);
    } catch (error) {
      this.triggerEvent('error', 4000, (error as Error).message);
      throw error;
    } finally {
      this.dispose();
      // 从Client的房间列表中移除
      this.client.removeRoom(this.id);
    }
  }
  
  /**
   * 移除所有监听器
   */
  removeAllListeners(): void {
    this.eventHandlers.clear();
    this.messageHandlers.clear();
  }
  
  /**
   * 清理资源（内部使用）
   */
  dispose(): void {
    this.removeAllListeners();
    this._state = null;
    this.hasJoined = false;
  }
  
  /**
   * 处理接收到的消息（内部使用）
   * 支持 msgType（字符串）和 msgId（数字）双格式
   */
  handleMessage(msgType: string | undefined, msgId: number | undefined, payload: any): void {
    // 使用 msgType 优先，然后回退到 msgId
    const isStateFull = msgType === MessageType.MSG_STATE_FULL;
    const isStateDelta = msgType === MessageType.MSG_STATE_DELTA;
    const isPlayerJoined = msgType === MessageType.MSG_PLAYER_JOINED;
    const isPlayerLeft = msgType === MessageType.MSG_PLAYER_LEFT;
    const isRoomClosing = msgType === MessageType.MSG_ROOM_CLOSING;
    const isError = msgType === MessageType.MSG_ERROR;
    
    // 特殊消息处理
    if (isStateFull) {
      // 支持二进制编码和 JSON 两种格式
      if (payload.binary && payload.data) {
        // 二进制编码格式（来自 @roomkit/state encode）
        this.triggerEvent('binaryState', {
          data: new Uint8Array(payload.data),
          compressed: payload.compressed,
          originalSize: payload.originalSize,
        });
        // 同时设置一个占位状态，实际解码由业务层处理
        if (!this.hasJoined) {
          this.hasJoined = true;
          this.triggerEvent('join');
        }
      } else {
        // JSON 格式（向后兼容）
        this.setState(payload.state || payload);
        if (!this.hasJoined) {
          this.hasJoined = true;
          this.triggerEvent('join');
        }
      }
      return;
    }
    
    if (isStateDelta) {
      // 增量更新（可选实现）
      this.applyStateDelta(payload.delta || payload);
      return;
    }
    
    if (isPlayerJoined || isPlayerLeft) {
      // 触发通用消息事件
      this.triggerMessage(msgType || msgId!, payload);
      return;
    }
    
    if (isRoomClosing) {
      // 房间关闭
      this.hasJoined = false;
      this.triggerEvent('leave', 4000);
      this.triggerMessage(msgType || msgId!, payload);
      this.dispose();
      return;
    }
    
    if (isError) {
      // 错误消息
      this.triggerEvent('error', payload.code || 5000, payload.message || 'Unknown error');
      return;
    }
    
    // 自定义游戏消息
    this.triggerMessage(msgType || msgId!, payload);
  }
  
  /**
   * 通用事件监听
   */
  private on(event: string, callback: Function): () => void {
    let handlers = this.eventHandlers.get(event);
    if (!handlers) {
      handlers = new Set();
      this.eventHandlers.set(event, handlers);
    }
    handlers.add(callback);
    
    return () => {
      handlers?.delete(callback);
    };
  }
  
  /**
   * 触发事件
   */
  private triggerEvent(event: string, ...args: any[]): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.forEach(handler => {
        try {
          handler(...args);
        } catch (e) {
          console.error(`[Room] Error in ${event} handler:`, e);
        }
      });
    }
  }
  
  /**
   * 触发消息事件
   */
  /**
   * 触发消息事件
   * @param type 消息类型（字符串或数字）
   */
  private triggerMessage(type: number | string, payload: any): void {
    // 按类型查找处理器
    const handlers = this.messageHandlers.get(type);
    if (handlers) {
      handlers.forEach(handler => {
        try {
          handler(payload);
        } catch (e) {
          console.error(`[Room] Error in message handler:`, e);
        }
      });
    }
    
    // 通用消息事件
    this.triggerEvent('message', type, payload);
  }
  
  /**
   * 应用状态增量更新
   */
  private applyStateDelta(delta: any): void {
    if (!this._state) return;
    
    // 如果delta包含 patches 数组（JSON Patch 格式）
    if (delta.patches && Array.isArray(delta.patches)) {
      this.applyPatches(delta.patches);
      return;
    }
    
    // 否则使用简单的深度合并策略
    this._state = this.deepMerge(this._state, delta);
    this.triggerEvent('stateChange', this._state);
  }
  
  /**
   * 应用 JSON Patch 操作
   */
  private applyPatches(patches: Array<{op: string, path: string, value?: any}>): void {
    if (!this._state) return;
    
    for (const patch of patches) {
      const parts = patch.path.split('/').filter(p => p);
      
      if (parts.length === 0) continue;
      
      // 导航到父对象
      let current: any = this._state;
      for (let i = 0; i < parts.length - 1; i++) {
        const part = parts[i];
        if (!(part in current)) {
          current[part] = {};
        }
        current = current[part];
      }
      
      const lastPart = parts[parts.length - 1];
      
      // 应用操作
      switch (patch.op) {
        case 'add':
        case 'replace':
          if (current instanceof Map) {
            current.set(lastPart, patch.value);
          } else if (Array.isArray(current)) {
            const index = parseInt(lastPart);
            if (!isNaN(index)) {
              current[index] = patch.value;
            }
          } else {
            current[lastPart] = patch.value;
          }
          break;
          
        case 'remove':
          if (current instanceof Map) {
            current.delete(lastPart);
          } else if (Array.isArray(current)) {
            const index = parseInt(lastPart);
            if (!isNaN(index)) {
              current.splice(index, 1);
            }
          } else {
            delete current[lastPart];
          }
          break;
      }
    }
    
    this.triggerEvent('stateChange', this._state);
  }
  
  /**
   * 深度合并对象
   */
  private deepMerge(target: any, source: any): any {
    if (typeof source !== 'object' || source === null) {
      return source;
    }
    
    const result = Array.isArray(target) ? [...target] : { ...target };
    
    for (const key in source) {
      if (typeof source[key] === 'object' && source[key] !== null) {
        result[key] = this.deepMerge(result[key] || {}, source[key]);
      } else {
        result[key] = source[key];
      }
    }
    
    return result;
  }
}

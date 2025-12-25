/**
 * Room - 房间抽象类
 * 类似 Colyseus 的 Room API
 */

import { MessageId } from '@gw/core';
import type { Client } from './Client.js';

export interface RoomOptions {
  [key: string]: unknown;
}

export type RoomEventMap<State = any> = {
  'stateChange': (state: State) => void;
  'join': () => void;
  'leave': (code: number) => void;
  'error': (code: number, message: string) => void;
  'message': (type: number, message: any) => void;
};

/**
 * Room 类 - 代表一个游戏房间
 * 
 * @example
 * ```typescript
 * const room = await client.joinOrCreate<MyGameState>('game_type', {
 *   maxPlayers: 4
 * });
 * 
 * // 监听状态变化
 * room.onStateChange((state) => {
 *   console.log('State updated:', state);
 * });
 * 
 * // 监听自定义消息
 * room.onMessage('player_action', (message) => {
 *   console.log('Player action:', message);
 * });
 * 
 * // 发送消息
 * room.send('my_action', { type: 'move', x: 10, y: 20 });
 * 
 * // 离开房间
 * await room.leave();
 * ```
 */
export class Room<State = any> {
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
   * 监听自定义消息
   * @param type 消息类型（字符串或数字）
   */
  onMessage<T = any>(type: number | string, callback: (message: T) => void): () => void {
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
   * @param type 消息类型（字符串会自动转为msgId）
   * @param message 消息内容
   */
  send(type: number | string, message: any = {}): void {
    const msgId = typeof type === 'string' ? this.getMessageId(type) : type;
    // 多房间模式：消息带上 roomId
    this.client.send(msgId, message, this.id);
  }
  
  /**
   * 发送请求并等待响应
   */
  async request<T = any>(type: number | string, message: any = {}): Promise<T> {
    const msgId = typeof type === 'string' ? this.getMessageId(type) : type;
    return this.client.request<T>(msgId, message, this.id);
  }
  
  /**
   * 离开房间
   */
  async leave(consented: boolean = true): Promise<void> {
    if (!this.hasJoined) return;
    
    try {
      await this.client.request(MessageId.LEAVE_ROOM_REQ, { 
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
   */
  handleMessage(msgId: number, payload: any): void {
    // 特殊消息处理
    switch (msgId) {
      case MessageId.STATE_FULL:
        this.setState(payload.state || payload);
        if (!this.hasJoined) {
          this.hasJoined = true;
          this.triggerEvent('join');
        }
        break;
        
      case MessageId.STATE_DELTA:
        // 增量更新（可选实现）
        this.applyStateDelta(payload.delta || payload);
        break;
        
      case MessageId.PLAYER_JOINED:
      case MessageId.PLAYER_LEFT:
        // 触发通用消息事件
        this.triggerMessage(msgId, payload);
        break;
        
      case MessageId.ROOM_CLOSING:
        // 房间关闭
        this.hasJoined = false;
        this.triggerEvent('leave', 4000);
        this.triggerMessage(msgId, payload);
        this.dispose();
        break;
        
      case MessageId.ERROR:
        // 错误消息
        this.triggerEvent('error', payload.code || 5000, payload.message || 'Unknown error');
        break;
        
      default:
        // 自定义游戏消息
        this.triggerMessage(msgId, payload);
    }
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
  private triggerMessage(type: number, payload: any): void {
    // 数字类型的消息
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
  
  /**
   * 获取消息ID（字符串到数字的映射）
   */
  private getMessageId(type: string): number {
    // 可以维护一个字符串到msgId的映射
    // 这里简单使用字符串hash
    return this.hashCode(type);
  }
  
  /**
   * 字符串哈希函数
   */
  private hashCode(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash) + MessageId.USER_MESSAGE_START;
  }
}

/**
 * Client - 主客户端类
 * 类似 Colyseus 的 Client API
 */

import { MessageType } from '@roomkit/core';
import { Room, RoomOptions } from './Room.js';
import type {
  WsMessage,
  AuthResponse,
  CreateRoomResponse,
  JoinRoomResponse,
  JoinOrCreateResponse,
  RoomListResponse,
  AvailableRoom,
} from './types.js';

// WebSocket 类型兼容（支持浏览器和Node.js）
type WebSocketType = typeof WebSocket;
let WS: WebSocketType;
let wsInitPromise: Promise<void> | null = null;

// 初始化 WebSocket
async function initWS(): Promise<void> {
  if (WS) return;
  
  if (typeof WebSocket !== 'undefined') {
    // 浏览器环境
    WS = WebSocket;
  } else {
    // Node.js环境
    try {
      const wsModule = await import('ws');
      WS = wsModule.default as any;
    } catch (e) {
      throw new Error(
        '@roomkit/client requires "ws" package in Node.js environment. Install it with: npm install ws'
      );
    }
  }
}

// 确保 WS 已初始化
function ensureWS(): Promise<void> {
  if (WS) return Promise.resolve();
  if (!wsInitPromise) {
    wsInitPromise = initWS();
  }
  return wsInitPromise;
}

export interface ClientOptions {
  /** Auto-reconnect on disconnect */
  autoReconnect?: boolean;
  /** Reconnect delay in milliseconds */
  reconnectDelay?: number;
  /** Maximum reconnect attempts */
  maxReconnectAttempts?: number;
  /** Request timeout in milliseconds */
  requestTimeout?: number;
  /** Heartbeat interval in milliseconds */
  heartbeatInterval?: number;
}

export type ConnectionState = 
  | 'disconnected' 
  | 'connecting' 
  | 'connected' 
  | 'authenticated';

const DEFAULT_OPTIONS: Required<ClientOptions> = {
  autoReconnect: true,
  reconnectDelay: 1000,
  maxReconnectAttempts: 10,
  requestTimeout: 10000,
  heartbeatInterval: 20000,
};

/**
 * Client 类 - Gateway-Worker 框架的客户端
 *
 * @example
 * ```typescript
 * import { Client } from '@roomkit/client';
 *
 * // 定义你的游戏状态类型
 * interface PokerGameState {
 *   pot: number;
 *   players: Array<{
 *     id: string;
 *     chips: number;
 *     cards: string[];
 *   }>;
 *   phase: 'waiting' | 'betting' | 'showdown';
 * }
 *
 * const client = new Client('ws://localhost:27100/ws');
 *
 * // 连接并认证
 * await client.auth('my-token');
 *
 * // 加入或创建房间，指定状态类型
 * const room = await client.joinOrCreate<PokerGameState>('poker', {
 *   maxPlayers: 6
 * });
 *
 * // 监听状态变化 - state 自动推断为 PokerGameState
 * room.onStateChange((state) => {
 *   console.log('Pot:', state.pot);
 *   console.log('Phase:', state.phase);
 * });
 *
 * // 发送消息
 * room.send('player_action', { action: 'fold' });
 * ```
 */
export class Client {
  private ws: WebSocket | null = null;
  private options: Required<ClientOptions>;
  private pendingRequests = new Map<string, { 
    resolve: (value: unknown) => void; 
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  private reqCounter = 0;
  private reconnectAttempts = 0;
  private heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionToken: string | null = null; // 保存会话令牌用于重连
  
  private _state: ConnectionState = 'disconnected';
  private _userId: string | null = null;
  private _rooms = new Map<string, Room>();
  
  private stateListeners: Set<(state: ConnectionState) => void> = new Set();
  
  constructor(
    private url: string,
    options: ClientOptions = {}
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }
  
  // ============ State Getters ============
  
  get state(): ConnectionState { 
    return this._state; 
  }
  
  get userId(): string | null { 
    return this._userId; 
  }
  
  get isConnected(): boolean { 
    return this._state !== 'disconnected' && this._state !== 'connecting'; 
  }
  
  get isAuthenticated(): boolean {
    return this._state === 'authenticated';
  }
  
  // ============ Connection & Authentication ============
  
  /**
   * 连接到服务器
   */
  async connect(): Promise<void> {
    // 确保 WebSocket 已初始化
    await ensureWS();
    
    return new Promise((resolve, reject) => {
      if (this.ws) {
        this.disconnect();
      }
      
      this.setState('connecting');
      
      try {
        this.ws = new WS(this.url) as any;
      } catch (error) {
        reject(error);
        return;
      }
      
      const ws = this.ws!; // 保存引用避免null检查
      
      ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.setState('connected');
        this.startHeartbeat();
        resolve();
      };
      
      ws.onclose = (event: any) => {
        this.handleDisconnect(event.code, event.reason);
      };
      
      ws.onerror = () => {
        reject(new Error('WebSocket connection failed'));
      };
      
      ws.onmessage = (event: any) => {
        this.handleMessage(event.data as string);
      };
    });
  }
  
  /**
   * 认证（连接 + 认证一步完成）
   */
  async auth(token: string): Promise<void> {
    if (this._state === 'disconnected') {
      await this.connect();
    }
    
    const response = await this.request<{ 
      success: boolean; 
      userId?: string;
      sessionToken?: string;
      error?: string;
    }>(MessageType.MSG_AUTH, { token });
    
    if (response.success && response.userId) {
      this._userId = response.userId;
      this.sessionToken = response.sessionToken || null; // 保存 sessionToken
      this.setState('authenticated');
    } else {
      throw new Error(response.error || 'Authentication failed');
    }
  }
  
  /**
   * 断开连接
   */
  disconnect(): void {
    this.stopHeartbeat();
    
    if (this.ws) {
      this.ws.close(1000, 'Client disconnect');
      this.ws = null;
    }
    
    this.cleanupPendingRequests();
    this.setState('disconnected');
    
    // 触发所有房间的离开事件
    this._rooms.forEach(room => {
      room.handleMessage(MessageType.MSG_ROOM_CLOSING, undefined, { reason: 'client_disconnect' });
    });
    this._rooms.clear();
  }
  
  // ============ Room Operations ============
  
  /**
   * 生成唯一的房间ID
   */
  private generateRoomId(): string {
    return `room_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
  
  /**
   * 创建房间
   * @template State - 房间状态类型
   * 
   * 注意：Room 对象会先注册再发送请求，确保能接收到 STATE_FULL 消息
   */
  async create<State = unknown>(
    roomName: string, 
    options: RoomOptions = {}
  ): Promise<Room<State>> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated');
    }
    
    // 预先生成 roomId，这样可以在发送请求前注册 Room
    // 确保能接收到 Worker 发送的 STATE_FULL 消息
    const roomId = (options.roomId as string) || this.generateRoomId();
    
    // 先创建 Room 对象并注册
    const room = new Room<State>(
      this, 
      roomId, 
      roomName, 
      this._userId!
    );
    this._rooms.set(roomId, room);
    
    try {
      const response = await this.request<{ 
        success?: boolean;
        roomInfo?: { roomId: string; [key: string]: any };
        roomId?: string;
        error?: string;
      }>(MessageType.MSG_ROOM_CREATE, { 
        roomId, // 传递预生成的 roomId
        gameType: roomName,
        ...options 
      });
      
      // 兼容多种响应格式：
      // 1. { success: true, roomInfo: { roomId } }
      // 2. { roomId, gameType }
      const isSuccess = response.success || response.roomId || response.roomInfo?.roomId;
      
      if (isSuccess) {
        return room;
      } else {
        // 创建失败，移除已注册的 Room
        this._rooms.delete(roomId);
        room.dispose();
        throw new Error(response.error || 'Failed to create room');
      }
    } catch (error) {
      // 请求失败，清理已注册的 Room
      this._rooms.delete(roomId);
      room.dispose();
      throw error;
    }
  }
  
  /**
   * 加入房间
   * @template State - 房间状态类型
   * 
   * 注意：Room 对象会先注册再发送请求，确保能接收到 STATE_FULL 消息
   */
  async join<State = unknown>(
    roomId: string, 
    options: RoomOptions = {}
  ): Promise<Room<State>> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated');
    }
    
    // 先创建 Room 对象并注册，确保能接收到 STATE_FULL 消息
    // 因为 Worker 在发送 JOIN_ROOM_RES 之前会先发送 STATE_FULL
    const room = new Room<State>(
      this, 
      roomId, 
      'unknown',
      this._userId!
    );
    this._rooms.set(roomId, room);
    
    try {
      const response = await this.request<{ 
        success?: boolean;
        roomId?: string;
        error?: string;
      }>(MessageType.MSG_ROOM_JOIN, { 
        roomId,
        ...options  // 传递所有 options
      });
      
      // 兼容两种响应格式：有 success 字段或有 roomId 字段
      if (response.success || response.roomId) {
        return room;
      } else {
        // 加入失败，移除已注册的 Room
        this._rooms.delete(roomId);
        room.dispose();
        throw new Error(response.error || 'Failed to join room');
      }
    } catch (error) {
      // 请求失败，清理已注册的 Room
      this._rooms.delete(roomId);
      room.dispose();
      throw error;
    }
  }
  
  /**
   * 加入或创建房间（推荐使用）
   * @template State - 房间状态类型
   * 
   * 注意：Room 对象会先注册再发送请求，确保能接收到 STATE_FULL 消息
   *
   * @example
   * ```typescript
   * // 定义状态类型
   * interface MyGameState {
   *   score: number;
   *   players: string[];
   * }
   *
   * // 指定类型参数
   * const room = await client.joinOrCreate<MyGameState>('myGame', {});
   *
   * // 现在 state 会被推断为 MyGameState
   * room.onStateChange((state) => {
   *   console.log(state.score, state.players);
   * });
   * ```
   */
  async joinOrCreate<State = unknown>(
    roomName: string, 
    options: RoomOptions = {}
  ): Promise<Room<State>> {
    if (!this.isAuthenticated) {
      throw new Error('Not authenticated');
    }
    
    // 预先生成 roomId
    const roomId = (options.roomId as string) || `${roomName}_${Date.now()}`;
    
    // 先创建 Room 对象并注册
    const room = new Room<State>(
      this, 
      roomId, 
      roomName, 
      this._userId!
    );
    this._rooms.set(roomId, room);
    
    try {
      const response = await this.request<{ 
        success: boolean;
        roomInfo?: { roomId: string; [key: string]: any };
        created?: boolean;
        error?: string;
      }>(MessageType.MSG_ROOM_JOIN_OR_CREATE, { 
        roomId,
        gameType: roomName,
        ...options 
      });
      
      if (response.success && response.roomInfo?.roomId) {
        // 如果服务端返回的 roomId 不同（不太可能），更新映射
        if (response.roomInfo.roomId !== roomId) {
          this._rooms.delete(roomId);
          room.id = response.roomInfo.roomId;
          this._rooms.set(response.roomInfo.roomId, room);
        }
        return room;
      } else {
        // 创建/加入失败，移除已注册的 Room
        this._rooms.delete(roomId);
        room.dispose();
        throw new Error(response.error || 'Failed to join or create room');
      }
    } catch (error) {
      // 请求失败，清理已注册的 Room
      this._rooms.delete(roomId);
      room.dispose();
      throw error;
    }
  }
  
  /**
   * 根据条件加入房间
   * @template State - 房间状态类型
   */
  async joinBy<State = unknown>(
    roomName: string, 
    criteria: Record<string, unknown> = {}
  ): Promise<Room<State>> {
    // 可以扩展为支持查询房间列表
    return this.joinOrCreate<State>(roomName, criteria);
  }
  
  /**
   * 获取房间列表（需要后端支持）
   */
  async getAvailableRooms(roomName?: string): Promise<any[]> {
    const response = await this.request<{ 
      rooms: any[];
    }>(MessageType.MSG_ROOM_LIST, { gameType: roomName });
    
    return response.rooms || [];
  }
  
  /**
   * 重新连接到房间（断线重连）
   * @template State - 房间状态类型
   */
  async reconnect<State = unknown>(
    roomId: string, 
    sessionId: string
  ): Promise<Room<State>> {
    // 这个方法不再需要，因为我们使用了更简单的方案
    // 客户端只需要调用 autoReconnect() 即可
    throw new Error('Use autoReconnect() instead. This method is deprecated.');
  }

  /**
   * 自动重连（使用 sessionToken）
   * 
   * 在 WebSocket 断开后自动调用
   */
  private async autoReconnect(): Promise<void> {
    if (!this.sessionToken) {
      this.logger('No sessionToken available for reconnect');
      return;
    }

    try {
      // 重新建立 WebSocket 连接
      await this.connect();

      // 发送重连请求
      const response = await this.request<{
        userId: string;
        rooms: Array<{ roomId: string; gameType: string }>;
      }>(MessageType.MSG_RECONNECT, {
        sessionToken: this.sessionToken,
      });

      // 恢复用户状态
      this._userId = response.userId;
      this.setState('authenticated');

      // 重新创建 Room 实例（如果客户端还有引用）
      for (const roomInfo of response.rooms) {
        const existingRoom = this._rooms.get(roomInfo.roomId);
        if (existingRoom) {
          // 通知 Room 已重连
          existingRoom.handleMessage(MessageType.MSG_RECONNECT_OK, undefined, roomInfo);
        }
      }

      this.logger(`Reconnected successfully as user ${response.userId}, rejoined ${response.rooms.length} rooms`);
    } catch (error) {
      this.logger('Reconnect failed:', error);
      throw error;
    }
  }
  
  /**
   * 移除房间引用（内部使用）
   */
  removeRoom(roomId: string): void {
    const room = this._rooms.get(roomId);
    if (room) {
      room.dispose();
      this._rooms.delete(roomId);
    }
  }
  
  /**
   * 获取当前所有房间
   */
  getRooms(): Room[] {
    return Array.from(this._rooms.values());
  }
  
  // ============ Low-level Messaging ============
  
  /**
   * 发送消息（不等待响应）
   * @param msgIdOrType 消息ID（数字）或消息类型（字符串）
   * @param payload 消息内容
   * @param roomId 目标房间ID（多房间模式必须指定）
   */
  send(msgIdOrType: number | string, payload: unknown = {}, roomId?: string): void {
    if (!this.ws || this.ws.readyState !== 1) { // 1 = OPEN
      throw new Error('Not connected');
    }
    
    const message: WsMessage = typeof msgIdOrType === 'string'
      ? { msgType: msgIdOrType, payload, roomId }
      : { msgId: msgIdOrType, payload, roomId };
    
    this.ws.send(JSON.stringify(message));
  }
  
  /**
   * 发送请求并等待响应
   * @template T - 响应数据类型
   * @param msgIdOrType 消息ID（数字）或消息类型（字符串）
   * @param payload 消息内容
   * @param roomId 目标房间ID（多房间模式必须指定）
   */
  async request<T = unknown>(msgIdOrType: number | string, payload?: unknown, roomId?: string): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) { // 1 = OPEN
        reject(new Error('Not connected'));
        return;
      }
      
      const reqId = `req_${++this.reqCounter}`;
      const message: WsMessage = typeof msgIdOrType === 'string'
        ? { msgType: msgIdOrType, payload, reqId, roomId }
        : { msgId: msgIdOrType, payload, reqId, roomId };
      
      const timer = setTimeout(() => {
        this.pendingRequests.delete(reqId);
        reject(new Error('Request timeout'));
      }, this.options.requestTimeout);
      
      const resolver = {
        resolve: (value: any) => resolve(value as T),
        reject,
        timer,
      };
      
      // 通过 reqId 匹配响应
      this.pendingRequests.set(reqId, resolver);
      
      // 同时注册 :ok/:fail 响应类型匹配（用于不返回 reqId 的服务器）
      if (typeof msgIdOrType === 'string') {
        const okKey = `msg_${msgIdOrType}:ok`;
        const failKey = `msg_${msgIdOrType}:fail`;
        this.pendingRequests.set(okKey, resolver);
        this.pendingRequests.set(failKey, resolver);
      }
      
      this.ws.send(JSON.stringify(message));
    });
  }

  // ============ Event Handling ============

  /**
   * 监听连接状态变化
   */
  onStateChange(listener: (state: ConnectionState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }
  
  // ============ Private Methods ============
  
  private setState(state: ConnectionState): void {
    this._state = state;
    this.stateListeners.forEach(listener => {
      try {
        listener(state);
      } catch (e) {
        console.error('[Client] Error in state listener:', e);
      }
    });
  }
  
  private handleMessage(data: string): void {
    try {
      const message = JSON.parse(data) as WsMessage;
      const msgType = message.msgType;
      const msgId = message.msgId;
      
      // 处理请求响应（通过reqId匹配）
      if (message.reqId && this.pendingRequests.has(message.reqId)) {
        const pending = this.pendingRequests.get(message.reqId)!;
        this.pendingRequests.delete(message.reqId);
        clearTimeout(pending.timer);
        pending.resolve(message.payload);
        return;
      }
      
      // 处理响应消息（通过msgType匹配）
      if (msgType) {
        const reqKey = `msg_${msgType}`;
        if (this.pendingRequests.has(reqKey)) {
          const pending = this.pendingRequests.get(reqKey)!;
          this.pendingRequests.delete(reqKey);
          clearTimeout(pending.timer);
          pending.resolve(message.payload);
          return;
        }
      }
      
      // 处理响应消息（通过msgId匹配，向后兼容）
      if (msgId && this.isResponseMessage(msgId)) {
        const reqKey = `msg_${msgId}`;
        if (this.pendingRequests.has(reqKey)) {
          const pending = this.pendingRequests.get(reqKey)!;
          this.pendingRequests.delete(reqKey);
          clearTimeout(pending.timer);
          pending.resolve(message.payload);
          return;
        }
      }
      
      // 处理心跳
      if (msgType === MessageType.MSG_HEARTBEAT) {
        this.send(MessageType.MSG_HEARTBEAT_ACK, {});
        return;
      }
      
      if (msgType === MessageType.MSG_HEARTBEAT_ACK) {
        return;
      }
      
      // 处理服务器重连通知
      if (msgType === 'gw:server:reconnect') {
        this.handleServerReconnect(message.payload);
        return;
      }
      
      // 路由到房间处理（同时传递msgType和msgId）
      this.routeToRoom(msgType, msgId, message.payload);
      
    } catch (e) {
      console.error('[Client] Failed to parse message:', e);
    }
  }
  
  /**
   * 检查是否为响应消息
   */
  private isResponseMessage(msgId: number): boolean {
    // MessageId 已废弃，始终返回 false
    return false;
  }
  
  /**
   * 处理服务器重连通知
   */
  private handleServerReconnect(payload: any): void {
    const { reason, gracePeriod, timestamp } = payload;
    
    this.logger(
      `Server requested reconnect: reason=${reason}, gracePeriod=${gracePeriod}ms`
    );

    // 如果有宽限期，等待指定时间后重连
    if (gracePeriod && gracePeriod > 0) {
      setTimeout(() => {
        this.reconnectAfterServerRequest();
      }, gracePeriod);
    } else {
      // 立即重连
      this.reconnectAfterServerRequest();
    }
  }

  /**
   * 服务器请求后执行重连
   */
  private async reconnectAfterServerRequest(): Promise<void> {
    this.logger('Reconnecting after server request...');

    try {
      // 保存当前房间信息
      const roomsToReconnect = Array.from(this._rooms.values()).map(room => ({
        id: room.id,
        name: room.name,
      }));

      // 断开当前连接
      this.disconnect();

      // 等待一小段时间
      await new Promise(resolve => setTimeout(resolve, 1000));

      // 重新连接
      if (this.sessionToken) {
        await this.connect();
        
        // 使用 sessionToken 重新认证
        const response = await this.request<{
          success: boolean;
          userId?: string;
          rooms?: Array<{ roomId: string; gameType: string }>;
          error?: string;
        }>(MessageType.MSG_RECONNECT, {
          sessionToken: this.sessionToken,
        });

        if (response.success && response.userId) {
          this._userId = response.userId;
          this.setState('authenticated');

          // 重新加入房间
          if (response.rooms) {
            for (const roomInfo of response.rooms) {
              const room = new Room(this, roomInfo.roomId, roomInfo.gameType, this._userId!);
              this._rooms.set(roomInfo.roomId, room);
              
              // 请求房间状态
              await this.request(MessageType.MSG_ROOM_JOIN, {
                roomId: roomInfo.roomId,
              });
            }
          }

          this.logger('Reconnected successfully after server request');
        } else {
          throw new Error(response.error || 'Reconnect failed');
        }
      }
    } catch (error) {
      console.error('[Client] Failed to reconnect after server request:', error);
      
      // 如果自动重连开启，继续尝试
      if (this.options.autoReconnect) {
        this.autoReconnect();
      }
    }
  }
  
  private routeToRoom(msgType: string | undefined, msgId: number | undefined, payload: any): void {
    // 如果payload包含roomId，路由到特定房间
    if (payload && typeof payload === 'object' && 'roomId' in payload) {
      const room = this._rooms.get(payload.roomId);
      if (room) {
        room.handleMessage(msgType, msgId, payload);
        return;
      }
    }
    
    // 否则广播到所有房间（仅针对特定消息类型）
    if (this._rooms.size === 1) {
      // 如果只有一个房间，直接路由
      const [room] = this._rooms.values();
      room.handleMessage(msgType, msgId, payload);
    } else if (this._rooms.size > 1) {
      // 多个房间时，只广播特定消息
      const broadcastTypes: string[] = [
        MessageType.MSG_STATE_FULL,
        MessageType.MSG_STATE_DELTA,
        MessageType.MSG_PLAYER_JOINED,
        MessageType.MSG_PLAYER_LEFT,
      ];
      
      const shouldBroadcast = msgType && broadcastTypes.includes(msgType);
      
      if (shouldBroadcast) {
        this._rooms.forEach(room => {
          room.handleMessage(msgType, msgId, payload);
        });
      }
    }
  }
  
  private handleDisconnect(code: number, reason: string): void {
    this.stopHeartbeat();
    this.cleanupPendingRequests();
    
    const wasAuthenticated = this._state === 'authenticated';
    this.setState('disconnected');
    
    // 通知所有房间
    this._rooms.forEach(room => {
      room.handleMessage(MessageType.MSG_ROOM_CLOSING, undefined, { 
        reason: 'disconnect',
        code,
        message: reason 
      });
    });
    
    // 自动重连（如果有 sessionToken）
    if (
      wasAuthenticated &&
      this.sessionToken &&
      this.options.autoReconnect && 
      this.reconnectAttempts < this.options.maxReconnectAttempts
    ) {
      this.reconnectAttempts++;
      const delay = this.options.reconnectDelay * this.reconnectAttempts;
      console.log(`[Client] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
      
      setTimeout(() => {
        this.autoReconnect().catch((error) => {
          console.error('[Client] Reconnect failed:', error);
        });
      }, delay);
    }
  }
  
  private cleanupPendingRequests(): void {
    this.pendingRequests.forEach(pending => {
      clearTimeout(pending.timer);
      pending.reject(new Error('Connection closed'));
    });
    this.pendingRequests.clear();
  }
  
  private startHeartbeat(): void {
    this.stopHeartbeat();
    
    this.heartbeatTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === 1) { // 1 = OPEN
        this.send(MessageType.MSG_HEARTBEAT, { timestamp: Date.now() });
      }
    }, this.options.heartbeatInterval);
  }
  
  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
  
  private logger(...args: any[]): void {
    if (typeof console !== 'undefined') {
      console.log('[Client]', ...args);
    }
  }
}

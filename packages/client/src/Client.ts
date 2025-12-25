/**
 * Client - 主客户端类
 * 类似 Colyseus 的 Client API
 */

import { MessageId, MessageType } from '@gw/core';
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
        '@gw/client requires "ws" package in Node.js environment. Install it with: npm install ws'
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
 * import { Client } from '@gw/client';
 * 
 * const client = new Client('ws://localhost:27100/ws');
 * 
 * // 连接并认证
 * await client.auth('my-token');
 * 
 * // 加入或创建房间
 * const room = await client.joinOrCreate<MyGameState>('poker', {
 *   maxPlayers: 6
 * });
 * 
 * // 监听状态变化
 * room.onStateChange((state) => {
 *   console.log('State:', state);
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
      error?: string;
    }>(MessageType.MSG_AUTH, { token });
    
    if (response.success && response.userId) {
      this._userId = response.userId;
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
   * 
   * 注意：Room 对象会先注册再发送请求，确保能接收到 STATE_FULL 消息
   */
  async create<State = any>(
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
   * 
   * 注意：Room 对象会先注册再发送请求，确保能接收到 STATE_FULL 消息
   */
  async join<State = any>(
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
        options 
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
   * 
   * 注意：Room 对象会先注册再发送请求，确保能接收到 STATE_FULL 消息
   */
  async joinOrCreate<State = any>(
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
   */
  async joinBy<State = any>(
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
   */
  async reconnect<State = any>(
    roomId: string, 
    sessionId: string
  ): Promise<Room<State>> {
    // TODO: 实现重连逻辑
    throw new Error('Reconnect not implemented yet');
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
   * @param msgIdOrType 消息ID（数字）或消息类型（字符串）
   * @param payload 消息内容
   * @param roomId 目标房间ID（多房间模式必须指定）
   */
  request<T>(msgIdOrType: number | string, payload: unknown = {}, roomId?: string): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) { // 1 = OPEN
        reject(new Error('Not connected'));
        return;
      }
      
      const reqId = `req_${++this.reqCounter}`;
      const message: WsMessage = typeof msgIdOrType === 'string'
        ? { msgType: msgIdOrType, payload, reqId, roomId }
        : { msgId: msgIdOrType, payload, reqId, roomId };
      
      // 计算响应类型/ID
      const responseKey = typeof msgIdOrType === 'string'
        ? `msg_${this.getResponseType(msgIdOrType)}`
        : `msg_${msgIdOrType + 1}`;
      
      const timer = setTimeout(() => {
        this.pendingRequests.delete(reqId);
        this.pendingRequests.delete(responseKey);
        reject(new Error('Request timeout'));
      }, this.options.requestTimeout);
      
      // 同时注册两种匹配方式
      const resolver = {
        resolve: (value: any) => resolve(value as T),
        reject,
        timer,
      };
      
      this.pendingRequests.set(reqId, resolver);
      // 注册msgId匹配，用于不返回reqId的服务器
      this.pendingRequests.set(responseKey, resolver);
      
      this.ws.send(JSON.stringify(message));
    });
  }
  
  /**
   * 获取请求对应的响应消息类型
   */
  private getResponseType(requestType: string): string {
    // 请求类型通常是 gw:xxx 或 gw:room:xxx
    // 响应类型是请求类型 + ':res'
    if (requestType.endsWith(':res')) {
      return requestType; // 已经是响应类型
    }
    return requestType + ':res';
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
      
      // 处理心跳（支持两种格式）
      if (msgType === MessageType.MSG_HEARTBEAT || msgId === MessageId.HEARTBEAT) {
        this.send(MessageType.MSG_HEARTBEAT_ACK, {});
        return;
      }
      
      if (msgType === MessageType.MSG_HEARTBEAT_ACK || msgId === MessageId.HEARTBEAT_ACK) {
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
    // 响应消息ID通常是请求ID+1
    // 例如: AUTH_REQ(1001) -> AUTH_RES(1002)
    const responseMsgIds = [
      MessageId.AUTH_RES,
      MessageId.CREATE_ROOM_RES,
      MessageId.JOIN_ROOM_RES,
      MessageId.JOIN_OR_CREATE_RES,
      MessageId.LEAVE_ROOM_RES,
      MessageId.ROOM_LIST_RES,
    ];
    return responseMsgIds.includes(msgId);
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
      const broadcastMsgIds: number[] = [
        MessageId.STATE_FULL,
        MessageId.STATE_DELTA,
        MessageId.PLAYER_JOINED,
        MessageId.PLAYER_LEFT,
      ];
      
      const shouldBroadcast = (msgType && broadcastTypes.includes(msgType)) ||
                               (msgId && broadcastMsgIds.includes(msgId));
      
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
    
    // 自动重连
    if (
      wasAuthenticated &&
      this.options.autoReconnect && 
      this.reconnectAttempts < this.options.maxReconnectAttempts
    ) {
      this.reconnectAttempts++;
      const delay = this.options.reconnectDelay * this.reconnectAttempts;
      console.log(`[Client] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
      
      setTimeout(() => {
        this.connect().catch(() => {});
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
        this.send(MessageId.HEARTBEAT, { timestamp: Date.now() });
      }
    }, this.options.heartbeatInterval);
  }
  
  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}

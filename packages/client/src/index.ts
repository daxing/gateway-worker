/**
 * @gw/client - Client SDK for Gateway-Worker Framework
 * 
 * A lightweight WebSocket client for connecting to Gateway servers.
 * Works in both browser and Node.js environments.
 * 
 * @example
 * ```typescript
 * import { GameClient } from '@gw/client';
 * 
 * const client = new GameClient('ws://localhost:18080');
 * 
 * await client.connect();
 * await client.authenticate('user-token');
 * 
 * const roomId = await client.joinOrCreate('poker', { maxPlayers: 6 });
 * 
 * client.on(MessageId.PLAYER_JOINED, (payload) => {
 *   console.log('Player joined:', payload);
 * });
 * 
 * client.send(MessageId.PLAYER_ACTION, { action: 'fold' });
 * ```
 */

import { MessageId } from '@gw/core';

export type ConnectionState = 
  | 'disconnected' 
  | 'connecting' 
  | 'connected' 
  | 'authenticated' 
  | 'in-room';

export interface ClientOptions {
  /** Auto-reconnect on disconnect */
  autoReconnect?: boolean;
  /** Reconnect delay in milliseconds */
  reconnectDelay?: number;
  /** Maximum reconnect attempts */
  maxReconnectAttempts?: number;
  /** Request timeout in milliseconds */
  requestTimeout?: number;
}

export interface WsMessage<T = unknown> {
  msgId: number;
  payload: T;
  reqId?: string;
}

const DEFAULT_OPTIONS: Required<ClientOptions> = {
  autoReconnect: true,
  reconnectDelay: 1000,
  maxReconnectAttempts: 10,
  requestTimeout: 10000,
};

/**
 * Game Client for connecting to Gateway servers
 */
export class GameClient {
  private ws: WebSocket | null = null;
  private options: Required<ClientOptions>;
  private messageHandlers = new Map<number, Set<(payload: unknown) => void>>();
  private pendingRequests = new Map<string, { 
    resolve: (value: unknown) => void; 
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  private reqCounter = 0;
  private reconnectAttempts = 0;
  
  private _state: ConnectionState = 'disconnected';
  private _roomId: string | null = null;
  private _userId: string | null = null;
  private _error: string | null = null;
  
  private stateListeners: Set<(state: ConnectionState) => void> = new Set();
  
  constructor(
    private url: string,
    options: ClientOptions = {}
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }
  
  // ============ State Getters ============
  
  get state(): ConnectionState { return this._state; }
  get roomId(): string | null { return this._roomId; }
  get userId(): string | null { return this._userId; }
  get error(): string | null { return this._error; }
  get isConnected(): boolean { 
    return this._state !== 'disconnected' && this._state !== 'connecting'; 
  }
  
  // ============ Connection ============
  
  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.ws) {
        this.disconnect();
      }
      
      this.setState('connecting');
      this._error = null;
      
      // Use native WebSocket (works in browser and Node.js 21+)
      this.ws = new WebSocket(this.url);
      
      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.setState('connected');
        resolve();
      };
      
      this.ws.onclose = (event) => {
        this.handleDisconnect(event.code, event.reason);
      };
      
      this.ws.onerror = () => {
        this._error = 'Connection error';
        reject(new Error('WebSocket connection failed'));
      };
      
      this.ws.onmessage = (event) => {
        this.handleMessage(event.data as string);
      };
    });
  }
  
  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.cleanupPendingRequests();
    this.setState('disconnected');
    this._roomId = null;
  }
  
  // ============ Authentication ============
  
  async authenticate(token: string): Promise<boolean> {
    const response = await this.request<{ 
      success: boolean; 
      userId?: string; 
      error?: string;
    }>(MessageId.AUTH_REQ, { token });
    
    if (response.success && response.userId) {
      this._userId = response.userId;
      this.setState('authenticated');
      return true;
    } else {
      this._error = response.error || 'Authentication failed';
      return false;
    }
  }
  
  // ============ Room Management ============
  
  async createRoom(
    gameType: string, 
    options: Record<string, unknown> = {}
  ): Promise<string | null> {
    const response = await this.request<{ 
      success: boolean; 
      roomId?: string; 
      error?: string;
    }>(MessageId.CREATE_ROOM_REQ, { gameType, options });
    
    if (response.success && response.roomId) {
      this._roomId = response.roomId;
      this.setState('in-room');
      return response.roomId;
    } else {
      this._error = response.error || 'Failed to create room';
      return null;
    }
  }
  
  async joinRoom(
    roomId: string, 
    options: Record<string, unknown> = {}
  ): Promise<boolean> {
    const response = await this.request<{ 
      success: boolean; 
      error?: string;
    }>(MessageId.JOIN_ROOM_REQ, { roomId, options });
    
    if (response.success) {
      this._roomId = roomId;
      this.setState('in-room');
      return true;
    } else {
      this._error = response.error || 'Failed to join room';
      return false;
    }
  }
  
  async joinOrCreate(
    gameType: string, 
    options: Record<string, unknown> = {}
  ): Promise<string | null> {
    const response = await this.request<{ 
      success: boolean; 
      roomId?: string; 
      created?: boolean;
      error?: string;
    }>(MessageId.JOIN_OR_CREATE_REQ, { gameType, options });
    
    if (response.success && response.roomId) {
      this._roomId = response.roomId;
      this.setState('in-room');
      return response.roomId;
    } else {
      this._error = response.error || 'Failed to join or create room';
      return null;
    }
  }
  
  async leaveRoom(): Promise<void> {
    if (!this._roomId) return;
    
    await this.request(MessageId.LEAVE_ROOM_REQ, { roomId: this._roomId });
    this._roomId = null;
    this.setState('authenticated');
  }
  
  // ============ Messaging ============
  
  send(msgId: number, payload: unknown = {}): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Not connected');
    }
    
    const message: WsMessage = { msgId, payload };
    this.ws.send(JSON.stringify(message));
  }
  
  request<T>(msgId: number, payload: unknown = {}): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Not connected'));
        return;
      }
      
      const reqId = `req_${++this.reqCounter}`;
      const message: WsMessage = { msgId, payload, reqId };
      
      const timer = setTimeout(() => {
        this.pendingRequests.delete(reqId);
        reject(new Error('Request timeout'));
      }, this.options.requestTimeout);
      
      this.pendingRequests.set(reqId, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
      
      this.ws.send(JSON.stringify(message));
    });
  }
  
  // ============ Event Handling ============
  
  on<T = unknown>(msgId: number, handler: (payload: T) => void): () => void {
    let handlers = this.messageHandlers.get(msgId);
    if (!handlers) {
      handlers = new Set();
      this.messageHandlers.set(msgId, handlers);
    }
    handlers.add(handler as (payload: unknown) => void);
    
    // Return unsubscribe function
    return () => {
      handlers?.delete(handler as (payload: unknown) => void);
    };
  }
  
  off(msgId: number, handler?: (payload: unknown) => void): void {
    if (handler) {
      this.messageHandlers.get(msgId)?.delete(handler);
    } else {
      this.messageHandlers.delete(msgId);
    }
  }
  
  onStateChange(listener: (state: ConnectionState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }
  
  // ============ Private Methods ============
  
  private setState(state: ConnectionState): void {
    this._state = state;
    this.stateListeners.forEach(listener => listener(state));
  }
  
  private handleMessage(data: string): void {
    try {
      const message = JSON.parse(data) as WsMessage;
      
      // Handle request response
      if (message.reqId && this.pendingRequests.has(message.reqId)) {
        const pending = this.pendingRequests.get(message.reqId)!;
        this.pendingRequests.delete(message.reqId);
        clearTimeout(pending.timer);
        pending.resolve(message.payload);
        return;
      }
      
      // Trigger message handlers
      const handlers = this.messageHandlers.get(message.msgId);
      if (handlers) {
        handlers.forEach(handler => handler(message.payload));
      }
    } catch (e) {
      console.error('[GameClient] Failed to parse message:', e);
    }
  }
  
  private handleDisconnect(code: number, reason: string): void {
    this.cleanupPendingRequests();
    this.setState('disconnected');
    this._roomId = null;
    
    // Auto-reconnect if enabled
    if (
      this.options.autoReconnect && 
      this.reconnectAttempts < this.options.maxReconnectAttempts
    ) {
      this.reconnectAttempts++;
      setTimeout(() => {
        this.connect().catch(() => {});
      }, this.options.reconnectDelay * this.reconnectAttempts);
    }
  }
  
  private cleanupPendingRequests(): void {
    this.pendingRequests.forEach(pending => {
      clearTimeout(pending.timer);
      pending.reject(new Error('Connection closed'));
    });
    this.pendingRequests.clear();
  }
}

// Re-export core types
export { MessageId } from '@gw/core';

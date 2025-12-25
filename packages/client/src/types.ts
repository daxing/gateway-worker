/**
 * 共享类型定义
 */

/**
 * 房间状态信息
 */
export interface RoomState {
  roomId: string;
  gameType: string;
  players: PlayerInfo[];
  createdAt: number;
  metadata?: Record<string, unknown>;
}

/**
 * 玩家信息
 */
export interface PlayerInfo {
  userId: string;
  sessionId: string;
  joinedAt: number;
  metadata?: Record<string, unknown>;
}

/**
 * 房间可用信息（用于列表）
 */
export interface AvailableRoom {
  roomId: string;
  name: string;
  clients: number;
  maxClients: number;
  metadata?: Record<string, unknown>;
}

/**
 * 错误响应
 */
export interface ErrorResponse {
  code: number;
  message: string;
  details?: unknown;
}

/**
 * WebSocket消息格式
 * 
 * 多房间模式：消息可以带 roomId 指定目标房间
 */
export interface WsMessage<T = unknown> {
  msgId: number;
  payload: T;
  reqId?: string;
  /** 目标房间ID（多房间模式必须指定） */
  roomId?: string;
}

/**
 * 认证响应
 */
export interface AuthResponse {
  success: boolean;
  userId?: string;
  error?: string;
}

/**
 * 创建房间响应
 */
export interface CreateRoomResponse {
  success: boolean;
  roomId?: string;
  error?: string;
}

/**
 * 加入房间响应
 */
export interface JoinRoomResponse {
  success: boolean;
  roomId?: string;
  sessionId?: string;
  error?: string;
}

/**
 * 加入或创建房间响应
 */
export interface JoinOrCreateResponse {
  success: boolean;
  roomId?: string;
  sessionId?: string;
  created?: boolean;
  error?: string;
}

/**
 * 房间列表响应
 */
export interface RoomListResponse {
  rooms: AvailableRoom[];
}

/**
 * 重连信息
 */
export interface ReconnectInfo {
  roomId: string;
  sessionId: string;
  reconnectToken: string;
}

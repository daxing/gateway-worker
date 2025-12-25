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
 * 支持两种消息ID格式：
 * - msgType: 字符串类型（新格式，推荐）- 框架内置消息以 'gw:' 前缀
 * - msgId: 数字类型（旧格式，向后兼容）
 * 
 * 多房间模式：消息可以带 roomId 指定目标房间
 */
export interface WsMessage<T = unknown> {
  /** 消息类型（字符串格式，推荐） */
  msgType?: string;
  /** 消息ID（数字格式，向后兼容） */
  msgId?: number;
  /** 消息内容 */
  payload: T;
  /** 请求ID（用于请求-响应匹配） */
  reqId?: string;
  /** 目标房间ID（多房间模式必须指定） */
  roomId?: string;
  /** 认证令牌（仅用于认证和加入房间） */
  token?: string;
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

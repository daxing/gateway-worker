/**
 * 客户端消息格式（WebSocket通信）
 * 
 * 使用 msgType 字符串类型标识消息
 * 支持多房间时，游戏消息需要带 roomId 指定目标房间
 */
export interface ClientMessage {
  /** 消息类型（字符串） */
  msgType: string;
  /** 消息负载 */
  payload?: unknown;
  /** 目标房间ID（多房间模式必须指定） */
  roomId?: string;
  /** 请求ID（用于请求-响应匹配） */
  reqId?: string;
  /** 认证 token（加入房间时可选传入） */
  token?: string;
}

/**
 * Gateway -> Worker 消息类型
 */
export type GatewayToWorkerMessageType =
  | 'auth'
  | 'client-message'
  | 'client-disconnect'
  | 'reconnect-room'
  | 'kick-connection';

/**
 * Gateway -> Worker 消息格式
 */
export interface GatewayToWorkerMessage {
  type: GatewayToWorkerMessageType;
  requestId: string;
  gatewayId: string;
  connectionId: string;
  userId?: string;
  roomId?: string;
  /** 消息类型（字符串） */
  msgType?: string;
  payload: unknown;
  timestamp: number;
  /** 认证 token（加入房间时传递） */
  token?: string;
  /** 客户端 IP（用于 AuthContext） */
  clientIp?: string;
}

/**
 * Worker -> Gateway 消息类型
 */
export type WorkerToGatewayMessageType =
  | 'auth-response'
  | 'client-response'
  | 'kick-connection'
  | 'user-joined-room'
  | 'user-left-room'
  | 'reconnect-room-response';

/**
 * Worker -> Gateway 消息格式（单播响应）
 */
export interface WorkerToGatewayMessage {
  type: WorkerToGatewayMessageType;
  requestId?: string;
  workerId: string;
  connectionId?: string;
  userId?: string;
  roomId?: string;
  /** 消息类型（字符串） */
  msgType?: string;
  payload?: unknown;
  timestamp: number;
  // auth-response 专用
  success?: boolean;
  error?: string;
  userData?: Record<string, unknown>;
  // kick-connection 专用
  reason?: string;
}

/**
 * Worker -> 所有Gateway 广播消息
 */
export interface BroadcastMessage {
  type: 'room-broadcast';
  workerId: string;
  roomId: string;
  excludeUserId?: string;
  /** 消息类型（字符串） */
  msgType: string;
  payload: unknown;
  timestamp: number;
}

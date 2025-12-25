/**
 * 客户端消息格式（WebSocket通信）
 * 
 * 支持多房间时，游戏消息需要带 roomId 指定目标房间
 */
export interface ClientMessage {
  msgId: number;
  payload: unknown;
  /** 目标房间ID（多房间模式必须指定） */
  roomId?: string;
  seq?: number;
}

/**
 * Gateway -> Worker 消息类型
 */
export type GatewayToWorkerMessageType =
  | 'auth'
  | 'client-message'
  | 'client-disconnect';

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
  msgId: number;
  payload: unknown;
  timestamp: number;
}

/**
 * Worker -> Gateway 消息类型
 */
export type WorkerToGatewayMessageType =
  | 'auth-response'
  | 'client-response'
  | 'kick-connection'
  | 'user-joined-room'
  | 'user-left-room';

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
  msgId?: number;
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
  msgId: number;
  payload: unknown;
  timestamp: number;
}

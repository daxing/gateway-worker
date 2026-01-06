/**
 * 用户会话信息
 * 
 * 保存在 Redis 中，用于断线重连
 * 使用 TTL 自动过期（默认5分钟）
 */
export interface UserSession {
  /** 用户ID */
  userId: string;
  
  /** 会话令牌（用于重连验证） */
  sessionToken: string;
  
  /** 当前连接的 Gateway ID */
  gatewayId?: string;
  
  /** 当前连接的 Connection ID */
  connectionId?: string;
  
  /** 用户所在的房间信息（包含类型，避免查询 roomState） */
  rooms: Array<{
    roomId: string;
    gameType: string;
  }>;
  
  /** 最后活动时间 */
  lastActivity: number;
  
  /** 创建时间 */
  createdAt: number;
}

/**
 * 重连请求 Payload
 */
export interface ReconnectRequest {
  /** 会话令牌 */
  sessionToken: string;
}

/**
 * 重连成功响应 Payload
 */
export interface ReconnectResponse {
  /** 用户ID */
  userId: string;
  
  /** 恢复的房间列表 */
  rooms: Array<{
    roomId: string;
    gameType: string;
  }>;
}

/**
 * 认证上下文
 * 
 * 提供给 Room.onAuth 方法的上下文信息
 * 参考 Colyseus 设计
 */
export interface AuthContext {
  /** 客户端传入的认证 token */
  token?: string;
  
  /** 客户端 IP 地址 */
  ip?: string;
  
  /** 请求头（部分关键头信息） */
  headers?: Record<string, string>;
  
  /** 连接 ID */
  connectionId: string;
  
  /** Gateway ID */
  gatewayId: string;
  
  /** 用户代理 */
  userAgent?: string;
  
  /** 时间戳 */
  timestamp: number;
}

/**
 * 认证结果
 * 
 * Worker AuthService 返回的认证结果
 */
export interface AuthResult {
  /** 是否验证通过 */
  valid: boolean;
  
  /** 用户ID（验证成功时） */
  userId?: string;
  
  /** 错误信息（验证失败时） */
  error?: string;
  
  /** 额外的用户数据（可选） */
  userData?: Record<string, unknown>;
}

/**
 * 房间鉴权结果
 * 
 * Room.onAuth 可以返回的类型：
 * - true/truthy: 允许加入，值会附加到 client.auth
 * - false/falsy: 拒绝加入
 * - throw Error: 拒绝加入，错误信息会发送给客户端
 */
export type RoomAuthResult = boolean | object | Promise<boolean | object>;

/**
 * 服务端错误
 * 
 * 在 onAuth/onJoin 中可以抛出的错误类型
 * 错误信息会发送给客户端
 */
export class ServerError extends Error {
  constructor(
    public readonly code: number | string,
    message: string,
  ) {
    super(message);
    this.name = 'ServerError';
  }
}

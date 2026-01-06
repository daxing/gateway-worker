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
 * - true: 允许加入
 * - RoomAuthData (object): 允许加入，数据附加到 client.auth
 * - false/falsy: 拒绝加入
 * - throw ServerError: 拒绝加入，错误信息会发送给客户端
 * 
 * ⚠️ 重要：Room.onAuth 不能设置或修改 userId！
 * userId 必须在连接层（gw:auth）确定，这确保了：
 * 1. 单连接单用户身份
 * 2. Session 正确性
 * 3. 多房间场景下的一致性
 * 
 * 返回对象时，会附加到 client.auth（排除 userId 字段）
 */
export type RoomAuthResult = boolean | RoomAuthData | Promise<boolean | RoomAuthData>;

/**
 * 房间认证数据
 * 
 * 当 Room.onAuth 返回对象时的结构
 * 这些数据会附加到 client.auth，供后续使用
 */
export interface RoomAuthData {
  /** 其他认证数据（会附加到 client.auth） */
  [key: string]: unknown;
}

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

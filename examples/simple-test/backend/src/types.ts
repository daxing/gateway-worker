/**
 * 消息类型定义 - Simple Test
 * 
 * 用户自定义消息范围：3000-3999
 */

/**
 * 测试消息ID
 */
export const TestMessageId = {
  // 请求类
  PING: 3001,           // 简单的ping消息
  COUNTER_INC: 3002,    // 计数器增加
  COUNTER_DEC: 3003,    // 计数器减少
  SET_NAME: 3004,       // 设置名称
  BROADCAST_MSG: 3005,  // 广播消息
  
  // 响应/通知类
  PONG: 3101,           // ping响应
  COUNTER_CHANGED: 3102, // 计数器变化通知
  NAME_CHANGED: 3103,   // 名称变化通知
  USER_MESSAGE: 3104,   // 用户广播消息
} as const;

/**
 * 房间状态类型
 */
export interface TestRoomState {
  /** 房间计数器 */
  counter: number;
  /** 房间名称 */
  roomName: string;
  /** 玩家列表 */
  players: TestPlayer[];
  /** 最后更新时间 */
  lastUpdated: number;
  /** 消息历史（最近10条） */
  messages: TestMessage[];
}

/**
 * 玩家类型
 */
export interface TestPlayer {
  userId: string;
  name: string;
  joinedAt: number;
  score: number;
}

/**
 * 消息类型
 */
export interface TestMessage {
  id: number;
  userId: string;
  content: string;
  timestamp: number;
}

/**
 * Ping请求
 */
export interface PingPayload {
  timestamp: number;
}

/**
 * Pong响应
 */
export interface PongPayload {
  clientTimestamp: number;
  serverTimestamp: number;
  roundTripTime?: number;
}

/**
 * 计数器变化请求
 */
export interface CounterPayload {
  amount?: number;
}

/**
 * 设置名称请求
 */
export interface SetNamePayload {
  name: string;
}

/**
 * 广播消息请求
 */
export interface BroadcastPayload {
  content: string;
}

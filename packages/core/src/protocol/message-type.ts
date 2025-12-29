/**
 * 消息类型定义
 * 
 * 框架内置消息使用 'gw:' 前缀
 * 用户自定义消息可以使用任意字符串
 */

import { MessageId } from './message-id.js';

// ============ 连接层消息 ============

/** 连接成功通知（服务端→客户端） */
export const MSG_CONNECT = 'gw:connect';

/** 认证请求（客户端→服务端） */
export const MSG_AUTH = 'gw:auth';

/** 认证成功（服务端→客户端） */
export const MSG_AUTH_OK = 'gw:auth:ok';

/** 认证失败（服务端→客户端） */
export const MSG_AUTH_FAIL = 'gw:auth:fail';

/** 心跳请求 */
export const MSG_HEARTBEAT = 'gw:heartbeat';

/** 心跳响应 */
export const MSG_HEARTBEAT_ACK = 'gw:heartbeat:ack';

/** 踢出连接（服务端→客户端） */
export const MSG_KICK = 'gw:kick';

// ============ 房间层消息 ============

/** 加入房间请求（客户端→服务端） */
export const MSG_ROOM_JOIN = 'gw:room:join';

/** 加入或创建房间请求（客户端→服务端） */
export const MSG_ROOM_JOIN_OR_CREATE = 'gw:room:join-or-create';

/** 加入成功（服务端→客户端） */
export const MSG_ROOM_JOIN_OK = 'gw:room:join:ok';

/** 加入失败（服务端→客户端） */
export const MSG_ROOM_JOIN_FAIL = 'gw:room:join:fail';

/** 离开房间请求（客户端→服务端） */
export const MSG_ROOM_LEAVE = 'gw:room:leave';

/** 离开成功（服务端→客户端） */
export const MSG_ROOM_LEAVE_OK = 'gw:room:leave:ok';

/** 创建房间请求（客户端→服务端） */
export const MSG_ROOM_CREATE = 'gw:room:create';

/** 创建成功（服务端→客户端） */
export const MSG_ROOM_CREATE_OK = 'gw:room:create:ok';

/** 创建失败（服务端→客户端） */
export const MSG_ROOM_CREATE_FAIL = 'gw:room:create:fail';

/** 获取房间列表请求（客户端→服务端） */
export const MSG_ROOM_LIST = 'gw:room:list';

/** 房间列表响应（服务端→客户端） */
export const MSG_ROOM_LIST_OK = 'gw:room:list:ok';

// ============ 重连消息 ============

/** 重连请求（客户端→服务端） */
export const MSG_RECONNECT = 'gw:reconnect';

/** 重连成功（服务端→客户端） */
export const MSG_RECONNECT_OK = 'gw:reconnect:ok';

/** 重连失败（服务端→客户端） */
export const MSG_RECONNECT_FAIL = 'gw:reconnect:fail';

// ============ 状态同步消息 ============

/** 完整状态（服务端→客户端） */
export const MSG_STATE_FULL = 'gw:state:full';

/** 增量更新（服务端→客户端） */
export const MSG_STATE_DELTA = 'gw:state:delta';

/** 玩家加入通知（服务端→客户端） */
export const MSG_PLAYER_JOIN = 'gw:player:join';

/** 玩家离开通知（服务端→客户端） */
export const MSG_PLAYER_LEAVE = 'gw:player:leave';

/** 房间正在关闭通知（服务端→客户端） */
export const MSG_ROOM_CLOSING = 'gw:room:closing';

/** 系统消息/公告（服务端→客户端） */
export const MSG_SYSTEM = 'gw:system';

// ============ 错误消息 ============

/** 错误消息（服务端→客户端） */
export const MSG_ERROR = 'gw:error';

// ============ 房间迁移消息 ============

/** 房间迁移中通知（服务端→客户端） */
export const MSG_ROOM_MIGRATING = 'gw:room:migrating';

/** 房间迁移完成通知（服务端→客户端） */
export const MSG_ROOM_MIGRATION_COMPLETE = 'gw:room:migration:complete';

/**
 * 所有内置消息类型的集合（用于类型检查）
 * 
 * 提供两种访问方式：
 * 1. MessageType.AUTH - 短名称
 * 2. MessageType.MSG_AUTH - 完整名称（与导出常量一致）
 */
export const MessageType = {
  // ============ 连接层 ============
  CONNECT: MSG_CONNECT,
  MSG_CONNECT: MSG_CONNECT,
  
  AUTH: MSG_AUTH,
  MSG_AUTH: MSG_AUTH,
  
  AUTH_OK: MSG_AUTH_OK,
  MSG_AUTH_OK: MSG_AUTH_OK,
  
  AUTH_FAIL: MSG_AUTH_FAIL,
  MSG_AUTH_FAIL: MSG_AUTH_FAIL,
  
  HEARTBEAT: MSG_HEARTBEAT,
  MSG_HEARTBEAT: MSG_HEARTBEAT,
  
  HEARTBEAT_ACK: MSG_HEARTBEAT_ACK,
  MSG_HEARTBEAT_ACK: MSG_HEARTBEAT_ACK,
  
  KICK: MSG_KICK,
  MSG_KICK: MSG_KICK,
  
  KICK_NOTIFY: MSG_KICK,  // 别名，兼容旧代码
  MSG_KICK_NOTIFY: MSG_KICK,

  // ============ 房间层 ============
  ROOM_JOIN: MSG_ROOM_JOIN,
  MSG_ROOM_JOIN: MSG_ROOM_JOIN,
  
  ROOM_JOIN_OK: MSG_ROOM_JOIN_OK,
  MSG_ROOM_JOIN_OK: MSG_ROOM_JOIN_OK,
  
  ROOM_JOIN_FAIL: MSG_ROOM_JOIN_FAIL,
  MSG_ROOM_JOIN_FAIL: MSG_ROOM_JOIN_FAIL,
  
  ROOM_LEAVE: MSG_ROOM_LEAVE,
  MSG_ROOM_LEAVE: MSG_ROOM_LEAVE,
  
  ROOM_LEAVE_OK: MSG_ROOM_LEAVE_OK,
  MSG_ROOM_LEAVE_OK: MSG_ROOM_LEAVE_OK,
  
  ROOM_CREATE: MSG_ROOM_CREATE,
  MSG_ROOM_CREATE: MSG_ROOM_CREATE,
  
  ROOM_CREATE_OK: MSG_ROOM_CREATE_OK,
  MSG_ROOM_CREATE_OK: MSG_ROOM_CREATE_OK,
  
  ROOM_CREATE_FAIL: MSG_ROOM_CREATE_FAIL,
  MSG_ROOM_CREATE_FAIL: MSG_ROOM_CREATE_FAIL,

  // ============ 加入或创建（复合操作） ============
  ROOM_JOIN_OR_CREATE: MSG_ROOM_JOIN_OR_CREATE,
  MSG_ROOM_JOIN_OR_CREATE: MSG_ROOM_JOIN_OR_CREATE,
  
  ROOM_LIST: MSG_ROOM_LIST,
  MSG_ROOM_LIST: MSG_ROOM_LIST,
  
  ROOM_LIST_OK: MSG_ROOM_LIST_OK,
  MSG_ROOM_LIST_OK: MSG_ROOM_LIST_OK,
  
  ROOM_CLOSING: MSG_ROOM_CLOSING,
  MSG_ROOM_CLOSING: MSG_ROOM_CLOSING,

  // ============ 重连 ============
  RECONNECT: MSG_RECONNECT,
  MSG_RECONNECT: MSG_RECONNECT,
  
  RECONNECT_OK: MSG_RECONNECT_OK,
  MSG_RECONNECT_OK: MSG_RECONNECT_OK,
  
  RECONNECT_FAIL: MSG_RECONNECT_FAIL,
  MSG_RECONNECT_FAIL: MSG_RECONNECT_FAIL,

  // ============ 状态同步 ============
  STATE_FULL: MSG_STATE_FULL,
  MSG_STATE_FULL: MSG_STATE_FULL,
  
  STATE_DELTA: MSG_STATE_DELTA,
  MSG_STATE_DELTA: MSG_STATE_DELTA,
  
  PLAYER_JOIN: MSG_PLAYER_JOIN,
  MSG_PLAYER_JOIN: MSG_PLAYER_JOIN,
  
  PLAYER_JOINED: MSG_PLAYER_JOIN,  // 别名，兼容旧代码
  MSG_PLAYER_JOINED: MSG_PLAYER_JOIN,
  
  PLAYER_LEAVE: MSG_PLAYER_LEAVE,
  MSG_PLAYER_LEAVE: MSG_PLAYER_LEAVE,
  
  PLAYER_LEFT: MSG_PLAYER_LEAVE,  // 别名，兼容旧代码
  MSG_PLAYER_LEFT: MSG_PLAYER_LEAVE,
  
  SYSTEM: MSG_SYSTEM,
  MSG_SYSTEM: MSG_SYSTEM,

  // ============ 错误 ============
  ERROR: MSG_ERROR,
  MSG_ERROR: MSG_ERROR,

  // ============ 迁移 ============
  ROOM_MIGRATING: MSG_ROOM_MIGRATING,
  MSG_ROOM_MIGRATING: MSG_ROOM_MIGRATING,
  
  ROOM_MIGRATION_COMPLETE: MSG_ROOM_MIGRATION_COMPLETE,
  MSG_ROOM_MIGRATION_COMPLETE: MSG_ROOM_MIGRATION_COMPLETE,
} as const;

/**
 * 消息类型的类型定义
 */
export type MessageTypeValue = typeof MessageType[keyof typeof MessageType];

/**
 * 判断是否为框架内置消息（字符串类型）
 * 内置消息以 'gw:' 开头
 */
export function isBuiltinMessageType(type: string): boolean {
  return type.startsWith('gw:');
}

/**
 * 判断是否为房间管理消息（字符串类型）
 */
export function isRoomManagementMessageType(type: string): boolean {
  return type.startsWith('gw:room:');
}

/**
 * 判断是否为状态同步消息（字符串类型）
 */
export function isStateSyncMessageType(type: string): boolean {
  return type.startsWith('gw:state:') || type.startsWith('gw:player:');
}

/**
 * 判断是否为连接层消息（字符串类型）
 */
export function isConnectionMessageType(type: string): boolean {
  return type === MSG_CONNECT ||
         type === MSG_AUTH ||
         type === MSG_AUTH_OK ||
         type === MSG_AUTH_FAIL ||
         type === MSG_HEARTBEAT ||
         type === MSG_HEARTBEAT_ACK ||
         type === MSG_KICK;
}

// ============ 旧消息ID到新类型的映射（兼容过渡期） ============
// 注意：MessageId 枚举定义在 message-id.ts 中

/**
 * 旧消息ID到新消息类型的映射
 * @deprecated 用于过渡期兼容
 */
export const MessageIdToType: Record<number, string> = {
  [MessageId.AUTH_REQ]: MSG_AUTH,
  [MessageId.AUTH_RES]: MSG_AUTH_OK, // AUTH_RES 可能是 OK 或 FAIL，需要根据 payload 判断
  [MessageId.HEARTBEAT]: MSG_HEARTBEAT,
  [MessageId.HEARTBEAT_ACK]: MSG_HEARTBEAT_ACK,
  [MessageId.KICK_NOTIFY]: MSG_KICK,

  [MessageId.CREATE_ROOM_REQ]: MSG_ROOM_CREATE,
  [MessageId.CREATE_ROOM_RES]: MSG_ROOM_CREATE_OK,
  [MessageId.JOIN_ROOM_REQ]: MSG_ROOM_JOIN,
  [MessageId.JOIN_ROOM_RES]: MSG_ROOM_JOIN_OK,
  [MessageId.LEAVE_ROOM_REQ]: MSG_ROOM_LEAVE,
  [MessageId.LEAVE_ROOM_RES]: MSG_ROOM_LEAVE_OK,
  [MessageId.JOIN_OR_CREATE_REQ]: MSG_ROOM_JOIN,
  [MessageId.JOIN_OR_CREATE_RES]: MSG_ROOM_JOIN_OK,

  [MessageId.STATE_FULL]: MSG_STATE_FULL,
  [MessageId.STATE_DELTA]: MSG_STATE_DELTA,
  [MessageId.PLAYER_JOINED]: MSG_PLAYER_JOIN,
  [MessageId.PLAYER_LEFT]: MSG_PLAYER_LEAVE,
  [MessageId.ROOM_CLOSING]: MSG_ROOM_CLOSING,
  [MessageId.SYSTEM_MESSAGE]: MSG_SYSTEM,

  [MessageId.ROOM_MIGRATING]: MSG_ROOM_MIGRATING,
  [MessageId.ROOM_MIGRATION_COMPLETE]: MSG_ROOM_MIGRATION_COMPLETE,

  [MessageId.ERROR]: MSG_ERROR,
};

/**
 * 新消息类型到旧消息ID的映射
 * @deprecated 用于过渡期兼容
 */
export const MessageTypeToId: Record<string, number> = {
  [MSG_AUTH]: MessageId.AUTH_REQ,
  [MSG_AUTH_OK]: MessageId.AUTH_RES,
  [MSG_AUTH_FAIL]: MessageId.AUTH_RES,
  [MSG_HEARTBEAT]: MessageId.HEARTBEAT,
  [MSG_HEARTBEAT_ACK]: MessageId.HEARTBEAT_ACK,
  [MSG_KICK]: MessageId.KICK_NOTIFY,

  [MSG_ROOM_CREATE]: MessageId.CREATE_ROOM_REQ,
  [MSG_ROOM_CREATE_OK]: MessageId.CREATE_ROOM_RES,
  [MSG_ROOM_CREATE_FAIL]: MessageId.CREATE_ROOM_RES,
  [MSG_ROOM_JOIN]: MessageId.JOIN_OR_CREATE_REQ,
  [MSG_ROOM_JOIN_OK]: MessageId.JOIN_OR_CREATE_RES,
  [MSG_ROOM_JOIN_FAIL]: MessageId.JOIN_OR_CREATE_RES,
  [MSG_ROOM_LEAVE]: MessageId.LEAVE_ROOM_REQ,
  [MSG_ROOM_LEAVE_OK]: MessageId.LEAVE_ROOM_RES,

  [MSG_STATE_FULL]: MessageId.STATE_FULL,
  [MSG_STATE_DELTA]: MessageId.STATE_DELTA,
  [MSG_PLAYER_JOIN]: MessageId.PLAYER_JOINED,
  [MSG_PLAYER_LEAVE]: MessageId.PLAYER_LEFT,
  [MSG_ROOM_CLOSING]: MessageId.ROOM_CLOSING,
  [MSG_SYSTEM]: MessageId.SYSTEM_MESSAGE,

  [MSG_ROOM_MIGRATING]: MessageId.ROOM_MIGRATING,
  [MSG_ROOM_MIGRATION_COMPLETE]: MessageId.ROOM_MIGRATION_COMPLETE,

  [MSG_ERROR]: MessageId.ERROR,
};

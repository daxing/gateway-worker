/**
 * 消息ID定义
 * 
 * 保留范围:
 * - 1000-1999: 系统消息 (框架保留)
 * - 2000-2999: 房间管理 (框架保留)
 * - 3000-3999: 游戏逻辑 (用户自定义)
 * - 4000-4999: 状态同步 (框架保留)
 * - 5000-5999: 错误消息 (框架保留)
 */
export enum MessageId {
  // ============ 系统消息 1000-1999 ============
  AUTH_REQ = 1001,
  AUTH_RES = 1002,
  HEARTBEAT = 1003,
  HEARTBEAT_ACK = 1004,
  KICK_NOTIFY = 1005,

  // ============ 房间管理 2000-2999 ============
  CREATE_ROOM_REQ = 2001,
  CREATE_ROOM_RES = 2002,
  JOIN_ROOM_REQ = 2003,
  JOIN_ROOM_RES = 2004,
  LEAVE_ROOM_REQ = 2005,
  LEAVE_ROOM_RES = 2006,
  ROOM_LIST_REQ = 2007,
  ROOM_LIST_RES = 2008,
  JOIN_OR_CREATE_REQ = 2009,
  JOIN_OR_CREATE_RES = 2010,

  // ============ 游戏逻辑 3000-3999 (用户自定义起始点) ============
  /** 用户自定义消息起始ID */
  USER_MESSAGE_START = 3000,
  
  // 通用游戏消息
  PLAYER_ACTION = 3001,
  ACTION_RESULT = 3002,
  CHAT_MESSAGE = 3003,
  CHAT_BROADCAST = 3004,

  // ============ 状态同步 4000-4999 ============
  STATE_FULL = 4001,
  STATE_DELTA = 4002,
  PLAYER_JOINED = 4003,
  PLAYER_LEFT = 4004,
  ROOM_CLOSING = 4005,
  SYSTEM_MESSAGE = 4099, // 系统消息（如提示、警告等）
  
  // 分片状态传输
  STATE_CHUNK = 4010,      // 状态分片
  STATE_CHUNK_ACK = 4011,  // 分片确认

  // ============ 房间迁移 4500-4599 ============
  ROOM_MIGRATING = 4500,
  ROOM_MIGRATION_COMPLETE = 4501,

  // ============ 错误 5000-5999 ============
  ERROR = 5000,
}

/**
 * 判断消息类别
 */
export function isSystemMessage(msgId: number): boolean {
  return msgId >= 1000 && msgId < 2000;
}

export function isRoomManagementMessage(msgId: number): boolean {
  return msgId >= 2000 && msgId < 3000;
}

export function isGameLogicMessage(msgId: number): boolean {
  return msgId >= 3000 && msgId < 4000;
}

export function isStateSyncMessage(msgId: number): boolean {
  return msgId >= 4000 && msgId < 5000;
}

export function isErrorMessage(msgId: number): boolean {
  return msgId >= 5000 && msgId < 6000;
}

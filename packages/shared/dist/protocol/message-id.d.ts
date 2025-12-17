/**
 * 消息ID定义
 */
export declare enum MessageId {
    AUTH_REQ = 1001,
    AUTH_RES = 1002,
    HEARTBEAT = 1003,
    HEARTBEAT_ACK = 1004,
    KICK_NOTIFY = 1005,
    CREATE_ROOM_REQ = 2001,
    CREATE_ROOM_RES = 2002,
    JOIN_ROOM_REQ = 2003,
    JOIN_ROOM_RES = 2004,
    LEAVE_ROOM_REQ = 2005,
    LEAVE_ROOM_RES = 2006,
    ROOM_LIST_REQ = 2007,
    ROOM_LIST_RES = 2008,
    PLAYER_ACTION = 3001,
    ACTION_RESULT = 3002,
    CHAT_MESSAGE = 3003,
    CHAT_BROADCAST = 3004,
    STATE_FULL = 4001,
    STATE_DELTA = 4002,
    PLAYER_JOINED = 4003,
    PLAYER_LEFT = 4004,
    ROOM_CLOSING = 4005,
    ERROR = 5000
}
/**
 * 判断消息类别
 */
export declare function isSystemMessage(msgId: number): boolean;
export declare function isRoomManagementMessage(msgId: number): boolean;
export declare function isGameLogicMessage(msgId: number): boolean;
export declare function isStateSyncMessage(msgId: number): boolean;
//# sourceMappingURL=message-id.d.ts.map
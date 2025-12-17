"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MessageId = void 0;
exports.isSystemMessage = isSystemMessage;
exports.isRoomManagementMessage = isRoomManagementMessage;
exports.isGameLogicMessage = isGameLogicMessage;
exports.isStateSyncMessage = isStateSyncMessage;
/**
 * 消息ID定义
 */
var MessageId;
(function (MessageId) {
    // ============ 系统消息 1000-1999 ============
    MessageId[MessageId["AUTH_REQ"] = 1001] = "AUTH_REQ";
    MessageId[MessageId["AUTH_RES"] = 1002] = "AUTH_RES";
    MessageId[MessageId["HEARTBEAT"] = 1003] = "HEARTBEAT";
    MessageId[MessageId["HEARTBEAT_ACK"] = 1004] = "HEARTBEAT_ACK";
    MessageId[MessageId["KICK_NOTIFY"] = 1005] = "KICK_NOTIFY";
    // ============ 房间管理 2000-2999 ============
    MessageId[MessageId["CREATE_ROOM_REQ"] = 2001] = "CREATE_ROOM_REQ";
    MessageId[MessageId["CREATE_ROOM_RES"] = 2002] = "CREATE_ROOM_RES";
    MessageId[MessageId["JOIN_ROOM_REQ"] = 2003] = "JOIN_ROOM_REQ";
    MessageId[MessageId["JOIN_ROOM_RES"] = 2004] = "JOIN_ROOM_RES";
    MessageId[MessageId["LEAVE_ROOM_REQ"] = 2005] = "LEAVE_ROOM_REQ";
    MessageId[MessageId["LEAVE_ROOM_RES"] = 2006] = "LEAVE_ROOM_RES";
    MessageId[MessageId["ROOM_LIST_REQ"] = 2007] = "ROOM_LIST_REQ";
    MessageId[MessageId["ROOM_LIST_RES"] = 2008] = "ROOM_LIST_RES";
    // ============ 游戏逻辑 3000-3999 ============
    MessageId[MessageId["PLAYER_ACTION"] = 3001] = "PLAYER_ACTION";
    MessageId[MessageId["ACTION_RESULT"] = 3002] = "ACTION_RESULT";
    MessageId[MessageId["CHAT_MESSAGE"] = 3003] = "CHAT_MESSAGE";
    MessageId[MessageId["CHAT_BROADCAST"] = 3004] = "CHAT_BROADCAST";
    // ============ 状态同步 4000-4999 ============
    MessageId[MessageId["STATE_FULL"] = 4001] = "STATE_FULL";
    MessageId[MessageId["STATE_DELTA"] = 4002] = "STATE_DELTA";
    MessageId[MessageId["PLAYER_JOINED"] = 4003] = "PLAYER_JOINED";
    MessageId[MessageId["PLAYER_LEFT"] = 4004] = "PLAYER_LEFT";
    MessageId[MessageId["ROOM_CLOSING"] = 4005] = "ROOM_CLOSING";
    // ============ 错误 5000-5999 ============
    MessageId[MessageId["ERROR"] = 5000] = "ERROR";
})(MessageId || (exports.MessageId = MessageId = {}));
/**
 * 判断消息类别
 */
function isSystemMessage(msgId) {
    return msgId >= 1000 && msgId < 2000;
}
function isRoomManagementMessage(msgId) {
    return msgId >= 2000 && msgId < 3000;
}
function isGameLogicMessage(msgId) {
    return msgId >= 3000 && msgId < 4000;
}
function isStateSyncMessage(msgId) {
    return msgId >= 4000 && msgId < 5000;
}
//# sourceMappingURL=message-id.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LUA_REMOVE_ROOM_MEMBER = exports.LUA_ADD_ROOM_MEMBER = exports.LUA_SET_SESSION = void 0;
/**
 * Lua脚本：原子地读取旧session并写入新session
 * 返回旧的gatewayId和connectionId（如果存在）
 */
exports.LUA_SET_SESSION = `
local old_gateway = redis.call("HGET", KEYS[1], "gatewayId")
local old_conn = redis.call("HGET", KEYS[1], "connectionId")
redis.call("HMSET", KEYS[1], 
    "gatewayId", ARGV[1],
    "connectionId", ARGV[2],
    "connectedAt", ARGV[3])
redis.call("EXPIRE", KEYS[1], 86400)
if old_gateway then
    return {old_gateway, old_conn}
end
return nil
`;
/**
 * Lua脚本：原子地添加房间成员
 * 如果用户已在房间，返回现有信息
 */
exports.LUA_ADD_ROOM_MEMBER = `
local existing = redis.call("HGET", KEYS[1], ARGV[1])
if existing then
    return existing
end
redis.call("HSET", KEYS[1], ARGV[1], ARGV[2])
return nil
`;
/**
 * Lua脚本：原子地移除房间成员并检查是否为空
 * 返回剩余成员数
 */
exports.LUA_REMOVE_ROOM_MEMBER = `
redis.call("HDEL", KEYS[1], ARGV[1])
return redis.call("HLEN", KEYS[1])
`;
//# sourceMappingURL=lua-scripts.js.map
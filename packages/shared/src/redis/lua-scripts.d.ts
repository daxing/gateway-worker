/**
 * Lua脚本：原子地读取旧session并写入新session
 * 返回旧的gatewayId和connectionId（如果存在）
 */
export declare const LUA_SET_SESSION = "\nlocal old_gateway = redis.call(\"HGET\", KEYS[1], \"gatewayId\")\nlocal old_conn = redis.call(\"HGET\", KEYS[1], \"connectionId\")\nredis.call(\"HMSET\", KEYS[1], \n    \"gatewayId\", ARGV[1],\n    \"connectionId\", ARGV[2],\n    \"connectedAt\", ARGV[3])\nredis.call(\"EXPIRE\", KEYS[1], 86400)\nif old_gateway then\n    return {old_gateway, old_conn}\nend\nreturn nil\n";
/**
 * Lua脚本：原子地添加房间成员
 * 如果用户已在房间，返回现有信息
 */
export declare const LUA_ADD_ROOM_MEMBER = "\nlocal existing = redis.call(\"HGET\", KEYS[1], ARGV[1])\nif existing then\n    return existing\nend\nredis.call(\"HSET\", KEYS[1], ARGV[1], ARGV[2])\nreturn nil\n";
/**
 * Lua脚本：原子地移除房间成员并检查是否为空
 * 返回剩余成员数
 */
export declare const LUA_REMOVE_ROOM_MEMBER = "\nredis.call(\"HDEL\", KEYS[1], ARGV[1])\nreturn redis.call(\"HLEN\", KEYS[1])\n";
//# sourceMappingURL=lua-scripts.d.ts.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LeaveRoomRequestSchema = exports.JoinRoomResponseSchema = exports.JoinRoomRequestSchema = exports.CreateRoomResponseSchema = exports.CreateRoomRequestSchema = exports.AuthResponseSchema = exports.AuthRequestSchema = void 0;
const zod_1 = require("zod");
/**
 * 鉴权请求
 */
exports.AuthRequestSchema = zod_1.z.object({
    token: zod_1.z.string(),
    deviceId: zod_1.z.string().optional(),
    platform: zod_1.z.string().optional(),
    clientInfo: zod_1.z.record(zod_1.z.unknown()).optional(),
});
/**
 * 鉴权响应
 */
exports.AuthResponseSchema = zod_1.z.object({
    success: zod_1.z.boolean(),
    userId: zod_1.z.string().optional(),
    error: zod_1.z.string().optional(),
    serverTime: zod_1.z.number(),
});
/**
 * 创建房间请求
 */
exports.CreateRoomRequestSchema = zod_1.z.object({
    gameType: zod_1.z.string(),
    maxPlayers: zod_1.z.number().optional().default(4),
    config: zod_1.z.record(zod_1.z.unknown()).optional(),
});
/**
 * 创建房间响应
 */
exports.CreateRoomResponseSchema = zod_1.z.object({
    success: zod_1.z.boolean(),
    roomId: zod_1.z.string().optional(),
    error: zod_1.z.string().optional(),
});
/**
 * 加入房间请求
 */
exports.JoinRoomRequestSchema = zod_1.z.object({
    roomId: zod_1.z.string(),
    password: zod_1.z.string().optional(),
});
/**
 * 加入房间响应
 */
exports.JoinRoomResponseSchema = zod_1.z.object({
    success: zod_1.z.boolean(),
    roomInfo: zod_1.z
        .object({
        roomId: zod_1.z.string(),
        gameType: zod_1.z.string(),
        playerCount: zod_1.z.number(),
        maxPlayers: zod_1.z.number(),
    })
        .optional(),
    players: zod_1.z
        .array(zod_1.z.object({
        userId: zod_1.z.string(),
        nickname: zod_1.z.string().optional(),
    }))
        .optional(),
    error: zod_1.z.string().optional(),
});
/**
 * 离开房间请求
 */
exports.LeaveRoomRequestSchema = zod_1.z.object({
    roomId: zod_1.z.string(),
});
//# sourceMappingURL=payloads.js.map
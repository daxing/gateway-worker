import { z } from 'zod';
/**
 * 鉴权请求
 */
export declare const AuthRequestSchema: z.ZodObject<{
    token: z.ZodString;
    deviceId: z.ZodOptional<z.ZodString>;
    platform: z.ZodOptional<z.ZodString>;
    clientInfo: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, "strip", z.ZodTypeAny, {
    token: string;
    deviceId?: string | undefined;
    platform?: string | undefined;
    clientInfo?: Record<string, unknown> | undefined;
}, {
    token: string;
    deviceId?: string | undefined;
    platform?: string | undefined;
    clientInfo?: Record<string, unknown> | undefined;
}>;
export type AuthRequest = z.infer<typeof AuthRequestSchema>;
/**
 * 鉴权响应
 */
export declare const AuthResponseSchema: z.ZodObject<{
    success: z.ZodBoolean;
    userId: z.ZodOptional<z.ZodString>;
    error: z.ZodOptional<z.ZodString>;
    serverTime: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    success: boolean;
    serverTime: number;
    userId?: string | undefined;
    error?: string | undefined;
}, {
    success: boolean;
    serverTime: number;
    userId?: string | undefined;
    error?: string | undefined;
}>;
export type AuthResponse = z.infer<typeof AuthResponseSchema>;
/**
 * 创建房间请求
 */
export declare const CreateRoomRequestSchema: z.ZodObject<{
    gameType: z.ZodString;
    maxPlayers: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    config: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, "strip", z.ZodTypeAny, {
    gameType: string;
    maxPlayers: number;
    config?: Record<string, unknown> | undefined;
}, {
    gameType: string;
    maxPlayers?: number | undefined;
    config?: Record<string, unknown> | undefined;
}>;
export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;
/**
 * 创建房间响应
 */
export declare const CreateRoomResponseSchema: z.ZodObject<{
    success: z.ZodBoolean;
    roomId: z.ZodOptional<z.ZodString>;
    error: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    success: boolean;
    error?: string | undefined;
    roomId?: string | undefined;
}, {
    success: boolean;
    error?: string | undefined;
    roomId?: string | undefined;
}>;
export type CreateRoomResponse = z.infer<typeof CreateRoomResponseSchema>;
/**
 * 加入房间请求
 */
export declare const JoinRoomRequestSchema: z.ZodObject<{
    roomId: z.ZodString;
    password: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    roomId: string;
    password?: string | undefined;
}, {
    roomId: string;
    password?: string | undefined;
}>;
export type JoinRoomRequest = z.infer<typeof JoinRoomRequestSchema>;
/**
 * 加入房间响应
 */
export declare const JoinRoomResponseSchema: z.ZodObject<{
    success: z.ZodBoolean;
    roomInfo: z.ZodOptional<z.ZodObject<{
        roomId: z.ZodString;
        gameType: z.ZodString;
        playerCount: z.ZodNumber;
        maxPlayers: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        gameType: string;
        maxPlayers: number;
        roomId: string;
        playerCount: number;
    }, {
        gameType: string;
        maxPlayers: number;
        roomId: string;
        playerCount: number;
    }>>;
    players: z.ZodOptional<z.ZodArray<z.ZodObject<{
        userId: z.ZodString;
        nickname: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        userId: string;
        nickname?: string | undefined;
    }, {
        userId: string;
        nickname?: string | undefined;
    }>, "many">>;
    error: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    success: boolean;
    error?: string | undefined;
    roomInfo?: {
        gameType: string;
        maxPlayers: number;
        roomId: string;
        playerCount: number;
    } | undefined;
    players?: {
        userId: string;
        nickname?: string | undefined;
    }[] | undefined;
}, {
    success: boolean;
    error?: string | undefined;
    roomInfo?: {
        gameType: string;
        maxPlayers: number;
        roomId: string;
        playerCount: number;
    } | undefined;
    players?: {
        userId: string;
        nickname?: string | undefined;
    }[] | undefined;
}>;
export type JoinRoomResponse = z.infer<typeof JoinRoomResponseSchema>;
/**
 * 离开房间请求
 */
export declare const LeaveRoomRequestSchema: z.ZodObject<{
    roomId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    roomId: string;
}, {
    roomId: string;
}>;
export type LeaveRoomRequest = z.infer<typeof LeaveRoomRequestSchema>;
//# sourceMappingURL=payloads.d.ts.map
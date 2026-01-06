import { z } from 'zod';

/**
 * 鉴权请求
 */
export const AuthRequestSchema = z.object({
  token: z.string(),
  deviceId: z.string().optional(),
  platform: z.string().optional(),
  clientInfo: z.record(z.string(), z.unknown()).optional(),
});
export type AuthRequest = z.infer<typeof AuthRequestSchema>;

/**
 * 鉴权响应
 */
export const AuthResponseSchema = z.object({
  success: z.boolean(),
  userId: z.string().optional(),
  error: z.string().optional(),
  serverTime: z.number(),
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

/**
 * 创建房间请求
 */
export const CreateRoomRequestSchema = z.object({
  roomId: z.string().optional(), // 可选：客户端指定房间号
  gameType: z.string(),
  maxPlayers: z.number().optional().default(4),
  config: z.record(z.string(), z.unknown()).optional(),
});
export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;

/**
 * 创建房间响应
 */
export const CreateRoomResponseSchema = z.object({
  success: z.boolean(),
  roomId: z.string().optional(),
  error: z.string().optional(),
});
export type CreateRoomResponse = z.infer<typeof CreateRoomResponseSchema>;

/**
 * 加入房间请求
 */
export const JoinRoomRequestSchema = z.object({
  roomId: z.string(),
  password: z.string().optional(),
}).passthrough();  // 允许额外字段传递给 Worker
export type JoinRoomRequest = z.infer<typeof JoinRoomRequestSchema>;

/**
 * 加入房间响应
 */
export const JoinRoomResponseSchema = z.object({
  success: z.boolean(),
  roomInfo: z
    .object({
      roomId: z.string(),
      gameType: z.string(),
      playerCount: z.number(),
      maxPlayers: z.number(),
    })
    .optional(),
  players: z
    .array(
      z.object({
        userId: z.string(),
        nickname: z.string().optional(),
      }),
    )
    .optional(),
  error: z.string().optional(),
});
export type JoinRoomResponse = z.infer<typeof JoinRoomResponseSchema>;

/**
 * 离开房间请求
 */
export const LeaveRoomRequestSchema = z.object({
  roomId: z.string(),
});
export type LeaveRoomRequest = z.infer<typeof LeaveRoomRequestSchema>;

/**
 * 加入或创建房间请求
 * 用于"快速匹配"场景：多个用户同时请求时，第一个创建房间，其他人等待并加入
 */
export const JoinOrCreateRequestSchema = z.object({
  roomId: z.string(), // 房间号（必须指定，用于识别同一房间）
  gameType: z.string(),
  maxPlayers: z.number().optional().default(4),
  config: z.record(z.string(), z.unknown()).optional(),
  password: z.string().optional(),
  waitTimeout: z.number().optional().default(5000), // 等待超时时间（毫秒）
});
export type JoinOrCreateRequest = z.infer<typeof JoinOrCreateRequestSchema>;

/**
 * 加入或创建房间响应
 */
export const JoinOrCreateResponseSchema = z.object({
  success: z.boolean(),
  created: z.boolean().optional(), // true = 新创建, false = 加入已有
  roomInfo: z
    .object({
      roomId: z.string(),
      gameType: z.string(),
      playerCount: z.number(),
      maxPlayers: z.number(),
    })
    .optional(),
  players: z
    .array(
      z.object({
        userId: z.string(),
        nickname: z.string().optional(),
      }),
    )
    .optional(),
  error: z.string().optional(),
});
export type JoinOrCreateResponse = z.infer<typeof JoinOrCreateResponseSchema>;

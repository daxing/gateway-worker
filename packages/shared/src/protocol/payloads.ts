import { z } from 'zod';

/**
 * 鉴权请求
 */
export const AuthRequestSchema = z.object({
  token: z.string(),
  deviceId: z.string().optional(),
  platform: z.string().optional(),
  clientInfo: z.record(z.unknown()).optional(),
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
  gameType: z.string(),
  maxPlayers: z.number().optional().default(4),
  config: z.record(z.unknown()).optional(),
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
});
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

/**
 * 连接状态
 */
export type ConnectionStatus =
  | 'connected'
  | 'authenticating'
  | 'identified'
  | 'in-room'
  | 'disconnected';

/**
 * Gateway端连接结构
 * 
 * 支持单连接多房间：一个用户可以同时在多个房间中
 * 典型场景：用户在大厅(lobby)的同时进入游戏房间
 */
export interface Connection {
  id: string;
  userId?: string;
  /** @deprecated 使用 rooms 代替 */
  currentRoom?: string;
  /** 当前所在的所有房间 */
  rooms: Set<string>;
  status: ConnectionStatus;
  lastActivity: number;
  createdAt: number;
  /** 认证完成时间（用于空闲超时检查） */
  identifiedAt?: number;
}

/**
 * 房间状态
 */
export type RoomStatus =
  | 'creating'
  | 'waiting'
  | 'active'
  | 'paused'
  | 'ending'
  | 'disposed';

/**
 * 房间成员信息（存储在Redis）
 */
export interface RoomMember {
  gatewayId: string;
  connectionId: string;
  joinedAt: number;
}

/**
 * Worker注册信息
 */
export interface WorkerInfo {
  workerId: string;
  gameTypes: string[];
  status: 'online' | 'draining' | 'offline';
  roomCount: number;
  playerCount: number;
  lastHeartbeat: number;
  startedAt: number;
}

/**
 * 用户Session（存储在Redis）
 */
export interface UserSession {
  gatewayId: string;
  connectionId: string;
  connectedAt: number;
}

/**
 * 房间信息
 */
export interface RoomInfo {
  roomId: string;
  gameType: string;
  playerCount: number;
  maxPlayers: number;
  status: RoomStatus;
  workerId: string;
  createdAt: number;
}

/**
 * 玩家信息
 */
export interface PlayerInfo {
  userId: string;
  nickname?: string;
  avatar?: string;
  joinedAt: number;
}

/**
 * 房间迁移状态
 */
export type MigrationStatus =
  | 'pending'
  | 'snapshotting'
  | 'transferring'
  | 'restoring'
  | 'verifying'
  | 'completed'
  | 'failed';

/**
 * 房间快照 - 用于迁移
 */
export interface RoomSnapshot {
  roomId: string;
  gameType: string;
  maxPlayers: number;
  config: Record<string, unknown>;
  status: RoomStatus;
  createdAt: number;
  
  // 玩家信息
  players: Array<{
    userId: string;
    gatewayId: string;
    connectionId: string;
    playerInfo: PlayerInfo;
  }>;
  
  // 游戏状态（由具体游戏房间序列化）
  gameState: unknown;
  
  // 快照元数据
  snapshotVersion: number;
  snapshotTime: number;
  sourceWorkerId: string;
}

/**
 * 房间迁移请求
 */
export interface RoomMigrationRequest {
  roomId: string;
  sourceWorkerId: string;
  targetWorkerId: string;
  reason?: string;
  priority?: 'low' | 'normal' | 'high';
}

/**
 * 房间迁移结果
 */
export interface RoomMigrationResult {
  success: boolean;
  roomId: string;
  sourceWorkerId: string;
  targetWorkerId: string;
  migrationTime?: number;
  error?: string;
  status: MigrationStatus;
}

// 导出认证相关类型
export * from './auth.js';
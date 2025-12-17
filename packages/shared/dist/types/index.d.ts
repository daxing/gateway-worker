/**
 * 连接状态
 */
export type ConnectionStatus = 'connected' | 'authenticating' | 'identified' | 'in-room' | 'disconnected';
/**
 * Gateway端连接结构
 */
export interface Connection {
    id: string;
    userId?: string;
    currentRoom?: string;
    status: ConnectionStatus;
    lastActivity: number;
    createdAt: number;
}
/**
 * 房间状态
 */
export type RoomStatus = 'creating' | 'waiting' | 'active' | 'paused' | 'ending' | 'disposed';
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
//# sourceMappingURL=index.d.ts.map
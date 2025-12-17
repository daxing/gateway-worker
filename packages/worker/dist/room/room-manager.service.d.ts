import { Type } from '@nestjs/common';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { GameRoom } from './game-room';
import { ClientProxy } from './client-proxy';
/**
 * 房间管理器
 */
export declare class RoomManagerService {
    private readonly configService;
    private readonly redisService;
    private readonly logger;
    private rooms;
    private roomTypes;
    constructor(configService: ConfigService, redisService: RedisService);
    /**
     * 注册房间类型
     */
    registerRoomType(gameType: string, roomClass: Type<GameRoom>): void;
    /**
     * 创建房间
     */
    createRoom(roomId: string, gameType: string, maxPlayers: number, config: Record<string, unknown>, creatorClient: ClientProxy): Promise<GameRoom | null>;
    /**
     * 获取房间
     */
    getRoom(roomId: string): GameRoom | undefined;
    /**
     * 玩家加入房间
     */
    joinRoom(room: GameRoom, client: ClientProxy, options?: Record<string, unknown>): Promise<boolean>;
    /**
     * 玩家离开房间
     */
    leaveRoom(room: GameRoom, userId: string, reason: string): Promise<void>;
    /**
     * 销毁房间
     */
    disposeRoom(roomId: string): Promise<void>;
    /**
     * 处理客户端断开
     */
    handleDisconnect(roomId: string, userId: string): Promise<void>;
    /**
     * 更新Redis中的房间信息
     */
    private updateRoomInRedis;
    /**
     * 清理Redis中的房间数据
     */
    private cleanupRoomInRedis;
    /**
     * 通知Gateway用户加入房间
     */
    private notifyUserJoinedRoom;
    /**
     * 通知Gateway用户离开房间
     */
    private notifyUserLeftRoom;
    /**
     * 更新Worker统计信息
     */
    private updateStats;
    /**
     * 获取所有房间
     */
    getAllRooms(): Map<string, GameRoom>;
    /**
     * 获取房间数量
     */
    getRoomCount(): number;
}
//# sourceMappingURL=room-manager.service.d.ts.map
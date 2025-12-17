import { RoomStatus, PlayerInfo } from '@gw/shared';
import { ClientProxy } from './client-proxy';
/**
 * 游戏房间抽象基类
 * 类似 Colyseus 的 Room 设计
 */
export declare abstract class GameRoom {
    readonly roomId: string;
    readonly gameType: string;
    readonly maxPlayers: number;
    readonly config: Record<string, unknown>;
    status: RoomStatus;
    players: Map<string, ClientProxy>;
    playerInfos: Map<string, PlayerInfo>;
    createdAt: number;
    autoDispose: boolean;
    autoDisposeTimeout: number;
    private disposeTimer;
    constructor(roomId: string, gameType: string, maxPlayers: number, config?: Record<string, unknown>);
    /**
     * 房间创建时调用
     */
    abstract onCreate(options: Record<string, unknown>): Promise<void>;
    /**
     * 验证玩家是否可以加入
     */
    onAuth(client: ClientProxy, options: Record<string, unknown>): Promise<boolean>;
    /**
     * 玩家加入后调用
     */
    abstract onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void>;
    /**
     * 玩家离开时调用
     */
    abstract onLeave(client: ClientProxy, reason: string): Promise<void>;
    /**
     * 收到玩家消息时调用
     */
    abstract onMessage(client: ClientProxy, msgId: number, payload: unknown): Promise<void>;
    /**
     * 房间销毁前调用
     */
    abstract onDispose(): Promise<void>;
    /**
     * 添加玩家
     */
    addPlayer(client: ClientProxy, playerInfo: PlayerInfo): void;
    /**
     * 移除玩家
     */
    removePlayer(userId: string): void;
    /**
     * 获取玩家数量
     */
    getPlayerCount(): number;
    /**
     * 获取所有玩家信息
     */
    getPlayerInfos(): PlayerInfo[];
    /**
     * 检查玩家是否在房间
     */
    hasPlayer(userId: string): boolean;
    /**
     * 获取玩家
     */
    getPlayer(userId: string): ClientProxy | undefined;
    /**
     * 广播给所有玩家
     */
    broadcast(msgId: number, payload: unknown, excludeUserId?: string): Promise<void>;
    /**
     * 计划销毁房间
     */
    private scheduleDispose;
    /**
     * 销毁房间
     * 需要子类或RoomManager调用
     */
    dispose(): Promise<void>;
}
//# sourceMappingURL=game-room.d.ts.map
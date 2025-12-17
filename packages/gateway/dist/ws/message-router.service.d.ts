import { ClientMessage, Connection } from '@gw/shared';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { ConnectionService } from '../connection/connection.service';
export declare class MessageRouterService {
    private readonly configService;
    private readonly redisService;
    private readonly connectionService;
    private readonly logger;
    constructor(configService: ConfigService, redisService: RedisService, connectionService: ConnectionService);
    /**
     * 处理客户端消息
     */
    handleMessage(connection: Connection, message: ClientMessage): Promise<void>;
    /**
     * 处理鉴权请求
     */
    private handleAuthRequest;
    /**
     * 处理房间管理消息
     */
    private handleRoomManagement;
    /**
     * 创建房间
     */
    private handleCreateRoom;
    /**
     * 加入房间
     */
    private handleJoinRoom;
    /**
     * 离开房间
     */
    private handleLeaveRoom;
    /**
     * 转发消息到Worker
     */
    private forwardToWorker;
    /**
     * 选择处理鉴权的Worker
     */
    private selectAuthWorker;
    /**
     * 根据游戏类型选择Worker
     */
    private selectWorker;
    /**
     * 发送错误消息
     */
    private sendError;
}
//# sourceMappingURL=message-router.service.d.ts.map
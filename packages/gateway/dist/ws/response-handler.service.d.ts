import { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '../config/config.service';
import { RedisService } from '../redis/redis.service';
import { ConnectionService } from '../connection/connection.service';
export declare class ResponseHandlerService implements OnModuleInit {
    private readonly configService;
    private readonly redisService;
    private readonly connectionService;
    private readonly logger;
    constructor(configService: ConfigService, redisService: RedisService, connectionService: ConnectionService);
    onModuleInit(): void;
    /**
     * 处理Worker发来的直接消息
     */
    private handleDirectMessage;
    /**
     * 处理广播消息
     */
    private handleBroadcastMessage;
    /**
     * 处理鉴权响应
     */
    private handleAuthResponse;
    /**
     * 处理客户端响应
     */
    private handleClientResponse;
    /**
     * 处理踢人请求
     */
    private handleKickConnection;
    /**
     * 处理用户加入房间通知
     */
    private handleUserJoinedRoom;
    /**
     * 处理用户离开房间通知
     */
    private handleUserLeftRoom;
    /**
     * 踢掉本地连接
     */
    private kickLocalConnection;
}
//# sourceMappingURL=response-handler.service.d.ts.map
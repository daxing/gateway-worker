import { OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { OnGatewayConnection, OnGatewayDisconnect } from '@nestjs/websockets';
import { WebSocket } from 'ws';
import { ConfigService } from '../config/config.service';
import { ConnectionService } from '../connection/connection.service';
import { RedisService } from '../redis/redis.service';
import { MessageRouterService } from './message-router.service';
export declare class WsGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy {
    private readonly configService;
    private readonly connectionService;
    private readonly redisService;
    private readonly messageRouterService;
    private readonly logger;
    private heartbeatTimer;
    constructor(configService: ConfigService, connectionService: ConnectionService, redisService: RedisService, messageRouterService: MessageRouterService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    /**
     * 处理新连接
     */
    handleConnection(client: WebSocket): void;
    /**
     * 处理连接断开
     */
    handleDisconnect(client: WebSocket): Promise<void>;
    /**
     * 清理连接
     */
    private cleanupConnection;
    /**
     * 启动心跳检查
     */
    private startHeartbeatCheck;
}
//# sourceMappingURL=ws.gateway.d.ts.map
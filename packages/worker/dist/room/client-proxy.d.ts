import { RedisService } from '../redis/redis.service';
/**
 * 客户端代理
 * Worker通过此类与客户端通信
 */
export declare class ClientProxy {
    readonly userId: string;
    readonly connectionId: string;
    readonly gatewayId: string;
    private readonly redisService;
    readonly workerId: string;
    roomId?: string | undefined;
    constructor(userId: string, connectionId: string, gatewayId: string, redisService: RedisService, workerId: string, roomId?: string | undefined);
    /**
     * 发送消息给客户端
     */
    send(msgId: number, payload: unknown): Promise<void>;
    /**
     * 发送成功响应
     */
    sendSuccess(msgId: number, data?: Record<string, unknown>): Promise<void>;
    /**
     * 发送错误响应
     */
    sendError(msgId: number, error: string): Promise<void>;
    /**
     * 广播给房间其他玩家
     */
    broadcast(msgId: number, payload: unknown, excludeSelf?: boolean): Promise<void>;
    /**
     * 广播给房间所有玩家（包括自己）
     */
    broadcastAll(msgId: number, payload: unknown): Promise<void>;
}
//# sourceMappingURL=client-proxy.d.ts.map
import { WebSocket } from 'ws';
import { Connection, ConnectionStatus } from '@gw/shared';
export declare class ConnectionService {
    private readonly logger;
    private connections;
    private sockets;
    private userConnections;
    /**
     * 创建新连接
     */
    createConnection(socket: WebSocket): Connection;
    /**
     * 获取连接
     */
    getConnection(connectionId: string): Connection | undefined;
    /**
     * 获取连接的WebSocket
     */
    getSocket(connectionId: string): WebSocket | undefined;
    /**
     * 根据userId获取连接ID
     */
    getConnectionIdByUserId(userId: string): string | undefined;
    /**
     * 更新连接状态
     */
    updateStatus(connectionId: string, status: ConnectionStatus): void;
    /**
     * 设置连接的userId
     */
    setUserId(connectionId: string, userId: string): void;
    /**
     * 设置连接的房间
     */
    setRoom(connectionId: string, roomId: string | undefined): void;
    /**
     * 发送消息给连接
     */
    send(connectionId: string, msgId: number, payload: unknown): boolean;
    /**
     * 关闭并移除连接
     */
    removeConnection(connectionId: string, reason?: string): void;
    /**
     * 更新最后活动时间
     */
    touch(connectionId: string): void;
    /**
     * 获取所有连接数
     */
    getConnectionCount(): number;
    /**
     * 获取已认证的连接数
     */
    getAuthenticatedCount(): number;
    /**
     * 检查超时连接
     */
    checkTimeouts(timeoutMs: number): string[];
    /**
     * 获取所有连接（用于广播处理）
     */
    getAllConnections(): Map<string, Connection>;
}
//# sourceMappingURL=connection.service.d.ts.map
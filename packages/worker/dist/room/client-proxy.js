"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClientProxy = void 0;
const shared_1 = require("@gw/shared");
/**
 * 客户端代理
 * Worker通过此类与客户端通信
 */
class ClientProxy {
    userId;
    connectionId;
    gatewayId;
    redisService;
    workerId;
    roomId;
    constructor(userId, connectionId, gatewayId, redisService, workerId, roomId) {
        this.userId = userId;
        this.connectionId = connectionId;
        this.gatewayId = gatewayId;
        this.redisService = redisService;
        this.workerId = workerId;
        this.roomId = roomId;
    }
    /**
     * 发送消息给客户端
     */
    async send(msgId, payload) {
        const message = {
            type: 'client-response',
            workerId: this.workerId,
            connectionId: this.connectionId,
            msgId,
            payload,
            timestamp: Date.now(),
        };
        await this.redisService.publish(shared_1.RedisChannels.rpcGateway(this.gatewayId), message);
    }
    /**
     * 发送成功响应
     */
    async sendSuccess(msgId, data = {}) {
        await this.send(msgId, { success: true, ...data });
    }
    /**
     * 发送错误响应
     */
    async sendError(msgId, error) {
        await this.send(msgId, { success: false, error });
    }
    /**
     * 广播给房间其他玩家
     */
    async broadcast(msgId, payload, excludeSelf = true) {
        if (!this.roomId) {
            console.warn('[ClientProxy] Cannot broadcast without roomId');
            return;
        }
        const message = {
            type: 'room-broadcast',
            workerId: this.workerId,
            roomId: this.roomId,
            excludeUserId: excludeSelf ? this.userId : undefined,
            msgId,
            payload,
            timestamp: Date.now(),
        };
        await this.redisService.publish(shared_1.RedisChannels.broadcast(), message);
    }
    /**
     * 广播给房间所有玩家（包括自己）
     */
    async broadcastAll(msgId, payload) {
        await this.broadcast(msgId, payload, false);
    }
}
exports.ClientProxy = ClientProxy;
//# sourceMappingURL=client-proxy.js.map
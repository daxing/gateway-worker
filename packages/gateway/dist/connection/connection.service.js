"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var ConnectionService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConnectionService = void 0;
const common_1 = require("@nestjs/common");
const ws_1 = require("ws");
const uuid_1 = require("uuid");
let ConnectionService = ConnectionService_1 = class ConnectionService {
    logger = new common_1.Logger(ConnectionService_1.name);
    connections = new Map();
    sockets = new Map();
    userConnections = new Map(); // userId -> connectionId
    /**
     * 创建新连接
     */
    createConnection(socket) {
        const id = (0, uuid_1.v4)();
        const now = Date.now();
        const connection = {
            id,
            status: 'connected',
            lastActivity: now,
            createdAt: now,
        };
        this.connections.set(id, connection);
        this.sockets.set(id, socket);
        this.logger.debug(`New connection: ${id}`);
        return connection;
    }
    /**
     * 获取连接
     */
    getConnection(connectionId) {
        return this.connections.get(connectionId);
    }
    /**
     * 获取连接的WebSocket
     */
    getSocket(connectionId) {
        return this.sockets.get(connectionId);
    }
    /**
     * 根据userId获取连接ID
     */
    getConnectionIdByUserId(userId) {
        return this.userConnections.get(userId);
    }
    /**
     * 更新连接状态
     */
    updateStatus(connectionId, status) {
        const conn = this.connections.get(connectionId);
        if (conn) {
            conn.status = status;
            conn.lastActivity = Date.now();
        }
    }
    /**
     * 设置连接的userId
     */
    setUserId(connectionId, userId) {
        const conn = this.connections.get(connectionId);
        if (conn) {
            conn.userId = userId;
            this.userConnections.set(userId, connectionId);
        }
    }
    /**
     * 设置连接的房间
     */
    setRoom(connectionId, roomId) {
        const conn = this.connections.get(connectionId);
        if (conn) {
            conn.currentRoom = roomId;
            conn.status = roomId ? 'in-room' : 'identified';
            conn.lastActivity = Date.now();
        }
    }
    /**
     * 发送消息给连接
     */
    send(connectionId, msgId, payload) {
        const socket = this.sockets.get(connectionId);
        if (socket && socket.readyState === ws_1.WebSocket.OPEN) {
            const message = JSON.stringify({ msgId, payload });
            socket.send(message);
            return true;
        }
        return false;
    }
    /**
     * 关闭并移除连接
     */
    removeConnection(connectionId, reason) {
        const conn = this.connections.get(connectionId);
        const socket = this.sockets.get(connectionId);
        if (conn?.userId) {
            this.userConnections.delete(conn.userId);
        }
        if (socket) {
            if (socket.readyState === ws_1.WebSocket.OPEN) {
                socket.close(1000, reason || 'Connection closed');
            }
            this.sockets.delete(connectionId);
        }
        this.connections.delete(connectionId);
        this.logger.debug(`Connection removed: ${connectionId}, reason: ${reason}`);
    }
    /**
     * 更新最后活动时间
     */
    touch(connectionId) {
        const conn = this.connections.get(connectionId);
        if (conn) {
            conn.lastActivity = Date.now();
        }
    }
    /**
     * 获取所有连接数
     */
    getConnectionCount() {
        return this.connections.size;
    }
    /**
     * 获取已认证的连接数
     */
    getAuthenticatedCount() {
        let count = 0;
        for (const conn of this.connections.values()) {
            if (conn.status === 'identified' || conn.status === 'in-room') {
                count++;
            }
        }
        return count;
    }
    /**
     * 检查超时连接
     */
    checkTimeouts(timeoutMs) {
        const now = Date.now();
        const timedOut = [];
        for (const [id, conn] of this.connections) {
            if (now - conn.lastActivity > timeoutMs) {
                timedOut.push(id);
            }
        }
        return timedOut;
    }
    /**
     * 获取所有连接（用于广播处理）
     */
    getAllConnections() {
        return this.connections;
    }
};
exports.ConnectionService = ConnectionService;
exports.ConnectionService = ConnectionService = ConnectionService_1 = __decorate([
    (0, common_1.Injectable)()
], ConnectionService);
//# sourceMappingURL=connection.service.js.map
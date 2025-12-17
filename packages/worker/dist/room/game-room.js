"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GameRoom = void 0;
/**
 * 游戏房间抽象基类
 * 类似 Colyseus 的 Room 设计
 */
class GameRoom {
    roomId;
    gameType;
    maxPlayers;
    config;
    status = 'creating';
    players = new Map();
    playerInfos = new Map();
    createdAt;
    autoDispose = true;
    autoDisposeTimeout = 60000; // 1分钟
    disposeTimer = null;
    constructor(roomId, gameType, maxPlayers, config = {}) {
        this.roomId = roomId;
        this.gameType = gameType;
        this.maxPlayers = maxPlayers;
        this.config = config;
        this.createdAt = Date.now();
    }
    /**
     * 验证玩家是否可以加入
     */
    async onAuth(client, options) {
        return true;
    }
    // ============ 公共方法 ============
    /**
     * 添加玩家
     */
    addPlayer(client, playerInfo) {
        this.players.set(client.userId, client);
        this.playerInfos.set(client.userId, playerInfo);
        client.roomId = this.roomId;
        // 取消自动销毁计时器
        if (this.disposeTimer) {
            clearTimeout(this.disposeTimer);
            this.disposeTimer = null;
        }
    }
    /**
     * 移除玩家
     */
    removePlayer(userId) {
        this.players.delete(userId);
        this.playerInfos.delete(userId);
        // 如果房间为空且开启自动销毁
        if (this.players.size === 0 && this.autoDispose) {
            this.scheduleDispose();
        }
    }
    /**
     * 获取玩家数量
     */
    getPlayerCount() {
        return this.players.size;
    }
    /**
     * 获取所有玩家信息
     */
    getPlayerInfos() {
        return Array.from(this.playerInfos.values());
    }
    /**
     * 检查玩家是否在房间
     */
    hasPlayer(userId) {
        return this.players.has(userId);
    }
    /**
     * 获取玩家
     */
    getPlayer(userId) {
        return this.players.get(userId);
    }
    /**
     * 广播给所有玩家
     */
    async broadcast(msgId, payload, excludeUserId) {
        for (const [userId, client] of this.players) {
            if (excludeUserId && userId === excludeUserId)
                continue;
            await client.send(msgId, payload);
        }
    }
    /**
     * 计划销毁房间
     */
    scheduleDispose() {
        this.disposeTimer = setTimeout(() => {
            if (this.players.size === 0) {
                this.dispose();
            }
        }, this.autoDisposeTimeout);
    }
    /**
     * 销毁房间
     * 需要子类或RoomManager调用
     */
    async dispose() {
        if (this.status === 'disposed')
            return;
        this.status = 'disposed';
        if (this.disposeTimer) {
            clearTimeout(this.disposeTimer);
        }
        await this.onDispose();
    }
}
exports.GameRoom = GameRoom;
//# sourceMappingURL=game-room.js.map
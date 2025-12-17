"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EchoRoom = void 0;
const game_room_1 = require("../game-room");
const shared_1 = require("@gw/shared");
/**
 * EchoRoom - 示例游戏房间
 * 简单地将收到的消息广播给房间内所有玩家
 */
class EchoRoom extends game_room_1.GameRoom {
    messageHistory = [];
    maxHistorySize = 100;
    async onCreate(options) {
        console.log(`[EchoRoom] Created with options: ${JSON.stringify(options)}`);
        // 可以从 options 中获取配置
        if (typeof options.maxHistorySize === 'number') {
            this.maxHistorySize = options.maxHistorySize;
        }
    }
    async onAuth(client, options) {
        // 简单示例：允许所有用户加入
        // 实际应用中可以检查用户权限、房间容量等
        return true;
    }
    async onJoin(client, options) {
        console.log(`[EchoRoom] User ${client.userId} joined room ${this.roomId}`);
        // 通知其他玩家有新玩家加入
        await this.broadcast(shared_1.MessageId.PLAYER_JOINED, {
            userId: client.userId,
            playerCount: this.players.size,
        }, client.userId);
        // 发送历史消息给新加入的玩家
        await client.send(shared_1.MessageId.STATE_FULL, {
            type: 'history',
            messages: this.messageHistory.slice(-20), // 最近20条
            players: Array.from(this.players.keys()),
            playerCount: this.players.size,
        });
    }
    async onLeave(client, reason) {
        console.log(`[EchoRoom] User ${client.userId} left room ${this.roomId}, reason: ${reason}`);
        // 通知其他玩家
        await this.broadcast(shared_1.MessageId.PLAYER_LEFT, {
            userId: client.userId,
            playerCount: this.players.size,
            reason,
        });
    }
    async onMessage(client, msgId, payload) {
        console.log(`[EchoRoom] Message from ${client.userId}: msgId=${msgId}`);
        switch (msgId) {
            case shared_1.MessageId.CHAT_MESSAGE:
                await this.handleChat(client, payload);
                break;
            default:
                // Echo: 将消息广播给所有玩家
                await this.broadcast(shared_1.MessageId.ACTION_RESULT, {
                    from: client.userId,
                    msgId,
                    payload,
                    timestamp: Date.now(),
                });
        }
    }
    async onDispose() {
        console.log(`[EchoRoom] Room ${this.roomId} disposed`);
        this.messageHistory = [];
    }
    async handleChat(client, data) {
        const chatMessage = {
            userId: client.userId,
            message: data.message,
            timestamp: Date.now(),
        };
        // 保存到历史
        this.messageHistory.push(chatMessage);
        if (this.messageHistory.length > this.maxHistorySize) {
            this.messageHistory.shift();
        }
        // 广播聊天消息
        await this.broadcast(shared_1.MessageId.CHAT_BROADCAST, chatMessage);
    }
}
exports.EchoRoom = EchoRoom;
//# sourceMappingURL=echo-room.js.map
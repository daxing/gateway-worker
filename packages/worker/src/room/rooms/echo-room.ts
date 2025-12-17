import { GameRoom } from '../game-room';
import { ClientProxy } from '../client-proxy';
import { MessageId } from '@gw/shared';

/**
 * EchoRoom - 示例游戏房间
 * 简单地将收到的消息广播给房间内所有玩家
 */
export class EchoRoom extends GameRoom {
  private messageHistory: Array<{ userId: string; message: string; timestamp: number }> = [];
  private maxHistorySize = 100;

  async onCreate(options: Record<string, unknown>): Promise<void> {
    console.log(`[EchoRoom] Created with options: ${JSON.stringify(options)}`);
    
    // 可以从 options 中获取配置
    if (typeof options.maxHistorySize === 'number') {
      this.maxHistorySize = options.maxHistorySize;
    }
  }

  async onAuth(client: ClientProxy, options: Record<string, unknown>): Promise<boolean> {
    // 简单示例：允许所有用户加入
    // 实际应用中可以检查用户权限、房间容量等
    return true;
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    console.log(`[EchoRoom] User ${client.userId} joined room ${this.roomId}`);
    
    // 通知其他玩家有新玩家加入
    await this.broadcast(MessageId.PLAYER_JOINED, {
      userId: client.userId,
      playerCount: this.players.size,
    }, client.userId);

    // 发送历史消息给新加入的玩家
    await client.send(MessageId.STATE_FULL, {
      type: 'history',
      messages: this.messageHistory.slice(-20), // 最近20条
      players: Array.from(this.players.keys()),
      playerCount: this.players.size,
    });
  }

  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    console.log(`[EchoRoom] User ${client.userId} left room ${this.roomId}, reason: ${reason}`);
    
    // 通知其他玩家
    await this.broadcast(MessageId.PLAYER_LEFT, {
      userId: client.userId,
      playerCount: this.players.size,
      reason,
    });
  }

  async onMessage(client: ClientProxy, msgId: number, payload: unknown): Promise<void> {
    console.log(`[EchoRoom] Message from ${client.userId}: msgId=${msgId}`);

    switch (msgId) {
      case MessageId.CHAT_MESSAGE:
        await this.handleChat(client, payload as { message: string });
        break;

      default:
        // Echo: 将消息广播给所有玩家
        await this.broadcast(MessageId.ACTION_RESULT, {
          from: client.userId,
          msgId,
          payload,
          timestamp: Date.now(),
        });
    }
  }

  async onDispose(): Promise<void> {
    console.log(`[EchoRoom] Room ${this.roomId} disposed`);
    this.messageHistory = [];
  }

  private async handleChat(client: ClientProxy, data: { message: string }): Promise<void> {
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
    await this.broadcast(MessageId.CHAT_BROADCAST, chatMessage);
  }
}

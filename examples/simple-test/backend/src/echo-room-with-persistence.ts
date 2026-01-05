import { GameRoom } from '@roomkit/worker';
import { ClientProxy } from '@roomkit/worker';
import { MessageType } from '@roomkit/core';

/**
 * Echo 房间（带持久化测试）
 * 
 * 特点：
 * 1. 记录每条消息到状态
 * 2. 使用 recordStateChange 触发持久化
 * 3. 可以验证状态恢复功能
 */
export class EchoRoomWithPersistence extends GameRoom {
  private messages: Array<{ userId: string; content: string; timestamp: number }> = [];
  private messageCount = 0;

  async onCreate(options: Record<string, unknown>): Promise<void> {
    console.log(`Echo room with persistence created: ${this.roomId}`, options);
    this.state = {
      messages: [],
      messageCount: 0,
      createdAt: Date.now(),
    };
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    console.log(`Player joined: ${client.userId}`);

    // 发送欢迎消息
    await client.send('welcome', {
      message: `Welcome to echo room with persistence!`,
      roomId: this.roomId,
      playerCount: this.playerCount,
      messageHistory: this.messages,
    });

    // 通知其他玩家
    await this.broadcast(
      'player-joined',
      {
        userId: client.userId,
        playerCount: this.playerCount,
      },
      client.userId,
    );
  }

  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    console.log(`Player left: ${client.userId}, reason: ${reason}`);

    // 通知其他玩家
    await this.broadcast('player-left', {
      userId: client.userId,
      reason,
      playerCount: this.playerCount,
    });
  }

  async onMessage(
    client: ClientProxy,
    msgType: string,
    payload: unknown,
  ): Promise<void> {
    console.log(`Received message from ${client.userId}:`, msgType, payload);

    if (msgType === 'echo') {
      const msg = payload as { content: string };
      
      // 记录消息
      const message = {
        userId: client.userId,
        content: msg.content,
        timestamp: Date.now(),
      };
      this.messages.push(message);
      this.messageCount++;

      // 更新状态
      this.state = {
        messages: this.messages,
        messageCount: this.messageCount,
        createdAt: (this.state as any).createdAt,
      };

      // 记录状态变更（触发持久化）
      this.recordStateChange('message-added', {
        message,
        messageCount: this.messageCount,
      });

      // 广播给所有玩家
      await this.broadcast('echo-response', {
        from: client.userId,
        content: msg.content,
        timestamp: message.timestamp,
        messageCount: this.messageCount,
      });
    } else if (msgType === 'get-state') {
      // 返回当前状态
      await client.send('state', {
        messages: this.messages,
        messageCount: this.messageCount,
        playerCount: this.playerCount,
      });
    }
  }

  async onDispose(): Promise<void> {
    console.log(`Echo room with persistence disposed: ${this.roomId}`);
  }

  // 用于持久化的状态获取
  protected getGameState(): unknown {
    return {
      messages: this.messages,
      messageCount: this.messageCount,
    };
  }

  // 用于恢复的状态设置
  protected restoreGameState(state: unknown): void {
    const savedState = state as { messages: any[]; messageCount: number };
    if (savedState) {
      this.messages = savedState.messages || [];
      this.messageCount = savedState.messageCount || 0;
      this.state = {
        messages: this.messages,
        messageCount: this.messageCount,
        createdAt: Date.now(),
      };
      console.log(`Restored state: ${this.messageCount} messages`);
    }
  }
}

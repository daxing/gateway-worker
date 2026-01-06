import { Room, ClientProxy } from '@roomkit/worker';
import { MessageType } from '@roomkit/core';

interface User {
  userId: string;
  username: string;
  joinedAt: number;
}

interface ChatMessage {
  id: string;
  from: string;
  username: string;
  content: string;
  timestamp: number;
}

/**
 * ChatRoom - 聊天室示例
 * 演示多用户聊天功能
 */
export class ChatRoom extends Room {
  private users = new Map<string, User>();
  private messages: ChatMessage[] = [];
  private metadata = {
    name: 'General Chat',
    description: 'A chat room',
  };

  async onCreate(options: Record<string, unknown>): Promise<void> {
    console.log('Chat room created!', options);
    
    this.metadata = {
      name: (options.name as string) || 'General Chat',
      description: (options.description as string) || 'A chat room',
    };
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    const username = (options.username as string) || `User${Math.floor(Math.random() * 1000)}`;
    
    const user: User = {
      userId: client.userId,
      username,
      joinedAt: Date.now(),
    };

    this.users.set(client.userId, user);

    // 发送聊天历史给新用户
    await client.send('chat-history', {
      messages: this.messages.slice(-50), // 最近50条消息
      users: Array.from(this.users.values()),
      metadata: this.metadata,
    });

    // 广播加入通知
    await this.broadcast('user-joined', {
      user,
      userCount: this.users.size,
    }, client.userId);

    // 系统消息
    await this.addMessage('system', 'System', `${username} joined the chat`);

    console.log(`${username} joined the chat room`);
  }

  async onMessage(client: ClientProxy, type: string, payload: unknown): Promise<void> {
    const user = this.users.get(client.userId);
    if (!user) return;

    switch (type) {
      case 'chat':
        await this.handleChatMessage(user, payload as { content: string });
        break;
      case 'typing':
        await this.handleTyping(user, payload as { isTyping: boolean });
        break;
      case 'update-username':
        await this.handleUpdateUsername(client, user, payload as { username: string });
        break;
    }
  }

  private async handleChatMessage(user: User, payload: { content: string }): Promise<void> {
    if (!payload.content || typeof payload.content !== 'string') return;
    
    const content = payload.content.trim();
    if (content.length === 0 || content.length > 1000) return;

    await this.addMessage(user.userId, user.username, content);
  }

  private async addMessage(from: string, username: string, content: string): Promise<void> {
    const message: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random()}`,
      from,
      username,
      content,
      timestamp: Date.now(),
    };

    this.messages.push(message);

    // 只保留最近100条消息
    if (this.messages.length > 100) {
      this.messages.shift();
    }

    await this.broadcast('chat-message', message);
  }

  private async handleTyping(user: User, payload: { isTyping: boolean }): Promise<void> {
    // 广播打字状态（不包括发送者）
    await this.broadcast('user-typing', {
      userId: user.userId,
      username: user.username,
      isTyping: payload.isTyping,
    }, user.userId);
  }

  private async handleUpdateUsername(client: ClientProxy, user: User, payload: { username: string }): Promise<void> {
    const newUsername = payload.username?.trim();
    if (!newUsername || newUsername.length > 20) return;

    const oldUsername = user.username;
    user.username = newUsername;

    await this.broadcast('username-changed', {
      userId: user.userId,
      oldUsername,
      newUsername,
    });

    await this.addMessage('system', 'System', `${oldUsername} is now ${newUsername}`);
  }

  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    const user = this.users.get(client.userId);
    if (!user) return;

    this.users.delete(client.userId);

    await this.broadcast('user-left', {
      userId: user.userId,
      username: user.username,
      userCount: this.users.size,
    });

    await this.addMessage('system', 'System', `${user.username} left the chat`);

    console.log(`${user.username} left the chat room`);
  }

  async onDispose(): Promise<void> {
    console.log('Chat room disposed!');
  }
}

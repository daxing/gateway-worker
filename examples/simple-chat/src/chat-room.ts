import { GameRoom, ClientProxy } from '@roomkit/worker';

interface ChatMessage {
  userId: string;
  content: string;
  timestamp: number;
}

interface ChatRoomState {
  messages: ChatMessage[];
  users: string[];
}

/**
 * 简单聊天室实现
 * 注意：onCreate, onJoin, onLeave, onMessage, onDispose 都是可选方法
 */
export class ChatRoom extends GameRoom<ChatRoomState> {
  /**
   * 房间创建时调用（可选）
   */
  async onCreate(options: Record<string, unknown>): Promise<void> {
    console.log(`[ChatRoom ${this.roomId}] Creating room with options:`, options);
    
    // 初始化房间状态
    this.state = {
      messages: [],
      users: [],
    };
  }

  // 注意：不再需要 initialize() 方法

  /**
   * 用户加入房间（可选）
   */
  async onJoin(client: ClientProxy, options?: Record<string, unknown>): Promise<void> {
    console.log(`[ChatRoom ${this.roomId}] User ${client.userId} joined`);
    
    if(this.state) {
        // 添加到用户列表
        this.state.users.push(client.userId);
        
        // 广播用户加入消息
        await this.broadcast('userJoined', { userId: client.userId });
        
        // 发送历史消息给新用户
        await client.send('chatHistory', {
        messages: this.state.messages,
        users: this.state.users,
        });
    } 
  }

  /**
   * 用户离开房间（可选）
   */
  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    console.log(`[ChatRoom ${this.roomId}] User ${client.userId} left, reason: ${reason}`);
    
    if(this.state) {
        // 从用户列表移除
        const index = this.state.users.indexOf(client.userId);
        if (index > -1) {
            this.state.users.splice(index, 1);
        }
    }
    
    // 广播用户离开消息
    await this.broadcast('userLeft', { userId: client.userId });
  }

  /**
   * 处理用户消息（可选）
   */
  async onMessage(client: ClientProxy, msgType: string, payload: unknown): Promise<void> {
    console.log(`[ChatRoom ${this.roomId}] Message from ${client.userId}:`, msgType, payload);
    
    switch (msgType) {
      case 'sendMessage':
        await this.handleSendMessage(client.userId, payload as { content: string });
        break;
        
      default:
        console.warn(`Unknown message type: ${msgType}`);
    }
  }

  /**
   * 处理发送消息
   */
  private async handleSendMessage(userId: string, data: { content: string }): Promise<void> {
    const message: ChatMessage = {
      userId,
      content: data.content,
      timestamp: Date.now(),
    };
    
    // 保存消息（最多保留 100 条）
    if(this.state) {
        this.state?.messages.push(message);
        if (this.state.messages.length > 100) {
            this.state?.messages.shift();
        }
    }
   
    
    
    // 广播新消息给所有用户
    await this.broadcast('newMessage', message);
  }
}

import { Client, Room } from '@roomkit/client';

// 定义聊天消息类型
interface ChatMessage {
  userId: string;
  content: string;
  timestamp: number;
}

interface UserEvent {
  userId: string;
  totalUsers?: number;
}

interface ChatHistory {
  messages: ChatMessage[];
  users: string[];
}

async function main() {
  const client: Client = new Client('ws://localhost:27100/ws');

  console.log('🔌 Connecting to gateway...');
  
  // 连接到服务器并认证
  await client.connect();
  await client.auth('test-token-user1');
  console.log('✅ Connected and authenticated');

  // 加入聊天室
  const room: Room = await client.joinOrCreate('chat', { roomId: 'room-1' });
  console.log('🚪 Joined room:', room.id);

  // 监听聊天消息
  room.onMessage<ChatMessage>('newMessage', (data: ChatMessage) => {
    console.log(`💬 [${data.userId}]: ${data.content}`);
  });

  // 监听用户加入
  room.onMessage<UserEvent>('userJoined', (data: UserEvent) => {
    console.log(`👋 User ${data.userId} joined`);
  });

  // 监听用户离开
  room.onMessage<UserEvent>('userLeft', (data: UserEvent) => {
    console.log(`👋 User ${data.userId} left`);
  });

  // 监听聊天历史
  room.onMessage<ChatHistory>('chatHistory', (data: ChatHistory) => {
    console.log('📜 Chat history:', data);
  });

  // 发送测试消息
  setTimeout(() => {
    console.log('📤 Sending message...');
    room.send('sendMessage', { content: 'Hello from client!' });
  }, 1000);

  // 保持运行
  process.on('SIGINT', async () => {
    console.log('\n👋 Disconnecting...');
    await room.leave();
    await client.disconnect();
    process.exit(0);
  });
}

main().catch(console.error);

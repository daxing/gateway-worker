import { Client } from '@roomkit/client';
import type { Room } from '@roomkit/client';

/**
 * 完整的聊天测试脚本
 * 模拟多个用户加入聊天室并发送消息
 */

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface UserContext {
  client: Client;
  room: Room;
  userId: string;
}

async function createUser(userId: string, color: string): Promise<UserContext> {
  const client = new Client('ws://localhost:27100/ws');

  console.log(`${color}[${userId}] Connecting...${'\x1b[0m'}`);
  
  // 连接到服务器并认证
  await client.connect();
  await client.auth(`test-token-${userId}`); // 使用简单的测试 token
  console.log(`${color}[${userId}] Connected and authenticated${'\x1b[0m'}`);

  // 加入聊天室
  const room = await client.joinOrCreate('chat', { roomId: 'test-room' });
  console.log(`${color}[${userId}] Joined room: ${room.id}${'\x1b[0m'}`);

  // 监听房间消息
  room.onMessage('newMessage', (data: any) => {
    if (data.userId !== userId) {
      console.log(`${color}[${userId}] 📩 ${data.userId}: ${data.content}${'\x1b[0m'}`);
    }
  });

  room.onMessage('userJoined', (data: any) => {
    if (data.userId !== userId) {
      console.log(`${color}[${userId}] 👋 ${data.userId} joined${'\x1b[0m'}`);
    }
  });

  room.onMessage('userLeft', (data: any) => {
    console.log(`${color}[${userId}] 🚪 ${data.userId} left${'\x1b[0m'}`);
  });

  room.onMessage('chatHistory', (data: any) => {
    console.log(`${color}[${userId}] 📜 History: ${data.messages.length} messages${'\x1b[0m'}`);
  });

  return { client, room, userId };
}

async function main() {
  console.log('🧪 Starting chat room test...\n');

  // 创建三个用户
  const alice = await createUser('Alice', '\x1b[32m'); // Green
  await sleep(500);

  const bob = await createUser('Bob', '\x1b[34m'); // Blue
  await sleep(500);

  const charlie = await createUser('Charlie', '\x1b[35m'); // Magenta
  await sleep(1000);

  console.log('\n💬 Starting conversation...\n');

  // Alice 发送消息
  await sleep(500);
  console.log('\x1b[32m[Alice] 📤 Sending: Hello everyone!\x1b[0m');
  alice.room.send('sendMessage', { content: 'Hello everyone!' });

  await sleep(1000);

  // Bob 回复
  console.log('\x1b[34m[Bob] 📤 Sending: Hi Alice!\x1b[0m');
  bob.room.send('sendMessage', { content: 'Hi Alice!' });

  await sleep(1000);

  // Charlie 加入对话
  console.log('\x1b[35m[Charlie] 📤 Sending: Hey folks!\x1b[0m');
  charlie.room.send('sendMessage', { content: 'Hey folks!' });

  await sleep(1000);

  // Alice 继续
  console.log('\x1b[32m[Alice] 📤 Sending: How is everyone?\x1b[0m');
  alice.room.send('sendMessage', { content: 'How is everyone?' });

  await sleep(1000);

  // Bob 回复
  console.log('\x1b[34m[Bob] 📤 Sending: Doing great!\x1b[0m');
  bob.room.send('sendMessage', { content: 'Doing great!' });

  await sleep(2000);

  console.log('\n🔚 Test completed. Disconnecting...\n');

  // 主动断开连接
  console.log('👋 Disconnecting all users...');
  await alice.room.leave();
  await bob.room.leave();
  await charlie.room.leave();
  await alice.client.disconnect();
  await bob.client.disconnect();
  await charlie.client.disconnect();
  console.log('✅ All users disconnected');
  
  console.log('✅ Chat test passed!\n');
}

main().catch((error) => {
  console.error('❌ Test failed:', error);
  process.exit(1);
});

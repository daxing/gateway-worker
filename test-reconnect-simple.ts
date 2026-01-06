/**
 * 简化的重连测试
 * 
 * 步骤：
 * 1. 连接并加入房间
 * 2. 提示用户重启 Worker
 * 3. 断开并重连
 * 4. 观察重试机制
 */

import { Client } from '@roomkit/client';
import WebSocket from 'ws';

// @ts-ignore
global.WebSocket = WebSocket;

async function test() {
  console.log('🧪 重连机制测试\n');

  // 1. 创建客户端并加入房间
  console.log('1️⃣ 连接并加入房间...');
  const client = new Client('ws://localhost:27100');
  await client.connect();
  await client.auth('test-user');
  
  const room = await client.joinOrCreate('chat', 'test-room-123');
  console.log(`   ✅ 已加入房间: ${room.id}`);
  console.log(`   房间已在 Worker 内存中创建\n`);

  // 监听房间关闭事件
  room.onMessage('gw:room:closing', (data: any) => {
    console.log(`\n📢 收到房间关闭通知:`);
    console.log(`   roomId: ${data.roomId}`);
    console.log(`   reason: ${data.reason}`);
    console.log(`   error: ${data.error}\n`);
  });

  // 2. 提示手动操作
  console.log('2️⃣ 现在请执行以下操作来模拟 Worker 重启：\n');
  console.log('   a) 在另一个终端中，停止 Worker (Ctrl+C)');
  console.log('   b) 重新启动 Worker (pnpm dev:worker)');
  console.log('   c) Worker 重启后，内存中的房间会丢失\n');
  
  console.log('   完成后，按回车键继续测试重连机制...');
  
  // 等待用户输入
  await new Promise((resolve) => {
    process.stdin.once('data', resolve);
  });

  console.log('\n3️⃣ 开始重连测试...');
  console.log('   模拟断开连接...');
  
  // 保存 sessionToken
  const sessionToken = (client as any).sessionToken;
  
  // 断开连接
  client.disconnect();
  await new Promise(r => setTimeout(r, 1000));

  // 重新连接
  console.log('   重新连接到 Gateway...\n');
  await client.connect();
  
  // 手动发送重连消息（因为 Client 的 reconnect() 需要先 auth）
  const ws = (client as any).ws;
  ws.send(JSON.stringify({
    msgType: 'gw:reconnect',
    payload: { sessionToken }
  }));

  console.log('   ✅ 已发送重连请求');
  console.log('\n4️⃣ 观察 Gateway 日志（重试机制）：\n');
  console.log('   第 1 次尝试: 立即 → Worker 返回 ROOM_NOT_FOUND');
  console.log('   第 2 次尝试: 1秒后 → Worker 返回 ROOM_NOT_FOUND');
  console.log('   第 3 次尝试: 2秒后 → Worker 返回 ROOM_NOT_FOUND');
  console.log('   达到最大次数: 4秒后 → 清理会话 → 发送 gw:room:closing\n');
  console.log('   总耗时约 7 秒\n');

  // 等待重试完成
  await new Promise(r => setTimeout(r, 10000));

  console.log('✅ 测试完成！\n');
  console.log('📊 预期看到：');
  console.log('   - Gateway 日志中有 3 次 [retryReconnectRoom]');
  console.log('   - 每次延迟递增：1s, 2s, 4s');
  console.log('   - 最终收到 gw:room:closing 消息');
  console.log('   - reason: reconnect-failed');
  console.log('   - error: ROOM_NOT_FOUND\n');

  process.exit(0);
}

test().catch(err => {
  console.error('测试失败:', err);
  process.exit(1);
});

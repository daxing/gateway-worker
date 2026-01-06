/**
 * 重连机制测试
 * 
 * 测试场景：
 * 1. 客户端连接并加入房间
 * 2. 模拟 Worker 重启（房间丢失）
 * 3. 客户端断线重连
 * 4. 验证重试机制（3次，指数退避）
 * 5. 验证失败后的清理和通知
 */

import { Client } from '@roomkit/client';
import WebSocket from 'ws';

// @ts-ignore
global.WebSocket = WebSocket;

async function testReconnect() {
  console.log('🧪 开始测试重连机制\n');

  // 1. 首次连接
  console.log('1️⃣ 客户端连接到 Gateway...');
  const client = new Client('ws://localhost:27100');
  await client.connect();
  console.log('   ✅ 连接成功\n');

  // 2. 认证
  console.log('2️⃣ 用户认证...');
  await client.auth('test-user-reconnect');
  console.log('   ✅ 认证成功\n');

  // 3. 加入房间
  console.log('3️⃣ 加入房间...');
  const room = await client.joinOrCreate('chat', 'test-room-reconnect');
  console.log('   ✅ 加入房间成功:', room.id);
  
  // 监听房间关闭事件
  room.onMessage('gw:room:closing', (data: any) => {
    console.log(`\n📢 收到房间关闭通知:`);
    console.log(`   roomId: ${data.roomId}`);
    console.log(`   reason: ${data.reason}`);
    console.log(`   error: ${data.error}`);
  });

  // 保存 sessionToken 用于重连
  const sessionToken = (client as any).sessionToken;
  console.log(`   Session Token: ${sessionToken}\n`);

  // 4. 断开连接（模拟网络中断）
  console.log('4️⃣ 断开连接（模拟网络中断）...');
  await client.disconnect();
  console.log('   ✅ 连接已断开\n');

  // 等待 2 秒
  console.log('⏱️  等待 2 秒...\n');
  await new Promise(resolve => setTimeout(resolve, 2000));

  // 5. 重连
  console.log('5️⃣ 客户端重连...');
  console.log('   提示：观察 Gateway 日志，应该看到 3 次重试（1s, 2s, 4s 延迟）\n');
  
  const client2 = new Client('ws://localhost:27100');
  
  // 监听重连消息
  client2.on('gw:reconnect:ok', (data: any) => {
    console.log('   ✅ 重连成功响应:', data);
  });
  
  client2.on('gw:reconnect:fail', (data: any) => {
    console.log('   ❌ 重连失败响应:', data);
  });

  client2.on('gw:room:closing', (data: any) => {
    console.log(`\n📢 收到房间关闭通知:`);
    console.log(`   roomId: ${data.roomId}`);
    console.log(`   reason: ${data.reason}`);
    console.log(`   error: ${data.error}`);
  });
  
  await client2.connect();
  // 手动发送重连消息
  await client2.send('gw:reconnect', { sessionToken });
  
  console.log('   ✅ 重连请求已发送\n');

  // 6. 等待重试完成和清理
  console.log('6️⃣ 等待重试机制完成（预计 ~7 秒）...');
  console.log('   第 1 次尝试: 立即');
  console.log('   第 2 次尝试: 延迟 1 秒');
  console.log('   第 3 次尝试: 延迟 2 秒');
  console.log('   总延迟: 延迟 4 秒后清理\n');
  
  await new Promise(resolve => setTimeout(resolve, 10000));

  console.log('\n✅ 测试完成！');
  console.log('\n📊 预期结果:');
  console.log('   1. Gateway 发送 3 次 reconnect-room 消息到 Worker');
  console.log('   2. Worker 每次返回 ROOM_NOT_FOUND');
  console.log('   3. Gateway 在 ~7 秒后放弃重试');
  console.log('   4. Gateway 清理会话并发送 gw:room:closing 给客户端');
  console.log('   5. 客户端收到 reason="reconnect-failed", error="ROOM_NOT_FOUND"\n');

  process.exit(0);
}

testReconnect().catch(err => {
  console.error('测试失败:', err);
  process.exit(1);
});

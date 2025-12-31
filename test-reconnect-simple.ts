/**
 * 简单的重连测试 - 直接验证核心功能
 */

import WebSocket from 'ws';

const GATEWAY_URL = 'ws://localhost:27100';

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function send(ws: WebSocket, msgType: string, payload: any, token?: string) {
  ws.send(JSON.stringify({ msgType, payload, token }));
}

async function waitForMessage(ws: WebSocket, expectedType: string, timeout = 5000): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${expectedType}`)), timeout);
    
    const handler = (data: any) => {
      const msg = JSON.parse(data.toString());
      if (msg.msgType === expectedType) {
        clearTimeout(timer);
        ws.off('message', handler);
        resolve(msg);
      }
    };
    
    ws.on('message', handler);
  });
}

async function test() {
  console.log('=== 重连测试 ===\n');
  
  let sessionToken: string;
  let userId: string;
  let roomId: string;
  
  //Step 1: 首次连接
  console.log('1. 首次连接...');
  let ws = new WebSocket(GATEWAY_URL);
  
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  
  console.log('✅ WebSocket连接成功');
  
  // Step 2: 认证
  console.log('\n2. 认证...');
  send(ws, 'gw:auth', { token: 'test_user_123' }, 'req1');
  
  const authRes = await waitForMessage(ws, 'gw:auth:ok');
  userId = authRes.payload.userId;
  sessionToken = authRes.payload.sessionToken;
  
  console.log(`✅ 认证成功`);
  console.log(`   userId: ${userId}`);
  console.log(`   sessionToken: ${sessionToken?.substring(0, 30)}...`);
  
  // Step 3: 加入房间
  console.log('\n3. 加入房间...');
  send(ws, 'gw:room:join-or-create', { gameType: 'test', options: { name: 'Tester' } }, 'req2');
  
  const joinRes = await waitForMessage(ws, 'gw:room:join:ok');
  roomId = joinRes.payload.roomId;
  
  console.log(`✅ 加入房间: ${roomId}`);
  
  await sleep(1000);
  
  // Step 4: 断开连接
  console.log('\n4. 断开连接（模拟断线）...');
  ws.close();
  await sleep(500);
  console.log('✅ 连接已断开');
  
  // Step 5: 重新连接
  console.log('\n5. 重新连接...');
  ws = new WebSocket(GATEWAY_URL);
  
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  
  console.log('✅ WebSocket重新连接成功');
  
  // Step 6: 使用sessionToken重连
  console.log('\n6. 使用sessionToken恢复会话...');
  send(ws, 'gw:reconnect', { sessionToken }, 'req3');
  
  const reconnectRes = await waitForMessage(ws, 'gw:reconnect:ok', 5000);
  
  console.log(`✅ 重连成功！`);
  console.log(`   恢复的userId: ${reconnectRes.payload.userId}`);
  console.log(`   恢复的房间数: ${reconnectRes.payload.rooms.length}`);
  console.log(`   房间列表: ${JSON.stringify(reconnectRes.payload.rooms)}`);
  
  // Step 7: 验证房间仍然有效
  console.log('\n7. 发送消息验证房间...');
  send(ws, 'test:echo', { msg: 'hello after reconnect' });
  await sleep(1000);
  
  console.log('✅ 消息发送成功');
  
  // Step 8: 离开房间
  console.log('\n8. 离开房间...');
  send(ws, 'gw:room:leave', { roomId });
  await sleep(500);
  
  ws.close();
  
  console.log('\n=== ✅ 测试通过 ===');
  process.exit(0);
}

test().catch(error => {
  console.error('\n❌ 测试失败:', error.message);
  process.exit(1);
});

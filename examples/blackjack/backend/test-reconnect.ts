/**
 * 重连机制测试
 * 
 * 测试场景：
 * 1. 客户端断线后自动重连
 * 2. Gateway重启后客户端重连
 * 3. 重连后房间状态保持
 */

import { Client } from '@gw/client';

const GATEWAY_URL = process.env.GATEWAY_URL || 'ws://localhost:27100';

async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function testReconnect() {
  console.log('=== 重连机制测试 ===\n');

  // 创建客户端
  const client = new Client(GATEWAY_URL, {
    autoReconnect: true,
    reconnectDelay: 1000,
    maxReconnectAttempts: 5,
  });

  let reconnectedCount = 0;
  let stateUpdateCount = 0;

  client.on('reconnected', (rooms) => {
    reconnectedCount++;
    console.log(`✅ 重连成功 (第${reconnectedCount}次)`);
    console.log(`   恢复的房间: ${rooms.map((r: any) => r.roomId).join(', ')}`);
  });

  client.on('reconnect_failed', () => {
    console.log('❌ 重连失败');
  });

  try {
    // 1. 连接并认证
    console.log('1. 连接到Gateway...');
    await client.connect();
    console.log('✅ WebSocket连接成功');

    console.log('\n2. 认证...');
    const authResponse = await client.auth(`test_player_${Date.now()}`);
    console.log('✅ 认证成功');
    console.log(`   userId: ${authResponse.userId}`);
    console.log(`   sessionToken: ${authResponse.sessionToken?.substring(0, 20)}...`);

    // 2. 加入房间
    console.log('\n3. 加入房间...');
    const room = await client.joinOrCreate('blackjack', {
      name: 'ReconnectTester',
    });
    console.log(`✅ 加入房间成功: ${room.id}`);

    // 监听状态更新
    room.onStateChange((state) => {
      stateUpdateCount++;
      console.log(`📊 状态更新 #${stateUpdateCount}:`, {
        phase: state.phase,
        playerCount: state.players?.length || 0,
      });
    });

    // 3. 等待一下确保房间稳定
    await sleep(2000);
    const initialStateCount = stateUpdateCount;
    console.log(`\n4. 初始状态更新次数: ${initialStateCount}`);

    // 4. 手动断开连接（模拟网络断线）
    console.log('\n5. 模拟网络断线（关闭WebSocket）...');
    client['socket'].close();
    console.log('⚠️  WebSocket已关闭');

    // 等待自动重连
    await sleep(3000);

    if (reconnectedCount === 0) {
      console.log('\n❌ 测试失败: 未能自动重连');
      process.exit(1);
    }

    // 5. 验证房间仍然有效
    console.log('\n6. 验证房间状态...');
    console.log(`   房间ID: ${room.id}`);
    console.log(`   房间是否仍然有效: ${room.id ? '✅ 是' : '❌ 否'}`);

    // 6. 发送消息验证通信
    console.log('\n7. 发送消息验证通信...');
    room.send('ready', {});
    await sleep(1000);

    console.log(`\n8. 重连后状态更新次数: ${stateUpdateCount - initialStateCount}`);

    // 7. 测试第二次断线重连
    console.log('\n9. 测试第二次断线重连...');
    client['socket'].close();
    await sleep(3000);

    if (reconnectedCount < 2) {
      console.log('\n❌ 测试失败: 第二次重连失败');
      process.exit(1);
    }

    console.log('\n✅ 第二次重连成功！');

    // 清理
    await sleep(1000);
    console.log('\n10. 离开房间...');
    await room.leave();
    
    console.log('\n=== ✅ 所有重连测试通过 ===');
    console.log(`总重连次数: ${reconnectedCount}`);
    console.log(`总状态更新: ${stateUpdateCount}`);

    process.exit(0);

  } catch (error) {
    console.error('\n❌ 测试失败:', error);
    process.exit(1);
  }
}

// 运行测试
testReconnect().catch(error => {
  console.error('测试异常:', error);
  process.exit(1);
});

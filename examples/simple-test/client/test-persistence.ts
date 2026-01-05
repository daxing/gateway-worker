/**
 * 测试持久化功能
 * 
 * 流程：
 * 1. 创建房间并发送消息
 * 2. 检查 Redis 中的快照和事件
 * 3. 验证持久化是否工作
 */

import { Client } from '@roomkit/client';
import Redis from 'ioredis';

const GATEWAY_URL = process.env.GATEWAY_URL || 'ws://localhost:27100';
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const REDIS_PASSWORD = process.env.GW_REDIS_PASSWORD || 'GatewayWorkerRedis123';

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function testPersistence() {
  console.log('=== Testing Room Persistence ===\n');

  // 创建 Redis 客户端（用于检查持久化数据）
  const redis = new Redis(REDIS_URL, {
    password: REDIS_PASSWORD,
  });

  // 创建客户端
  const client = new Client(GATEWAY_URL);

  try {
    // 1. 认证
    console.log('1. Authenticating...');
    await client.auth('test-user-persist');
    console.log('✓ Authenticated\n');

    // 2. 创建房间
    console.log('2. Creating echo-persist room...');
    const room = await client.create('echo-persist', {
      maxPlayers: 4,
      persistent: true,
    });
    console.log(`✓ Room created: ${room.id}\n`);

    // 3. 发送一些消息（触发状态变更）
    console.log('3. Sending messages...');
    for (let i = 1; i <= 5; i++) {
      room.send('echo', { content: `Test message ${i}` });
      console.log(`   Sent message ${i}`);
      await sleep(500); // 等待500ms
    }
    console.log('✓ Messages sent\n');

    // 4. 等待持久化完成
    console.log('4. Waiting for persistence (12 seconds for snapshot)...');
    await sleep(12000); // 等待至少一次快照（10秒间隔）

    // 5. 检查 Redis 中的持久化数据
    console.log('\n5. Checking Redis persistence data...');

    // 检查快照
    const snapshotKey = `gw:room:${room.id}:snapshot`;
    const snapshot = await redis.hgetall(snapshotKey);
    
    if (Object.keys(snapshot).length > 0) {
      console.log('✓ Snapshot found:');
      console.log(`   - Version: ${snapshot.version}`);
      console.log(`   - Worker: ${snapshot.workerId}`);
      console.log(`   - Timestamp: ${new Date(parseInt(snapshot.timestamp)).toISOString()}`);
      
      const state = JSON.parse(snapshot.state);
      console.log(`   - State version: ${state.version}`);
      console.log(`   - Message count: ${state.state?.messageCount || 0}`);
    } else {
      console.log('✗ No snapshot found!');
    }

    // 检查事件
    const eventsKey = `gw:room:${room.id}:events`;
    const events = await redis.lrange(eventsKey, 0, -1);
    
    console.log(`\n✓ Events found: ${events.length}`);
    if (events.length > 0) {
      console.log('   First event:', JSON.parse(events[0]));
      console.log('   Last event:', JSON.parse(events[events.length - 1]));
    }

    // 6. 请求当前状态
    console.log('\n6. Requesting current state...');
    room.send('get-state', {});
    
    await new Promise<void>((resolve) => {
      room.onMessage('state', (data: any) => {
        console.log('✓ Current state:');
        console.log(`   - Messages: ${data.messageCount}`);
        console.log(`   - Players: ${data.playerCount}`);
        resolve();
      });
      
      setTimeout(() => resolve(), 3000);
    });

    // 7. 离开房间
    console.log('\n7. Leaving room...');
    await room.leave();
    console.log('✓ Left room\n');

    console.log('=== Persistence Test Complete ===\n');

    // 显示总结
    console.log('Summary:');
    console.log(`- Room ID: ${room.id}`);
    console.log(`- Snapshot key: ${snapshotKey}`);
    console.log(`- Events key: ${eventsKey}`);
    console.log(`- Snapshot exists: ${Object.keys(snapshot).length > 0 ? 'YES' : 'NO'}`);
    console.log(`- Event count: ${events.length}`);
    
    if (Object.keys(snapshot).length > 0) {
      const ttl = await redis.ttl(snapshotKey);
      console.log(`- Snapshot TTL: ${ttl}s (${Math.floor(ttl / 60)} minutes)`);
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    client.disconnect();
    await redis.quit();
  }
}

// 运行测试
testPersistence().catch(console.error);

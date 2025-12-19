#!/usr/bin/env node
/**
 * 测试 joinOrCreate 并发场景
 * 
 * 模拟多个用户同时请求 joinOrCreate 同一个房间：
 * - 第一个请求应该创建房间
 * - 其他请求应该等待创建完成后加入
 */

require('dotenv').config();
const WebSocket = require('ws');

const WS_URL = process.env.WS_URL || 'ws://localhost:18080/ws';
const CONCURRENT_CLIENTS = 5;
const ROOM_ID = `test_room_${Date.now()}`;
const GAME_TYPE = 'echo';

// 消息ID定义
const MessageId = {
  AUTH_REQ: 1001,
  AUTH_RES: 1002,
  JOIN_OR_CREATE_REQ: 2009,
  JOIN_OR_CREATE_RES: 2010,
};

/**
 * 创建一个测试客户端
 */
function createClient(clientId) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    const results = {
      clientId,
      connected: false,
      authenticated: false,
      joinOrCreateResult: null,
      created: null,
      error: null,
      timing: {
        connectStart: Date.now(),
        connectEnd: null,
        authEnd: null,
        joinOrCreateEnd: null,
      },
    };

    const timeout = setTimeout(() => {
      ws.close();
      results.error = 'TIMEOUT';
      resolve(results);
    }, 10000);

    ws.on('open', () => {
      results.connected = true;
      results.timing.connectEnd = Date.now();
      
      // 发送鉴权请求（使用不同的 userId 避免踢人）
      ws.send(JSON.stringify({
        msgId: MessageId.AUTH_REQ,
        payload: { token: `user_client${clientId}` },
      }));
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        
        if (msg.msgId === MessageId.AUTH_RES) {
          results.timing.authEnd = Date.now();
          if (msg.payload.success) {
            results.authenticated = true;
            
            // 发送 joinOrCreate 请求
            ws.send(JSON.stringify({
              msgId: MessageId.JOIN_OR_CREATE_REQ,
              payload: {
                roomId: ROOM_ID,
                gameType: GAME_TYPE,
                maxPlayers: 10,
                waitTimeout: 5000,
              },
            }));
          } else {
            results.error = msg.payload.error;
            clearTimeout(timeout);
            ws.close();
            resolve(results);
          }
        } else if (msg.msgId === MessageId.JOIN_OR_CREATE_RES) {
          results.timing.joinOrCreateEnd = Date.now();
          results.joinOrCreateResult = msg.payload.success ? 'SUCCESS' : 'FAILED';
          results.created = msg.payload.created;
          results.roomInfo = msg.payload.roomInfo;
          results.error = msg.payload.error;
          
          clearTimeout(timeout);
          ws.close();
          resolve(results);
        }
      } catch (e) {
        console.error(`Client ${clientId} parse error:`, e.message);
      }
    });

    ws.on('error', (err) => {
      results.error = err.message;
      clearTimeout(timeout);
      resolve(results);
    });

    ws.on('close', () => {
      if (!results.joinOrCreateResult && !results.error) {
        results.error = 'CONNECTION_CLOSED';
      }
      clearTimeout(timeout);
      resolve(results);
    });
  });
}

async function main() {
  console.log('='.repeat(60));
  console.log('JoinOrCreate 并发测试');
  console.log('='.repeat(60));
  console.log(`WebSocket URL: ${WS_URL}`);
  console.log(`并发客户端数: ${CONCURRENT_CLIENTS}`);
  console.log(`房间ID: ${ROOM_ID}`);
  console.log(`游戏类型: ${GAME_TYPE}`);
  console.log('='.repeat(60));

  const startTime = Date.now();

  // 并发启动所有客户端
  console.log('\n启动并发客户端...\n');
  const promises = [];
  for (let i = 1; i <= CONCURRENT_CLIENTS; i++) {
    promises.push(createClient(i));
  }

  const results = await Promise.all(promises);
  const endTime = Date.now();

  // 统计结果
  console.log('\n' + '='.repeat(60));
  console.log('测试结果');
  console.log('='.repeat(60));

  let successCount = 0;
  let creatorCount = 0;
  let joinerCount = 0;
  let failedCount = 0;

  for (const result of results) {
    const duration = result.timing.joinOrCreateEnd 
      ? result.timing.joinOrCreateEnd - result.timing.connectStart 
      : 'N/A';
    
    const status = result.joinOrCreateResult === 'SUCCESS' 
      ? (result.created ? '✓ 创建者' : '✓ 加入者')
      : `✗ 失败: ${result.error}`;

    console.log(`客户端 ${result.clientId}: ${status} (耗时: ${duration}ms)`);

    if (result.joinOrCreateResult === 'SUCCESS') {
      successCount++;
      if (result.created) {
        creatorCount++;
      } else {
        joinerCount++;
      }
    } else {
      failedCount++;
    }
  }

  console.log('\n' + '-'.repeat(60));
  console.log('统计:');
  console.log(`  总请求数: ${CONCURRENT_CLIENTS}`);
  console.log(`  成功数: ${successCount}`);
  console.log(`  - 创建者: ${creatorCount}`);
  console.log(`  - 加入者: ${joinerCount}`);
  console.log(`  失败数: ${failedCount}`);
  console.log(`  总耗时: ${endTime - startTime}ms`);
  console.log('='.repeat(60));

  // 验证结果
  const testPassed = 
    creatorCount === 1 && 
    joinerCount === CONCURRENT_CLIENTS - 1 && 
    failedCount === 0;

  if (testPassed) {
    console.log('\n✅ 测试通过！');
    console.log('  - 只有一个客户端成功创建了房间');
    console.log('  - 其他客户端都成功等待并加入了房间');
    process.exit(0);
  } else {
    console.log('\n❌ 测试失败！');
    if (creatorCount !== 1) {
      console.log(`  - 期望1个创建者，实际${creatorCount}个`);
    }
    if (joinerCount !== CONCURRENT_CLIENTS - 1) {
      console.log(`  - 期望${CONCURRENT_CLIENTS - 1}个加入者，实际${joinerCount}个`);
    }
    if (failedCount > 0) {
      console.log(`  - 有${failedCount}个请求失败`);
    }
    process.exit(1);
  }
}

main().catch(console.error);

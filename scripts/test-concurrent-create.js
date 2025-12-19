/**
 * 并发创建房间测试
 * 测试多个用户同时创建相同房间号时是否会出现重复创建
 */

require('dotenv').config();
const WebSocket = require('ws');

const WS_URL = process.env.WS_URL || 'ws://localhost:18080/ws';
const ROOM_ID = 'concurrent-test-room';
const NUM_CLIENTS = 5; // 并发客户端数量

const MessageId = {
  AUTH_REQ: 1001,
  AUTH_RES: 1002,
  CREATE_ROOM_REQ: 2001,
  CREATE_ROOM_RES: 2002,
  ERROR: 5000,
};

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createClient(clientId) {
  return new Promise((resolve) => {
    const token = `user_client_${clientId}`;
    const ws = new WebSocket(WS_URL);
    let result = { clientId, success: null, error: null, roomId: null };

    ws.on('open', async () => {
      console.log(`[Client ${clientId}] Connected`);
      
      // 认证
      ws.send(JSON.stringify({ msgId: MessageId.AUTH_REQ, payload: { token }, seq: 1 }));
    });

    ws.on('message', async (data) => {
      const msg = JSON.parse(data.toString());
      
      if (msg.msgId === MessageId.AUTH_RES) {
        console.log(`[Client ${clientId}] Authenticated`);
        
        // 等待一小段随机时间，模拟真实并发
        await sleep(Math.random() * 100);
        
        // 同时创建相同房间
        console.log(`[Client ${clientId}] Creating room: ${ROOM_ID}`);
        ws.send(JSON.stringify({ 
          msgId: MessageId.CREATE_ROOM_REQ, 
          payload: { roomId: ROOM_ID, gameType: 'echo' },
          seq: 2 
        }));
      }
      
      if (msg.msgId === MessageId.CREATE_ROOM_RES) {
        if (msg.payload.roomId) {
          result.success = true;
          result.roomId = msg.payload.roomId;
          console.log(`[Client ${clientId}] ✓ Room created: ${msg.payload.roomId}`);
        } else {
          result.success = false;
          result.error = msg.payload.error;
          console.log(`[Client ${clientId}] ✗ Failed: ${msg.payload.error}`);
        }
        ws.close();
        resolve(result);
      }
      
      if (msg.msgId === MessageId.ERROR) {
        result.success = false;
        result.error = msg.payload.error;
        console.log(`[Client ${clientId}] ✗ Error: ${msg.payload.error}`);
        ws.close();
        resolve(result);
      }
    });

    ws.on('error', (err) => {
      result.error = err.message;
      resolve(result);
    });

    // 超时处理
    setTimeout(() => {
      if (result.success === null) {
        result.error = 'TIMEOUT';
        ws.close();
        resolve(result);
      }
    }, 5000);
  });
}

async function main() {
  console.log(`\n=== Concurrent Room Creation Test ===`);
  console.log(`Room ID: ${ROOM_ID}`);
  console.log(`Clients: ${NUM_CLIENTS}\n`);

  // 同时启动所有客户端
  const promises = [];
  for (let i = 1; i <= NUM_CLIENTS; i++) {
    promises.push(createClient(i));
  }

  const results = await Promise.all(promises);

  // 分析结果
  console.log('\n=== Results ===');
  const successes = results.filter(r => r.success === true);
  const failures = results.filter(r => r.success === false);

  console.log(`Successful creates: ${successes.length}`);
  console.log(`Failed creates: ${failures.length}`);

  if (successes.length === 1) {
    console.log('\n✓ PASS: Only one client successfully created the room');
  } else if (successes.length === 0) {
    console.log('\n✗ FAIL: No client created the room');
  } else {
    console.log('\n✗ FAIL: Multiple clients created the same room!');
    console.log('This indicates a race condition!');
  }

  // 详细结果
  console.log('\nDetails:');
  results.forEach(r => {
    console.log(`  Client ${r.clientId}: ${r.success ? 'SUCCESS' : 'FAILED'} ${r.error || ''}`);
  });
}

main();

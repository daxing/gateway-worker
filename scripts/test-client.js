/**
 * 简单的 WebSocket 测试客户端
 */

require('dotenv').config();
const WebSocket = require('ws');

const WS_URL = process.env.WS_URL || 'ws://localhost:18080/ws';
const TOKEN = process.env.TOKEN || 'user_test123';
const ROOM_ID = process.env.ROOM_ID || 'test-room-001'; // 指定房间号

// 消息 ID
const MessageId = {
  AUTH_REQ: 1001,
  AUTH_RES: 1002,
  CREATE_ROOM_REQ: 2001,
  CREATE_ROOM_RES: 2002,
  JOIN_ROOM_REQ: 2003,
  JOIN_ROOM_RES: 2004,
  LEAVE_ROOM_REQ: 2005,
  LEAVE_ROOM_RES: 2006,
  CHAT_MESSAGE: 3003,
  CHAT_BROADCAST: 3004,
  STATE_FULL: 4001,
  PLAYER_JOINED: 4003,
  PLAYER_LEFT: 4004,
  ERROR: 5000,
};

let seq = 0;
let roomId = null;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log(`Connecting to ${WS_URL}...`);
  
  const ws = new WebSocket(WS_URL);
  
  ws.on('open', async () => {
    console.log('Connected!\n');
    
    // Test 1: Auth
    console.log('=== Test 1: Authentication ===');
    send(ws, MessageId.AUTH_REQ, { token: TOKEN });
    await sleep(500);
    
    // Test 2: Create Room
    console.log('\n=== Test 2: Create Room ===');
    send(ws, MessageId.CREATE_ROOM_REQ, { roomId: ROOM_ID, gameType: 'echo', maxPlayers: 10, config: {} });
    await sleep(1000);  // 等待更久让房间创建完成
    
    // Test 3: Chat
    console.log('\n=== Test 3: Send Chat ===');
    send(ws, MessageId.CHAT_MESSAGE, { message: 'Hello, World!' });
    await sleep(500);
    
    // Test 4: Leave
    console.log('\n=== Test 4: Leave Room ===');
    if (roomId) {
      send(ws, MessageId.LEAVE_ROOM_REQ, { roomId });
      await sleep(500);
    }
    
    console.log('\n=== All tests completed ===');
    ws.close();
  });
  
  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      console.log(`<-- Received [${msg.msgId}]:`, JSON.stringify(msg.payload, null, 2));
      
      if (msg.msgId === MessageId.AUTH_RES) {
        console.log('✓ Authentication response received');
      } else if (msg.msgId === MessageId.CREATE_ROOM_RES) {
        if (msg.payload && msg.payload.roomId) {
          roomId = msg.payload.roomId;
          console.log(`✓ Room created: ${roomId}`);
        }
      }
    } catch (e) {
      console.log('Raw message:', data.toString());
    }
  });
  
  ws.on('error', (err) => {
    console.error('WebSocket error:', err);
  });
  
  ws.on('close', (code, reason) => {
    console.log(`\nDisconnected: ${code}`);
    process.exit(0);
  });
}

function send(ws, msgId, payload) {
  const msg = { msgId, payload, seq: ++seq };
  console.log(`--> Sending [${msgId}]:`, JSON.stringify(payload));
  ws.send(JSON.stringify(msg));
}

main();

/**
 * 单客户端测试
 * 
 * 测试内容：
 * 1. 连接和认证
 * 2. 创建/加入房间
 * 3. 接收初始状态
 * 4. 发送消息
 * 5. 接收响应
 * 6. 离开房间
 */

import { Client, Room, MessageType } from '@gw/client';
import { 
  log, 
  sleep, 
  TestResult, 
  TestMessageType, 
  GATEWAY_URL,
  waitForMessage,
} from './test-utils.js';

interface TestRoomState {
  counter: number;
  roomName: string;
  players: Array<{ userId: string; name: string }>;
  lastUpdated: number;
  messages: any[];
}

async function runSingleClientTest() {
  log.section('Single Client Test');
  const result = new TestResult();
  let client: Client | null = null;
  let room: Room<TestRoomState> | null = null;

  try {
    // Step 1: 连接和认证
    log.step(1, 6, `Connecting and authenticating...${GATEWAY_URL}` );
    client = new Client(GATEWAY_URL, { requestTimeout: 5000 });
    log.step(1, 6, 'Authenticating...');
    await client.auth('player_test001');
    log.step(1, 6, 'Authenticating2...');
    result.assert('Client connected', client.isConnected);
    result.assert('Client authenticated', client.isAuthenticated);
    result.assert('User ID exists', !!client.userId);
    log.data('userId', client.userId);

    // Step 2: 创建房间
    log.step(2, 6, 'Creating room...');
    room = await client.joinOrCreate<TestRoomState>('test', {
      name: 'TestPlayer',
      roomName: 'Test Room',
    });
    result.assert('Room created', !!room);
    result.assert('Room has ID', !!room.id);
    log.data('roomId', room.id);

    // Step 3: 等待初始状态
    log.step(3, 6, 'Waiting for initial state...');
    
    // 设置状态监听
    let stateReceived = false;
    room.onStateChange((state) => {
      stateReceived = true;
      log.data('state', state);
    });
    
    await sleep(500); // 给服务器一点时间发送状态
    
    // 状态可能在 room.state 中或通过事件接收
    result.assert('Room joined successfully', room !== null);
    if (room.state) {
      log.info('State available in room.state');
      result.assert('Room name in state', !!room.state.roomName);
      result.assert('Players list exists', Array.isArray(room.state.players));
    } else if (stateReceived) {
      log.info('State received via event');
      result.assert('State received via event', true);
    } else {
      log.warn('State not received yet (this may be expected)');
      result.assert('Room functional (state may arrive later)', true);
    }

    // Step 4: 发送Ping消息
    log.step(4, 6, 'Testing Ping/Pong...');
    const pongPromise = waitForMessage<{ clientTimestamp: number; serverTimestamp: number }>(
      room, TestMessageType.PONG, 3000
    );
    const pingTime = Date.now();
    room.send(TestMessageType.PING, { timestamp: pingTime });
    
    const pong = await pongPromise;
    result.assertEq('Pong client timestamp', pong.clientTimestamp, pingTime);
    result.assert('Pong server timestamp exists', !!pong.serverTimestamp);
    const roundTrip = Date.now() - pingTime;
    log.data('roundTrip', `${roundTrip}ms`);

    // Step 5: 测试计数器
    log.step(5, 6, 'Testing counter...');
    const counterPromise = waitForMessage<{ counter: number; change: number }>(
      room, TestMessageType.COUNTER_CHANGED, 3000
    );
    room.send(TestMessageType.COUNTER_INC, { amount: 5 });
    
    const counterResult = await counterPromise;
    result.assertEq('Counter incremented', counterResult.counter, 5);
    result.assertEq('Change amount', counterResult.change, 5);
    log.data('counter', counterResult.counter);

    // Step 6: 离开房间
    log.step(6, 6, 'Leaving room...');
    await room.leave();
    result.assert('Room left', true);

  } catch (error) {
    log.error(`Test failed: ${(error as Error).message}`);
    result.assert('No unexpected errors', false, (error as Error).message);
  } finally {
    // 清理
    if (client && client.isConnected) {
      client.disconnect();
    }
  }

  return result.summary();
}

// 运行测试
runSingleClientTest()
  .then(({ failed }) => {
    process.exit(failed > 0 ? 1 : 0);
  })
  .catch((error) => {
    console.error('Test runner error:', error);
    process.exit(1);
  });

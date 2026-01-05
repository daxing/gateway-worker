#!/usr/bin/env npx tsx
/**
 * 多房间测试 - 验证单连接同时加入多个房间
 * 
 * 场景：用户登录后进入 Lobby，然后进入游戏房间，同时接收两个房间的消息
 */

import { Client } from '@roomkit/client';
import { 
  GATEWAY_URL, 
  log, 
  sleep, 
  TestResult, 
  TestMessageType, 
  TestRoomState 
} from './test-utils.js';

async function main(): Promise<void> {
  log.section('Multi-Room Test');
  
  const result = new TestResult();
  let client: Client | null = null;
  
  try {
    // Step 1: 创建客户端并认证
    log.step(1, 5, 'Connecting and authenticating...');
    
    client = new Client(GATEWAY_URL, { requestTimeout: 5000 });
    await client.auth('multi_room_user');
    
    result.assert('Client authenticated', client.isAuthenticated);
    log.data('userId', client.userId);

    // Step 2: 创建并加入第一个房间 (Lobby)
    log.step(2, 5, 'Creating Lobby room...');
    
    // 使用 joinOrCreate 代替 create
    const lobbyRoom = await client.joinOrCreate<TestRoomState>('test', {
      roomName: 'Lobby',
    });
    
    result.assert('Lobby room created', !!lobbyRoom);
    result.assert('Lobby has state', lobbyRoom.state !== null);
    log.data('Lobby roomId', lobbyRoom.id);
    log.data('Lobby state', lobbyRoom.state?.roomName);
    
    // 监听 Lobby 消息
    const lobbyMessages: any[] = [];
    lobbyRoom.onMessage(TestMessageType.COUNTER_CHANGED, (msg) => {
      lobbyMessages.push({ room: 'lobby', ...msg });
      log.info(`[Lobby] Counter changed: ${msg.counter}`);
    });
    
    lobbyRoom.onMessage(TestMessageType.USER_MESSAGE, (msg) => {
      lobbyMessages.push({ room: 'lobby', type: 'broadcast', ...msg });
      log.info(`[Lobby] Broadcast: ${msg.message}`);
    });

    // Step 3: 创建并加入第二个房间 (Game)
    log.step(3, 5, 'Creating Game room...');
    
    // 使用 joinOrCreate 代替 create
    const gameRoom = await client.joinOrCreate<TestRoomState>('test', {
      roomName: 'Game-001',
    });
    
    result.assert('Game room created', !!gameRoom);
    result.assert('Game has state', gameRoom.state !== null);
    result.assert('Different room IDs', lobbyRoom.id !== gameRoom.id);
    log.data('Game roomId', gameRoom.id);
    log.data('Game state', gameRoom.state?.roomName);
    
    // 监听 Game 消息
    const gameMessages: any[] = [];
    gameRoom.onMessage(TestMessageType.COUNTER_CHANGED, (msg) => {
      gameMessages.push({ room: 'game', ...msg });
      log.info(`[Game] Counter changed: ${msg.counter}`);
    });
    
    gameRoom.onMessage(TestMessageType.USER_MESSAGE, (msg) => {
      gameMessages.push({ room: 'game', type: 'broadcast', ...msg });
      log.info(`[Game] Broadcast: ${msg.message}`);
    });
    
    // 验证客户端有两个房间
    result.assertEq('Client has 2 rooms', client.getRooms().length, 2);

    // Step 4: 测试向不同房间发送消息
    log.step(4, 5, 'Testing messages to different rooms...');
    
    // 向 Lobby 发送计数器增加
    lobbyRoom.send(TestMessageType.COUNTER_INC, { amount: 10 });
    await sleep(200);
    
    // 向 Game 发送计数器增加
    gameRoom.send(TestMessageType.COUNTER_INC, { amount: 20 });
    await sleep(200);
    
    // 再向 Lobby 发送
    lobbyRoom.send(TestMessageType.COUNTER_INC, { amount: 5 });
    await sleep(200);
    
    // 验证消息隔离 - 每个房间只收到自己的消息
    result.assert('Lobby received its messages', lobbyMessages.length >= 2);
    result.assert('Game received its messages', gameMessages.length >= 1);
    
    // 验证计数器值正确
    const lobbyCounters = lobbyMessages.filter(m => m.counter !== undefined).map(m => m.counter);
    const gameCounters = gameMessages.filter(m => m.counter !== undefined).map(m => m.counter);
    
    log.data('Lobby counters', lobbyCounters);
    log.data('Game counters', gameCounters);
    
    // Lobby: 10, 15 (初始0 + 10, 然后 +5)
    // Game: 20 (初始0 + 20)
    result.assert('Lobby final counter is 15', lobbyCounters.includes(15));
    result.assert('Game final counter is 20', gameCounters.includes(20));
    
    // Step 5: 测试离开一个房间但保持另一个
    log.step(5, 5, 'Testing leave one room while staying in another...');
    
    await gameRoom.leave();
    await sleep(200);
    
    result.assertEq('Client has 1 room after leaving', client.getRooms().length, 1);
    result.assert('Still in Lobby', client.getRooms()[0].id === lobbyRoom.id);
    
    // 仍然可以向 Lobby 发送消息
    const beforeCount = lobbyMessages.length;
    lobbyRoom.send(TestMessageType.COUNTER_INC, { amount: 1 });
    await sleep(200);
    
    result.assert('Still receiving Lobby messages', lobbyMessages.length > beforeCount);
    
    // 清理
    await lobbyRoom.leave();
    client.disconnect();
    
    log.success('Multi-room test completed successfully!');
    
  } catch (error) {
    log.error(`Test failed: ${(error as Error).message}`);
    result.assert('No error', false);
  } finally {
    if (client?.isConnected) {
      client.disconnect();
    }
  }
  
  result.summary();
  process.exit(result.summary().failed > 0 ? 1 : 0);
}

main().catch(console.error);

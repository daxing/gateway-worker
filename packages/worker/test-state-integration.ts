/**
 * 测试 @gw/state 与 GameRoom 集成
 */

import 'reflect-metadata';
import { State, Field, MapField } from '@gw/state';
import { GameRoom } from '@gw/worker';
import { ClientProxy } from '@gw/worker/dist/src/room/client-proxy.js';

// 测试状态定义
class Player {
  @Field('string') name: string = '';
  @Field('number') score: number = 0;
}

class TestGameState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @Field('string') phase: string = 'waiting';
  @Field('number') round: number = 0;
  
  constructor() {
    super();
    this.startTracking();
  }
}

// 测试 Room
class TestRoom extends GameRoom<TestGameState> {
  constructor() {
    super('test-room', 'test-game', 4);
    this.state = new TestGameState();
    this.setStateSyncInterval(100); // 100ms 同步一次
  }
  
  async onCreate(options: any) {
    console.log('[TestRoom] Created');
  }
  
  async onJoin(client: ClientProxy, options: any) {
    console.log('[TestRoom] Player joined:', client.userId);
    
    const player = new Player();
    player.name = options.name || `Player${this.players.size}`;
    player.score = 0;
    
    this.state!.players.set(client.userId, player);
  }
  
  async onLeave(client: ClientProxy, reason: string) {
    console.log('[TestRoom] Player left:', client.userId, reason);
    this.state!.players.delete(client.userId);
  }
  
  async onMessage(client: ClientProxy, msgId: number, payload: any) {
    console.log('[TestRoom] Message:', msgId, payload);
    
    const player = this.state!.players.get(client.userId);
    if (player) {
      player.score += 10;
    }
  }
  
  async onDispose() {
    console.log('[TestRoom] Disposed');
  }
}

// 运行测试
(async () => {
  console.log('=== GameRoom + @gw/state Integration Test ===\n');

  const room = new TestRoom();
  await room.onCreate({});

  console.log('1. Room created');
  console.log('   State phase:', room['state']?.phase);
  console.log('   State round:', room['state']?.round);

// 模拟玩家客户端
  const mockClient1: ClientProxy = {
    userId: 'user1',
    gatewayId: 'gw1',
    connectionId: 'conn1',
    roomId: 'test-room',
    send: async (msgId, payload) => {
      console.log('   [Mock Client 1] Received:', msgId, JSON.stringify(payload).substring(0, 100));
    },
  } as any;

  const mockClient2: ClientProxy = {
    userId: 'user2',
    gatewayId: 'gw1',
    connectionId: 'conn2',
    roomId: 'test-room',
    send: async (msgId, payload) => {
      console.log('   [Mock Client 2] Received:', msgId, JSON.stringify(payload).substring(0, 100));
    },
  } as any;

  console.log('\n2. Adding mock clients');
  room.addPlayer(mockClient1, { userId: 'user1', nickname: 'Alice' });
  await room.onJoin(mockClient1, { name: 'Alice' });

  room.addPlayer(mockClient2, { userId: 'user2', nickname: 'Bob' });
  await room.onJoin(mockClient2, { name: 'Bob' });

  console.log('   Players in state:', room['state']?.players.size);

  // 修改状态
  console.log('\n3. Modifying state');
  room['state']!.phase = 'playing';
  room['state']!.round = 1;

  const player1 = room['state']!.players.get('user1');
  if (player1) {
    player1.score = 50;
  }

  console.log('   Phase:', room['state']?.phase);
  console.log('   Round:', room['state']?.round);
  console.log('   Player1 score:', player1?.score);

  // 检查变化
  const hasChanges = room['state']?.hasChanges();
  const patches = room['state']?.getPatches();
  console.log('\n4. State changes');
  console.log('   Has changes:', hasChanges);
  console.log('   Patches count:', patches?.length);
  patches?.slice(0, 3).forEach((patch, i) => {
    console.log(`   [${i}] ${patch.op} ${patch.path} = ${JSON.stringify(patch.value).substring(0, 50)}`);
  });

  // 测试状态编码
  console.log('\n5. State encoding');
  const encoded = room['state']?.encode(true);
  console.log('   Encoded size:', encoded?.data.length, 'bytes');
  console.log('   Compressed:', encoded?.compressed);

  // 发送完整状态
  console.log('\n6. Sending full state to clients');
  await room.sendFullState('user1');
  await room.sendFullState('user2');

  // 清除变化并做新的修改
  console.log('\n7. Clearing changes and making new modifications');
  room['state']?.clearChanges();
  console.log('   Has changes after clear:', room['state']?.hasChanges());

  const player2 = room['state']!.players.get('user2');
  if (player2) {
    player2.score = 100;
  }

  console.log('   New changes:', room['state']?.hasChanges());
  console.log('   New patches count:', room['state']?.getPatches().length);

  console.log('\n=== Test Completed Successfully! ===');

  process.exit(0);
})();

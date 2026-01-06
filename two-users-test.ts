import { Client } from './packages/client/src/index.js';

async function twoUsersTest() {
  // 创建 Alice
  const alice = new Client('ws://localhost:27100/ws');
  console.log('[Alice] Connecting...');
  await alice.connect();
  await alice.auth('test-alice');
  console.log('[Alice] Authenticated');
  
  const aliceRoom = await alice.joinOrCreate('chat', { roomId: 'two-user-room' });
  console.log('[Alice] Joined room:', aliceRoom.id);
  
  // 短暂延迟
  await new Promise(r => setTimeout(r, 500));
  
  // 创建 Bob
  const bob = new Client('ws://localhost:27100/ws');
  console.log('[Bob] Connecting...');
  await bob.connect();
  await bob.auth('test-bob');
  console.log('[Bob] Authenticated');
  
  console.log('[Bob] Joining room...');
  const bobRoom = await bob.joinOrCreate('chat', { roomId: 'two-user-room' });
  console.log('[Bob] Joined room:', bobRoom.id);
  
  console.log('✅ Both users joined successfully!');
  
  await aliceRoom.leave();
  await bobRoom.leave();
  alice.disconnect();
  bob.disconnect();
  process.exit(0);
}

twoUsersTest().catch(error => {
  console.error('❌ Test failed:', error.message);
  process.exit(1);
});

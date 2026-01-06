import { Client } from './packages/client/src/index.js';

async function simpleTest() {
  const client = new Client('ws://localhost:27100/ws');
  
  console.log('1. Connecting...');
  await client.connect();
  console.log('2. Connected');
  
  console.log('3. Authenticating...');
  await client.auth('test-alice');
  console.log('4. Authenticated, userId:', client.userId);
  
  console.log('5. Creating/Joining room...');
  const room = await client.joinOrCreate('chat', { roomId: 'simple-test-room' });
  console.log('6. Joined room:', room.id);
  
  console.log('✅ Test passed!');
  await room.leave();
  client.disconnect();
  process.exit(0);
}

simpleTest().catch(error => {
  console.error('❌ Test failed:', error.message);
  process.exit(1);
});

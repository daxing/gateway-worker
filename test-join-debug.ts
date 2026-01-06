import { Client } from './packages/client/src/index.js';

async function test() {
  const client = new Client('ws://localhost:27100/ws');
  
  try {
    console.log('Connecting...');
    await client.connect();
    console.log('Connected');
    
    console.log('Authenticating...');
    await client.auth('test-token-debug');
    console.log('Authenticated, userId:', client.userId);
    
    console.log('Joining or creating room...');
    const room = await client.joinOrCreate('chat', { roomId: 'debug-room' });
    console.log('Joined room:', room.id);
    
    console.log('Test passed!');
    process.exit(0);
  } catch (error) {
    console.error('Test failed:', error);
    process.exit(1);
  }
}

test();

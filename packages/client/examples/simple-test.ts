/**
 * Simple Test Client for @roomkit/client SDK
 * 
 * This is a basic example showing how to use the SDK to connect,
 * authenticate, and interact with a room.
 */

import { Client, Room } from '../src/index';

interface TestGameState {
  players: Array<{
    id: string;
    name: string;
    score: number;
  }>;
  status: 'waiting' | 'playing' | 'finished';
  timestamp: number;
}

async function main() {
  console.log('🎮 Gateway-Worker Client SDK Test\n');

  // 1. Create client
  const client = new Client('ws://localhost:27100/ws', {
    autoReconnect: true,
    reconnectDelay: 1000,
    maxReconnectAttempts: 5,
  });

  // Monitor connection state
  client.onStateChange((state) => {
    console.log('📡 Connection state:', state);
  });

  try {
    // 2. Authenticate
    console.log('🔐 Authenticating...');
    await client.auth('test-token-' + Date.now());
    console.log('✅ Authenticated as:', client.userId);

    // 3. Join or create a room
    console.log('\n🏠 Joining room...');
    const room = await client.joinOrCreate<TestGameState>('test-room', {
      maxPlayers: 4,
      customOption: 'value',
    });
    console.log('✅ Joined room:', room.id);

    // 4. Set up event listeners
    setupRoomListeners(room);

    // 5. Send some test messages
    await simulateGameplay(room);

    // 6. Wait a bit then leave
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    console.log('\n👋 Leaving room...');
    await room.leave();
    console.log('✅ Left room successfully');

    // 7. Disconnect
    await new Promise(resolve => setTimeout(resolve, 500));
    client.disconnect();
    console.log('✅ Disconnected');

  } catch (error) {
    console.error('❌ Error:', error);
    client.disconnect();
    process.exit(1);
  }
}

function setupRoomListeners(room: Room<TestGameState>) {
  // Listen to state changes
  room.onStateChange((state) => {
    console.log('📊 State updated:', JSON.stringify(state, null, 2));
  });

  // Listen to join event
  room.onJoin(() => {
    console.log('🎉 Successfully joined the room!');
  });

  // Listen to leave event
  room.onLeave((code) => {
    console.log('👋 Left room with code:', code);
  });

  // Listen to errors
  room.onError((code, message) => {
    console.error('❌ Room error:', code, message);
  });

  // Listen to custom messages
  room.onMessage('player_joined', (data) => {
    console.log('👤 Player joined:', data);
  });

  room.onMessage('player_left', (data) => {
    console.log('👤 Player left:', data);
  });

  room.onMessage('game_started', (data) => {
    console.log('🎮 Game started:', data);
  });
}

async function simulateGameplay(room: Room<TestGameState>) {
  console.log('\n🎲 Simulating gameplay...\n');

  // Send player ready
  console.log('→ Sending player ready');
  room.send('player_ready', { ready: true });
  await delay(500);

  // Send some actions
  console.log('→ Sending action 1');
  room.send('player_action', {
    type: 'move',
    position: { x: 10, y: 20 },
  });
  await delay(500);

  console.log('→ Sending action 2');
  room.send('player_action', {
    type: 'attack',
    target: 'enemy1',
  });
  await delay(500);

  // Request-response pattern
  console.log('→ Sending request for game info');
  try {
    const response = await room.request('get_info', {});
    console.log('← Received response:', response);
  } catch (error) {
    console.log('← Request timed out or failed');
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Run the test
main().catch(console.error);

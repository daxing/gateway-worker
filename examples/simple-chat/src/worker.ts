import 'dotenv/config';
import { createWorker } from '@roomkit/worker';
import { ChatRoom } from './chat-room';
import { GameRoom } from './game-room';

async function main() {
  const worker = await createWorker({
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
    },
    rooms: {
      chat: ChatRoom,
      game: GameRoom,
    },
  });

  await worker.listen();
  console.log('🔧 Worker is running');
  console.log(`📦 Registered rooms: ${worker.gameTypes.join(', ')}`);
  console.log('   - chat: JSON state sync (simple, good for chat/lobby)');
  console.log('   - game: JSON state sync (battle room demo)');
  console.log(`🔧 Admin API: http://localhost:${worker.adminPort}`);
}

main().catch(console.error);

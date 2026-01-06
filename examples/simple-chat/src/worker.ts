import 'dotenv/config';
import { createWorker } from '@roomkit/worker';
import { ChatRoom } from './chat-room';
import { BattleRoom } from './game-room';

async function main() {
  const worker = await createWorker({
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
    },
    rooms: {
      chat: ChatRoom,      // JSON 状态同步示例
      game: BattleRoom,    // @roomkit/state 二进制状态同步示例
    },
  });

  await worker.listen();
  console.log('🔧 Worker is running');
  console.log(`📦 Registered rooms: ${worker.gameTypes.join(', ')}`);
  console.log('   - chat: JSON state sync (simple, good for chat/lobby)');
  console.log('   - game: Binary state sync with @roomkit/state (high-performance)');
  console.log(`🔧 Admin API: http://localhost:${worker.adminPort}`);
}

main().catch(console.error);

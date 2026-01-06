import 'reflect-metadata';
import 'dotenv/config';
import { createWorker } from '@roomkit/worker';
import { ChatRoom } from './rooms/ChatRoom.js';

async function main() {
  const worker = await createWorker({
    id: 'worker-1',
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
    },
    rooms: {
      chat: ChatRoom,
    },
    admin: {
      port: 28200,
    },
  });

  await worker.listen();
  console.log(`✓ Worker listening on admin port 28200`);
}

main().catch(console.error);

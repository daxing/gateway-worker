import 'reflect-metadata';
import 'dotenv/config';
import { createWorker } from '@roomkit/worker';
import { MyRoom } from './rooms/MyRoom.js';


async function main() {
  const worker = await createWorker({
    id: "worker-1",
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
    },
    rooms: {
      my_room: MyRoom,
    },
    admin: {
      port: 28200,
    },
  });

  await worker.listen();
  console.log(`✓ Worker listening on admin port 28200`);
}

main().catch(console.error);

import 'reflect-metadata';
import 'dotenv/config';
import { createWorker } from '@roomkit/worker';
import { TicTacToeRoom } from './rooms/TicTacToeRoom.js';
import { StateExampleRoom } from './rooms/StateExampleRoom.js';

async function main() {
  const worker = await createWorker({
    id: 'worker-1',
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
    },
    rooms: {
      tictactoe: TicTacToeRoom,
      state_example: StateExampleRoom,
    },
    admin: {
      port: 28200,
    },
  });

  await worker.listen();
  console.log(`✓ Worker listening on admin port 28200`);
}

main().catch(console.error);

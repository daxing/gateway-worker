import 'reflect-metadata';
import { createWorker } from '@roomkit/worker';
import { TicTacToeRoom } from './rooms/TicTacToeRoom.js';

async function main() {
  const worker = await createWorker({
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
    },
    rooms: [
      { name: 'tictactoe', room: TicTacToeRoom }
    ],
    admin: {
      port: 28200,
    },
  });

  await worker.listen();
  console.log(`✓ Worker listening on admin port 28200`);
}

main().catch(console.error);

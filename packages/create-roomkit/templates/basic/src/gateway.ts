import 'reflect-metadata';
import 'dotenv/config';
import { createGateway } from '@roomkit/gateway';

async function main() {
  const gateway = await createGateway({
    id: 'gateway-1',
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
    },
    ws: {
      port: 27100,
    },
    admin: {
      port: 27200,
    },
  });

  await gateway.listen();
  console.log(`✓ Gateway listening on ws://localhost:${gateway.wsPort}`);
  console.log(`✓ Admin API on http://localhost:27200`);
}

main().catch(console.error);

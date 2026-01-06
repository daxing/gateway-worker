import 'dotenv/config';
import { createGateway } from '@roomkit/gateway';

async function main() {
  const gateway = await createGateway({
    port: 27100,  // 使用简化的 port 参数
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
    },
    rateLimit: {
      connections: 3000,
      messages: 100,
    },
  });

  await gateway.listen();
  console.log('🚀 Gateway is running');
  console.log(`📡 WebSocket: ws://localhost:${gateway.wsPort}`);
  console.log(`🔧 Admin API: http://localhost:${gateway.adminPort}`);
}

main().catch(console.error);

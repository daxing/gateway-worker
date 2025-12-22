/**
 * Blackjack Example - Gateway Server
 * 
 * This demonstrates how to start a Gateway server using the framework.
 * Use environment variables to configure different instances.
 */

import 'dotenv/config';  // Load .env file
import { createGateway } from '@gw/gateway';

async function main() {
  const gateway = await createGateway({
    // Gateway ID - can be specified or auto-generated
    id: process.env.GATEWAY_ID,
    
    // Redis configuration - can be URL string or object
    redis: process.env.REDIS_URL || {
      host: process.env.GW_REDIS_HOST || 'localhost',
      port: parseInt(process.env.GW_REDIS_PORT || '6379'),
      password: process.env.GW_REDIS_PASSWORD,
    },
    
    // WebSocket configuration
    ws: {
      port: parseInt(process.env.GW_GATEWAY_PORT || '27100'),
      maxConnections: parseInt(process.env.GW_MAX_CONNECTIONS || '1000'),
      heartbeatInterval: parseInt(process.env.GW_HEARTBEAT_INTERVAL || '30000'),
      heartbeatTimeout: parseInt(process.env.GW_HEARTBEAT_TIMEOUT || '90000'),
    },
    
    // Rate limiting - higher limits for stress testing
    rateLimit: {
      connections: parseInt(process.env.GW_CONNECTION_RATE_LIMIT || '300'),  // 提高连接限制
      messages: parseInt(process.env.GW_MESSAGE_RATE_LIMIT || '100'),
      burst: parseInt(process.env.GW_MESSAGE_BURST_LIMIT || '200'),
      global: parseInt(process.env.GW_GLOBAL_MESSAGE_RATE_LIMIT || '100000'),
    },
    
    // Admin API
    admin: {
      port: parseInt(process.env.GW_GATEWAY_ADMIN_PORT || '27200'),
      enabled: (process.env.ADMIN_ENABLED || 'true') === 'true',
    },
  });

  await gateway.listen();
  
  const instanceName = process.env.GATEWAY_NAME || 'Gateway';
  console.log(`
╔════════════════════════════════════════════════════════════╗
║  🎰 ${instanceName.padEnd(51)} ║
╠════════════════════════════════════════════════════════════╣
║  Gateway ID:    ${gateway.id.padEnd(40)}║
║  WebSocket:     ws://localhost:${String(gateway.wsPort).padEnd(27)}║
║  Admin API:     http://localhost:${String(gateway.adminPort).padEnd(25)}║
║  Rate Limits:   ${process.env.CONNECTION_RATE_LIMIT || '300'} conn/s, ${process.env.MESSAGE_RATE_LIMIT || '100'} msg/s          ║
╚════════════════════════════════════════════════════════════╝
  `);

  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.log(`\nShutting down ${instanceName}...`);
    await gateway.close();
    process.exit(0);
  });
}

main().catch(console.error);

/**
 * Blackjack Example - Worker Server
 * 
 * This demonstrates how to start a Worker server with custom rooms
 * and custom authentication.
 */

import 'dotenv/config';  // Load .env file
import { createWorker, AuthResult } from '@gw/worker';
import { BlackjackRoomWithState } from './blackjack-room-with-state';

/**
 * Example custom authentication handler
 * In production, you would verify JWT tokens or call your auth service
 */
async function customAuth(token: string): Promise<AuthResult> {
  // Example: Simple token validation
  // In production, you might:
  // - Verify JWT tokens
  // - Call an external auth API
  // - Check database sessions
  
  if (!token) {
    return { valid: false, error: 'TOKEN_REQUIRED' };
  }
  
  // Accept any token starting with 'player_' for this demo
  if (token.startsWith('player_')) {
    return {
      valid: true,
      userId: token,
      userData: { nickname: `Player ${token.slice(7)}` },
    };
  }
  
  // Accept 'guest' tokens
  if (token.startsWith('guest_')) {
    return {
      valid: true,
      userId: token,
      userData: { isGuest: true },
    };
  }
  
  // Reject invalid tokens
  return { valid: false, error: 'INVALID_TOKEN' };
}

async function main() {
  const worker = await createWorker({
    // Worker ID - can be specified or auto-generated
    id: process.env.GW_WORKER_ID,
    
    // Redis configuration
    redis: process.env.REDIS_URL || {
      host: process.env.GW_REDIS_HOST || 'localhost',
      port: parseInt(process.env.GW_REDIS_PORT || '6379'),
      password: process.env.GW_REDIS_PASSWORD,
    },
    
    // Custom authentication handler
    // Comment out to use default pass-through authentication
    auth: customAuth,
    
    // Register custom room types
    rooms: {
      'blackjack': BlackjackRoomWithState,
    },
    
    // Circuit breaker for resilience
    circuitBreaker: {
      failureThreshold: 10,
      successThreshold: 5,
      openTimeout: 30000,
    },
    
    // Admin API
    admin: {
      port: parseInt(process.env.GW_WORKER_ADMIN_PORT || '18082'),
      enabled: (process.env.ADMIN_ENABLED || 'true') === 'true',
    },
  });

  await worker.listen();
  
  console.log(`
╔════════════════════════════════════════════════════════════╗
║  🎰 Blackjack Worker Server Started                         ║
╠════════════════════════════════════════════════════════════╣
║  Worker ID:     ${worker.id.padEnd(40)}║
║  Admin API:     http://localhost:${String(worker.adminPort).padEnd(25)}║
║  Game Types:    ${worker.gameTypes.join(', ').padEnd(40)}║
╚════════════════════════════════════════════════════════════╝
  `);

  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\nShutting down worker...');
    await worker.close();
    process.exit(0);
  });
}

main().catch(console.error);

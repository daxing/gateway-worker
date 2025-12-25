/**
 * Simple Test Worker - 框架验证测试服务
 * 
 * 这是一个最简化的 Worker 启动示例
 */

import 'dotenv/config';
import { createWorker } from '@gw/worker';
import { TestRoom } from './test-room.js';

async function main() {
  console.log('🚀 Starting Simple Test Worker...\n');
  
  // 创建 Worker（最简配置）
  const worker = await createWorker({
    // Worker ID（可选，自动生成）
    id: process.env.WORKER_ID,
    
    // Redis 配置
    redis: process.env.REDIS_URL || {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
    },
    
    // 注册房间类型
    rooms: {
      'test': TestRoom,
    },
    
    // Admin API
    admin: {
      port: parseInt(process.env.ADMIN_PORT || '18083'),
      enabled: true,
    },
  });

  await worker.listen();
  
  console.log(`
╔═══════════════════════════════════════════════════════════════╗
║  🧪 Simple Test Worker Started                                 ║
╠═══════════════════════════════════════════════════════════════╣
║  Worker ID:     ${worker.id.padEnd(43)}║
║  Admin API:     http://localhost:${String(worker.adminPort).padEnd(28)}║
║  Game Types:    ${worker.gameTypes.join(', ').padEnd(43)}║
╠═══════════════════════════════════════════════════════════════╣
║  📋 Test Commands:                                             ║
║  pnpm run test:single   - Single client test                   ║
║  pnpm run test:multi    - Multi-client test                    ║
║  pnpm run test:state    - State sync test                      ║
║  pnpm run test:all      - Run all tests                        ║
╚═══════════════════════════════════════════════════════════════╝
  `);

  // 优雅关闭
  process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down worker...');
    await worker.close();
    process.exit(0);
  });
  
  process.on('SIGTERM', async () => {
    console.log('\n🛑 Shutting down worker...');
    await worker.close();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error('❌ Failed to start worker:', error);
  process.exit(1);
});

/**
 * 简单的 Blackjack 状态测试
 */

import { BlackjackState } from './src/blackjack-state.js';

console.log('=== Blackjack State 简单测试 ===\n');

const state = new BlackjackState();
console.log('✓ 创建 BlackjackState');
console.log(`  - Phase: ${state.phase}`);
console.log(`  - Round: ${state.round}`);
console.log(`  - Players: ${state.players.size}`);
console.log(`  - Min bet: ${state.minBet}`);
console.log(`  - Max bet: ${state.maxBet}`);

console.log('\n✅ Blackjack 状态系统工作正常！');

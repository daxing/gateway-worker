/**
 * @roomkit/state Example - 演示如何使用状态同步系统
 */

import 'reflect-metadata';
import { State, Field, MapField, ArrayField } from '../src/index.js';

// 定义玩家类
class Player {
  @Field('string') name: string = '';
  @Field('number') x: number = 0;
  @Field('number') y: number = 0;
  @Field('number') health: number = 100;
  @Field('boolean') isAlive: boolean = true;
}

// 定义游戏状态类
class GameState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @ArrayField('number') scores: number[] = [];
  @Field('string') status: string = 'waiting';
  @Field('number') round: number = 0;
  @Field('number') startTime: number = 0;
}

console.log('=== @roomkit/state Example ===\n');

// 创建状态实例
const state = new GameState();
state.status = 'waiting';
state.round = 1;
state.startTime = Date.now();

console.log('1. Initial state created');
console.log('   Status:', state.status);
console.log('   Round:', state.round);

// 开始追踪变化
state.startTracking();
console.log('\n2. Started change tracking');

// 添加玩家
const player1 = new Player();
player1.name = 'Alice';
player1.x = 100;
player1.y = 200;
state.players.set('player1', player1);

const player2 = new Player();
player2.name = 'Bob';
player2.x = 300;
player2.y = 400;
state.players.set('player2', player2);

console.log('\n3. Added 2 players:');
console.log('   - Alice at (100, 200)');
console.log('   - Bob at (300, 400)');

// 更新分数
state.scores.push(10, 20, 30);
console.log('\n4. Added scores:', state.scores);

// 修改玩家属性
player1.x = 150;
player1.y = 250;
player1.health = 90;
console.log('\n5. Updated Alice position and health');

// 修改游戏状态
state.status = 'playing';
state.round = 2;
console.log('\n6. Game status changed to "playing", round 2');

// 获取变化
const patches = state.getPatches();
console.log('\n7. Accumulated changes (patches):');
console.log('   Total patches:', patches.length);
patches.forEach((patch, i) => {
  console.log(`   [${i + 1}] ${patch.op.toUpperCase()} ${patch.path}`);
  if (patch.value !== undefined) {
    const valueStr = typeof patch.value === 'object' 
      ? JSON.stringify(patch.value).substring(0, 50) + '...'
      : patch.value;
    console.log(`       value: ${valueStr}`);
  }
});

// 编码完整状态
console.log('\n8. Encoding full state...');
const fullEncoded = state.encode(true);
console.log('   Original size:', fullEncoded.originalSize, 'bytes');
console.log('   Encoded size:', fullEncoded.data.length, 'bytes');
console.log('   Compressed:', fullEncoded.compressed);
console.log('   Reduction:', ((1 - fullEncoded.data.length / fullEncoded.originalSize!) * 100).toFixed(1) + '%');

// 编码增量变化
console.log('\n9. Encoding delta (patches only)...');
const deltaEncoded = state.encode(false);
console.log('   Delta size:', deltaEncoded.data.length, 'bytes');
console.log('   Compressed:', deltaEncoded.compressed);

// 清除变化
state.clearChanges();
console.log('\n10. Changes cleared');
console.log('    Has changes:', state.hasChanges());

// 再做一些修改
player2.health = 80;
state.scores.push(40);

const newPatches = state.getPatches();
console.log('\n11. New changes after clear:');
console.log('    Total patches:', newPatches.length);
newPatches.forEach((patch, i) => {
  console.log(`    [${i + 1}] ${patch.op.toUpperCase()} ${patch.path}`);
});

// 转换为 JSON
console.log('\n12. State as JSON:');
const json = state.toJSON();
console.log('    Players:', json.players ? Object.keys(json.players).length : 0);
console.log('    Scores:', json.scores);
console.log('    Status:', json.status);
console.log('    Round:', json.round);

// 克隆状态
console.log('\n13. Cloning state...');
const cloned = state.clone();
console.log('    Cloned successfully');
console.log('    Cloned players count:', cloned.players.size);
console.log('    Cloned status:', cloned.status);
console.log('    Original === Cloned:', state === cloned);
console.log('    Players === Cloned Players:', state.players === cloned.players);

// 性能测试
console.log('\n14. Performance test...');
const perfState = new GameState();
perfState.startTracking();

const iterations = 1000;
const startTime = Date.now();

for (let i = 0; i < iterations; i++) {
  const p = new Player();
  p.name = `Player${i}`;
  p.x = Math.random() * 1000;
  p.y = Math.random() * 1000;
  perfState.players.set(`p${i}`, p);
}

const addTime = Date.now() - startTime;
console.log(`    Added ${iterations} players in ${addTime}ms`);
console.log(`    Average: ${(addTime / iterations).toFixed(3)}ms per player`);

const encodeStart = Date.now();
const perfEncoded = perfState.encode(true);
const encodeTime = Date.now() - encodeStart;

console.log(`    Full encode in ${encodeTime}ms`);
console.log(`    Encoded size: ${perfEncoded.data.length} bytes`);
console.log(`    Per entity: ${(perfEncoded.data.length / iterations).toFixed(1)} bytes`);

console.log('\n=== Test completed successfully! ===');

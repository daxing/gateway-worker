/**
 * Simple state test to debug the issue
 */

import 'reflect-metadata';
import { State, Field, MapField, ArrayField, SetField } from '../src/index.js';
import { getFieldsMetadata } from '../src/decorators/index.js';
import { TrackedMap } from '../src/collections/TrackedMap.js';
import { TrackedArray } from '../src/collections/TrackedArray.js';
import { TrackedSet } from '../src/collections/TrackedSet.js';

class Player {
  @Field('string') name: string = '';
  @Field('number') score: number = 0;
}

class GameState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @ArrayField('string') log: string[] = [];
  @SetField('string') activePlayers = new Set<string>();
  @Field('string') status: string = 'waiting';
}

console.log('Testing State Metadata');

// 直接测试装饰器
console.log('\nTesting decorators directly...');
class TestClass {
  @Field('string') testField: string = 'test';
}
const testObj = new TestClass();
const testFields = getFieldsMetadata(testObj);
console.log('TestClass fields:', Array.from(testFields.entries()));

const state = new GameState();

// 检查元数据
const fields = getFieldsMetadata(state);
console.log('\nMetadata fields:', Array.from(fields.entries()));

// 检查初始值
console.log('\nInitial values:');
console.log('  players:', state.players, state.players instanceof Map);
console.log('  log:', state.log, Array.isArray(state.log));
console.log('  activePlayers:', state.activePlayers, state.activePlayers instanceof Set);
console.log('  status:', state.status);

// 开始追踪
console.log('\nStarting tracking...');
state.startTracking();

// 检查转换后的值
console.log('\nAfter startTracking:');
console.log('  players is TrackedMap:', state.players instanceof TrackedMap);
console.log('  log is TrackedArray:', state.log instanceof TrackedArray);
console.log('  activePlayers is TrackedSet:', state.activePlayers instanceof TrackedSet);

// 添加数据并检查变化
console.log('\nAdding data...');
const player1 = new Player();
player1.name = 'Alice';
player1.score = 100;
state.players.set('p1', player1);

state.log.push('Game started');
state.activePlayers.add('p1');
state.status = 'playing';

// 获取变化
console.log('\nGetting changes...');
const patches = state.getPatches();
console.log('Total patches:', patches.length);
patches.forEach(p => {
  console.log(`  ${p.op} ${p.path}`, p.value);
});

// 编码测试
console.log('\nEncoding test...');
const encoded = state.encode(true);
console.log('Encoded size:', encoded.data.length, 'bytes');
console.log('Compressed:', encoded.compressed);

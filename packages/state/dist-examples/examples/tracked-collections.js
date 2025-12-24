/**
 * TrackedCollections 测试
 * 测试 TrackedMap, TrackedArray, TrackedSet
 */
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import 'reflect-metadata';
import { State, Field, MapField, ArrayField, SetField } from '../src/index.js';
import { TrackedMap, TrackedArray, TrackedSet } from '../src/collections/index.js';
console.log('=== TrackedCollections Test ===\n');
// ============ Test 1: TrackedMap ============
console.log('1. Testing TrackedMap');
const playerMap = new TrackedMap();
playerMap.startTracking();
let mapChangeCount = 0;
playerMap.onChange((patches) => {
    mapChangeCount++;
    console.log('   Map changes:', patches.length, 'patches');
    patches.forEach(p => {
        console.log(`     - ${p.op} ${p.path}`);
    });
});
playerMap.set('p1', { name: 'Alice', score: 100 });
playerMap.set('p2', { name: 'Bob', score: 200 });
console.log('   Map size:', playerMap.size);
console.log('   Change events triggered:', mapChangeCount);
console.log('   Pending changes:', playerMap.getChanges().length);
playerMap.clearChanges();
console.log('   After clear, pending changes:', playerMap.getChanges().length);
playerMap.set('p1', { name: 'Alice', score: 150 }); // 替换
playerMap.delete('p2'); // 删除
console.log('   After update, changes:', playerMap.getChanges().length);
// ============ Test 2: TrackedArray ============
console.log('\n2. Testing TrackedArray');
const items = new TrackedArray('/items');
items.startTracking();
let arrayChangeCount = 0;
items.onChange((patches) => {
    arrayChangeCount++;
    console.log('   Array changes:', patches.length, 'patches');
    patches.forEach(p => {
        console.log(`     - ${p.op} ${p.path}`);
    });
});
items.push('item1', 'item2', 'item3');
console.log('   Array length:', items.length);
console.log('   Change events triggered:', arrayChangeCount);
items.pop();
console.log('   After pop, length:', items.length);
console.log('   Change events:', arrayChangeCount);
items.clearChanges();
items.unshift('item0');
console.log('   After unshift, length:', items.length);
console.log('   Pending changes:', items.getChanges().length);
// ============ Test 3: TrackedSet ============
console.log('\n3. Testing TrackedSet');
const tags = new TrackedSet('/tags');
tags.startTracking();
let setChangeCount = 0;
tags.onChange((patches) => {
    setChangeCount++;
    console.log('   Set changes:', patches.length, 'patches');
    patches.forEach(p => {
        console.log(`     - ${p.op} ${p.path}`);
    });
});
tags.add('tag1');
tags.add('tag2');
tags.add('tag3');
console.log('   Set size:', tags.size);
console.log('   Change events triggered:', setChangeCount);
tags.delete('tag2');
console.log('   After delete, size:', tags.size);
console.log('   Change events:', setChangeCount);
// ============ Test 4: State with TrackedCollections ============
console.log('\n4. Testing State with Tracked Collections');
class Player {
    constructor() {
        this.name = '';
        this.score = 0;
    }
}
__decorate([
    Field('string'),
    __metadata("design:type", String)
], Player.prototype, "name", void 0);
__decorate([
    Field('number'),
    __metadata("design:type", Number)
], Player.prototype, "score", void 0);
class GameState extends State {
    constructor() {
        super(...arguments);
        this.players = new Map();
        this.log = [];
        this.activePlayers = new Set();
        this.status = 'waiting';
    }
}
__decorate([
    MapField(Player),
    __metadata("design:type", Object)
], GameState.prototype, "players", void 0);
__decorate([
    ArrayField('string'),
    __metadata("design:type", Array)
], GameState.prototype, "log", void 0);
__decorate([
    SetField('string'),
    __metadata("design:type", Object)
], GameState.prototype, "activePlayers", void 0);
__decorate([
    Field('string'),
    __metadata("design:type", String)
], GameState.prototype, "status", void 0);
const state = new GameState();
state.status = 'waiting';
console.log('   Initial state created');
// 开始追踪会自动转换为 Tracked 版本
state.startTracking();
console.log('   After startTracking:');
console.log('     - players is TrackedMap:', state.players instanceof TrackedMap);
console.log('     - log is TrackedArray:', state.log instanceof TrackedArray);
console.log('     - activePlayers is TrackedSet:', state.activePlayers instanceof TrackedSet);
// 添加玩家
const player1 = new Player();
player1.name = 'Alice';
player1.score = 100;
state.players.set('p1', player1);
const player2 = new Player();
player2.name = 'Bob';
player2.score = 200;
state.players.set('p2', player2);
// 添加日志
state.log.push('Game started');
state.log.push('Player 1 joined');
// 添加活跃玩家
state.activePlayers.add('p1');
state.activePlayers.add('p2');
// 修改状态
state.status = 'playing';
console.log('\n   State modified:');
console.log('     - Players count:', state.players.size);
console.log('     - Log entries:', state.log.length);
console.log('     - Active players:', state.activePlayers.size);
console.log('     - Status:', state.status);
// 获取所有变化
const patches = state.getPatches();
console.log('\n   Total changes:', patches.length);
patches.slice(0, 5).forEach((patch, i) => {
    console.log(`     [${i + 1}] ${patch.op} ${patch.path}`);
});
// 测试编码
console.log('\n5. Testing encoding');
const encoded = state.encode(true);
console.log('   Encoded size:', encoded.data.length, 'bytes');
console.log('   Compressed:', encoded.compressed);
// 测试 toJSON
console.log('\n6. Testing toJSON');
const json = state.toJSON();
console.log('   JSON keys:', Object.keys(json));
console.log('   Players in JSON:', Object.keys(json.players || {}).length);
console.log('   Log in JSON:', Array.isArray(json.log));
console.log('   Active players in JSON:', Array.isArray(json.activePlayers));
// 清除变化
state.clearChanges();
console.log('\n7. After clearing changes');
console.log('   Has changes:', state.hasChanges());
console.log('   Patches:', state.getPatches().length);
// 再做一些修改
player1.score = 150;
state.log.push('Player 1 scored');
state.activePlayers.delete('p2');
console.log('\n8. New changes after clear');
console.log('   Has changes:', state.hasChanges());
console.log('   Patches:', state.getPatches().length);
state.getPatches().forEach((patch, i) => {
    console.log(`     [${i + 1}] ${patch.op} ${patch.path}`);
});
// ============ Test 5: Batch Operations ============
console.log('\n9. Testing batch operations');
const batchMap = new TrackedMap();
batchMap.startTracking();
let batchChangeCount = 0;
batchMap.onChange(() => {
    batchChangeCount++;
});
console.log('   Before batch - change count:', batchChangeCount);
batchMap.batch(() => {
    batchMap.set('a', 1);
    batchMap.set('b', 2);
    batchMap.set('c', 3);
    console.log('     Inside batch - change count:', batchChangeCount);
});
console.log('   After batch - change count:', batchChangeCount);
console.log('   Pending changes:', batchMap.getChanges().length);
console.log('\n=== All Tests Completed! ===');
//# sourceMappingURL=tracked-collections.js.map
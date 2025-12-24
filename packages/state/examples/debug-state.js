/**
 * Simple state test to debug the issue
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
import { getFieldsMetadata } from '../src/decorators/index.js';
import { TrackedMap } from '../src/collections/TrackedMap.js';
import { TrackedArray } from '../src/collections/TrackedArray.js';
import { TrackedSet } from '../src/collections/TrackedSet.js';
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
console.log('Testing State Metadata');
// 直接测试装饰器
console.log('\nTesting decorators directly...');
class TestClass {
    constructor() {
        this.testField = 'test';
    }
}
__decorate([
    Field('string'),
    __metadata("design:type", String)
], TestClass.prototype, "testField", void 0);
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
//# sourceMappingURL=debug-state.js.map
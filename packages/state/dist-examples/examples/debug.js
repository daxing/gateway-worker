/**
 * Debug Example - 调试装饰器和变化追踪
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
import { State, Field, MapField, getFieldsMetadata } from '../src/index.js';
class Player {
    constructor() {
        this.name = '';
        this.x = 0;
    }
}
__decorate([
    Field('string'),
    __metadata("design:type", String)
], Player.prototype, "name", void 0);
__decorate([
    Field('number'),
    __metadata("design:type", Number)
], Player.prototype, "x", void 0);
class GameState extends State {
    constructor() {
        super(...arguments);
        this.players = new Map();
        this.status = 'waiting';
    }
}
__decorate([
    MapField(Player),
    __metadata("design:type", Object)
], GameState.prototype, "players", void 0);
__decorate([
    Field('string'),
    __metadata("design:type", String)
], GameState.prototype, "status", void 0);
console.log('=== Debug装饰器元数据 ===\n');
// 测试装饰器元数据
const testPlayer = new Player();
const playerMetadata = getFieldsMetadata(testPlayer);
console.log('Player字段元数据:');
console.log('  字段数量:', playerMetadata.size);
playerMetadata.forEach((meta, key) => {
    console.log(`  - ${key}:`, meta);
});
const testState = new GameState();
const stateMetadata = getFieldsMetadata(testState);
console.log('\nGameState字段元数据:');
console.log('  字段数量:', stateMetadata.size);
stateMetadata.forEach((meta, key) => {
    console.log(`  - ${key}:`, meta);
});
console.log('\n=== 测试变化追踪 ===\n');
testState.startTracking();
console.log('开始追踪');
// 直接修改基本字段
console.log('\n修改 status 从', testState.status, '到 "playing"');
testState.status = 'playing';
// 检查是否有变化
console.log('是否有变化:', testState.hasChanges());
const patches = testState.getPatches();
console.log('变化数量:', patches.length);
patches.forEach((patch, i) => {
    console.log(`  [${i}]`, patch);
});
// 测试 Map 操作
console.log('\n添加玩家到 Map');
const player = new Player();
player.name = 'Test';
player.x = 100;
testState.players.set('p1', player);
console.log('Map size:', testState.players.size);
console.log('是否有变化:', testState.hasChanges());
const patches2 = testState.getPatches();
console.log('变化数量:', patches2.length);
patches2.forEach((patch, i) => {
    console.log(`  [${i}]`, patch);
});
// 测试编码
console.log('\n测试编码');
const encoded = testState.encode(true);
console.log('编码数据长度:', encoded.data.length);
console.log('编码数据:', encoded.data);
//# sourceMappingURL=debug.js.map
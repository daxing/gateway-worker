/**
 * Performance Benchmark Suite
 * 测试状态同步系统的各项性能指标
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
import { State, Field, MapField, ArrayField } from '../src/index.js';
import { StateEncoder, StateDecoder } from '../src/encoding/index.js';
import { CompressionStrategy } from '../src/compression/CompressionStrategy.js';
import { BatchQueue } from '../src/optimization/BatchQueue.js';
class Player {
    constructor() {
        this.id = '';
        this.name = '';
        this.x = 0;
        this.y = 0;
        this.health = 100;
        this.score = 0;
    }
}
__decorate([
    Field('string'),
    __metadata("design:type", String)
], Player.prototype, "id", void 0);
__decorate([
    Field('string'),
    __metadata("design:type", String)
], Player.prototype, "name", void 0);
__decorate([
    Field('number'),
    __metadata("design:type", Number)
], Player.prototype, "x", void 0);
__decorate([
    Field('number'),
    __metadata("design:type", Number)
], Player.prototype, "y", void 0);
__decorate([
    Field('number'),
    __metadata("design:type", Number)
], Player.prototype, "health", void 0);
__decorate([
    Field('number'),
    __metadata("design:type", Number)
], Player.prototype, "score", void 0);
class GameState extends State {
    constructor() {
        super(...arguments);
        this.players = new Map();
        this.log = [];
        this.tick = 0;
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
    Field('number'),
    __metadata("design:type", Number)
], GameState.prototype, "tick", void 0);
__decorate([
    Field('string'),
    __metadata("design:type", String)
], GameState.prototype, "status", void 0);
// 性能测试配置
const BENCHMARK_CONFIGS = {
    small: { playerCount: 10, logEntries: 10 },
    medium: { playerCount: 100, logEntries: 100 },
    large: { playerCount: 1000, logEntries: 1000 },
    huge: { playerCount: 10000, logEntries: 5000 },
};
/**
 * 创建测试状态
 */
function createTestState(config) {
    const state = new GameState();
    state.startTracking();
    // 添加玩家
    for (let i = 0; i < config.playerCount; i++) {
        const player = new Player();
        player.id = `player_${i}`;
        player.name = `Player ${i}`;
        player.x = Math.random() * 1000;
        player.y = Math.random() * 1000;
        player.health = 100;
        player.score = Math.floor(Math.random() * 1000);
        state.players.set(player.id, player);
    }
    // 添加日志
    for (let i = 0; i < config.logEntries; i++) {
        state.log.push(`Log entry ${i}: Something happened`);
    }
    state.status = 'playing';
    state.tick = 0;
    return state;
}
/**
 * 测试完整状态编码性能
 */
function benchmarkFullStateEncoding(config) {
    console.log(`\n=== Full State Encoding (${config.playerCount} players, ${config.logEntries} log entries) ===`);
    const state = createTestState(config);
    const encoder = new StateEncoder();
    // 预热
    for (let i = 0; i < 3; i++) {
        encoder.encodeFull(state);
    }
    // 测试无压缩
    const iterations = 100;
    let start = performance.now();
    for (let i = 0; i < iterations; i++) {
        encoder.encodeFull(state, { compressionOptions: { threshold: Infinity } });
    }
    const noCompressionTime = performance.now() - start;
    // 测试有压缩
    start = performance.now();
    for (let i = 0; i < iterations; i++) {
        encoder.encodeFull(state, { compressionOptions: { threshold: 0 } });
    }
    const withCompressionTime = performance.now() - start;
    // 获取编码大小
    const noCompressResult = encoder.encodeFull(state, { compressionOptions: { threshold: Infinity } });
    const withCompressResult = encoder.encodeFull(state, { compressionOptions: { threshold: 0 } });
    console.log(`Without Compression:`);
    console.log(`  - Time: ${(noCompressionTime / iterations).toFixed(3)}ms per encode`);
    console.log(`  - Size: ${noCompressResult.data.length} bytes`);
    console.log(`  - Throughput: ${(iterations / (noCompressionTime / 1000)).toFixed(0)} encodes/sec`);
    console.log(`With Compression:`);
    console.log(`  - Time: ${(withCompressionTime / iterations).toFixed(3)}ms per encode`);
    console.log(`  - Size: ${withCompressResult.data.length} bytes`);
    console.log(`  - Compression Ratio: ${(withCompressResult.compressionRatio * 100).toFixed(1)}%`);
    console.log(`  - Saved: ${withCompressResult.originalSize - withCompressResult.compressedSize} bytes (${((1 - withCompressResult.compressionRatio) * 100).toFixed(1)}%)`);
    console.log(`  - Throughput: ${(iterations / (withCompressionTime / 1000)).toFixed(0)} encodes/sec`);
}
/**
 * 测试增量编码性能
 */
function benchmarkDeltaEncoding(config) {
    console.log(`\n=== Delta Encoding (${config.playerCount} players) ===`);
    const state = createTestState(config);
    const encoder = new StateEncoder();
    // 清空变化记录
    state.clearChanges();
    // 修改部分玩家
    const modifyCount = Math.min(10, config.playerCount);
    const playerIds = Array.from(state.players.keys()).slice(0, modifyCount);
    for (const id of playerIds) {
        const player = state.players.get(id);
        player.x += 10;
        player.y += 10;
        player.health -= 5;
    }
    // 添加一条日志
    state.log.push('New log entry');
    state.tick++;
    const patches = state.getPatches();
    console.log(`Generated ${patches.length} patches for ${modifyCount} modified entities`);
    // 预热
    for (let i = 0; i < 3; i++) {
        encoder.encodeDelta(patches);
    }
    // 测试
    const iterations = 1000;
    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
        encoder.encodeDelta(patches, { compressionOptions: { threshold: Infinity } });
    }
    const elapsedTime = performance.now() - start;
    const result = encoder.encodeDelta(patches, { compressionOptions: { threshold: Infinity } });
    console.log(`Delta Encoding:`);
    console.log(`  - Time: ${(elapsedTime / iterations).toFixed(3)}ms per encode`);
    console.log(`  - Size: ${result.data.length} bytes`);
    console.log(`  - Throughput: ${(iterations / (elapsedTime / 1000)).toFixed(0)} encodes/sec`);
}
/**
 * 测试解码性能
 */
function benchmarkDecoding(config) {
    console.log(`\n=== Decoding Performance ===`);
    const state = createTestState(config);
    const encoder = new StateEncoder();
    const decoder = new StateDecoder();
    // 编码
    const fullEncoded = encoder.encodeFull(state, { compressionOptions: { threshold: Infinity } });
    // 预热
    for (let i = 0; i < 3; i++) {
        decoder.decode(fullEncoded.data);
    }
    // 测试
    const iterations = 100;
    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
        decoder.decode(fullEncoded.data);
    }
    const elapsedTime = performance.now() - start;
    console.log(`Full State Decoding:`);
    console.log(`  - Time: ${(elapsedTime / iterations).toFixed(3)}ms per decode`);
    console.log(`  - Throughput: ${(iterations / (elapsedTime / 1000)).toFixed(0)} decodes/sec`);
}
/**
 * 测试变化追踪性能
 */
function benchmarkChangeTracking(config) {
    console.log(`\n=== Change Tracking Performance ===`);
    const state = createTestState(config);
    state.clearChanges();
    const iterations = 1000;
    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
        // 修改一个玩家
        const player = state.players.get('player_0');
        player.x += 1;
        player.y += 1;
        // 获取 patches
        const patches = state.getPatches();
        state.clearChanges();
    }
    const elapsedTime = performance.now() - start;
    console.log(`Change Tracking (modify + getPatch + clear):`);
    console.log(`  - Time: ${(elapsedTime / iterations).toFixed(3)}ms per cycle`);
    console.log(`  - Throughput: ${(iterations / (elapsedTime / 1000)).toFixed(0)} cycles/sec`);
}
/**
 * 测试批量更新队列
 */
function benchmarkBatchQueue() {
    console.log(`\n=== Batch Queue Performance ===`);
    const queue = new BatchQueue({
        maxBatchSize: 10 * 1024,
        maxWaitTime: 50,
        maxPatchCount: 100,
    });
    let flushCount = 0;
    queue.onFlush((updates) => {
        flushCount++;
    });
    // 模拟高频更新
    const patchesPerUpdate = 5;
    const updateCount = 1000;
    const start = performance.now();
    for (let i = 0; i < updateCount; i++) {
        const patches = [];
        for (let j = 0; j < patchesPerUpdate; j++) {
            patches.push({
                op: 'replace',
                path: `/players/player_${i}/x`,
                value: Math.random() * 1000,
            });
        }
        queue.enqueue(patches, 0);
    }
    // 强制刷新剩余
    queue.forceFlush();
    const elapsedTime = performance.now() - start;
    const stats = queue.getStats();
    console.log(`Batch Queue:`);
    console.log(`  - Total Updates: ${updateCount}`);
    console.log(`  - Total Patches: ${updateCount * patchesPerUpdate}`);
    console.log(`  - Total Flushes: ${flushCount}`);
    console.log(`  - Batching Factor: ${(updateCount / flushCount).toFixed(1)}x`);
    console.log(`  - Average Batch Size: ${stats.averageBatchSize.toFixed(1)} patches`);
    console.log(`  - Time: ${elapsedTime.toFixed(2)}ms`);
}
/**
 * 测试压缩策略
 */
function benchmarkCompressionStrategy() {
    console.log(`\n=== Compression Strategy Performance ===`);
    const strategy = new CompressionStrategy({
        threshold: 1024,
        minCompressionRatio: 0.8,
        adaptive: true,
    });
    // 生成不同类型的测试数据
    const textData = new TextEncoder().encode('Lorem ipsum dolor sit amet, '.repeat(100));
    const randomData = new Uint8Array(5000);
    for (let i = 0; i < randomData.length; i++) {
        randomData[i] = Math.floor(Math.random() * 256);
    }
    console.log(`Text Data (highly compressible):`);
    const textResult = strategy.compress(textData);
    console.log(`  - Original: ${textResult.originalSize} bytes`);
    console.log(`  - Compressed: ${textResult.compressedSize} bytes`);
    console.log(`  - Ratio: ${(textResult.compressionRatio * 100).toFixed(1)}%`);
    console.log(`  - Saved: ${textResult.originalSize - textResult.compressedSize} bytes`);
    console.log(`Random Data (not compressible):`);
    const randomResult = strategy.compress(randomData);
    console.log(`  - Original: ${randomResult.originalSize} bytes`);
    console.log(`  - Compressed: ${randomResult.compressed ? randomResult.compressedSize : 'Not compressed'}`);
    console.log(`  - Decision: ${randomResult.compressed ? 'Compressed' : 'Skipped (not beneficial)'}`);
    const stats = strategy.getStats();
    console.log(`Strategy Stats:`);
    console.log(`  - Attempts: ${stats.totalAttempts}`);
    console.log(`  - Compressed: ${stats.totalCompressed}`);
    console.log(`  - Average Ratio: ${(stats.averageRatio * 100).toFixed(1)}%`);
}
/**
 * 测试内存使用
 */
function benchmarkMemoryUsage(config) {
    console.log(`\n=== Memory Usage (${config.playerCount} players) ===`);
    // 使用 process.memoryUsage() 如果可用
    if (typeof process !== 'undefined' && process.memoryUsage) {
        const before = process.memoryUsage();
        const state = createTestState(config);
        const encoder = new StateEncoder();
        const encoded = encoder.encodeFull(state);
        const after = process.memoryUsage();
        console.log(`Heap Used: ${((after.heapUsed - before.heapUsed) / 1024 / 1024).toFixed(2)} MB`);
        console.log(`Encoded Size: ${(encoded.data.length / 1024).toFixed(2)} KB`);
        console.log(`Compression: ${encoded.compressed ? 'Yes' : 'No'}`);
        if (encoded.compressed) {
            console.log(`Compression Ratio: ${(encoded.compressionRatio * 100).toFixed(1)}%`);
        }
    }
    else {
        console.log('Memory profiling not available in this environment');
    }
}
/**
 * 主测试函数
 */
async function runBenchmarks() {
    console.log('╔════════════════════════════════════════════════════════════╗');
    console.log('║       @gw/state Performance Benchmark Suite                ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
    // Small scale tests
    console.log('\n┌─── SMALL SCALE (10 players, 10 log entries) ───┐');
    benchmarkFullStateEncoding(BENCHMARK_CONFIGS.small);
    benchmarkDeltaEncoding(BENCHMARK_CONFIGS.small);
    benchmarkDecoding(BENCHMARK_CONFIGS.small);
    benchmarkChangeTracking(BENCHMARK_CONFIGS.small);
    benchmarkMemoryUsage(BENCHMARK_CONFIGS.small);
    // Medium scale tests
    console.log('\n┌─── MEDIUM SCALE (100 players, 100 log entries) ───┐');
    benchmarkFullStateEncoding(BENCHMARK_CONFIGS.medium);
    benchmarkDeltaEncoding(BENCHMARK_CONFIGS.medium);
    benchmarkDecoding(BENCHMARK_CONFIGS.medium);
    // Large scale tests
    console.log('\n┌─── LARGE SCALE (1000 players, 1000 log entries) ───┐');
    benchmarkFullStateEncoding(BENCHMARK_CONFIGS.large);
    benchmarkDeltaEncoding(BENCHMARK_CONFIGS.large);
    // Compression and batching
    console.log('\n┌─── OPTIMIZATION FEATURES ───┐');
    benchmarkBatchQueue();
    benchmarkCompressionStrategy();
    console.log('\n╔════════════════════════════════════════════════════════════╗');
    console.log('║                  Benchmark Complete                        ║');
    console.log('╚════════════════════════════════════════════════════════════╝\n');
}
// Run benchmarks
runBenchmarks().catch(console.error);
//# sourceMappingURL=performance.js.map
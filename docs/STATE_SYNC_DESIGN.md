# 状态同步系统设计方案

## 概述

基于 Colyseus 的 Schema/State 同步机制，结合现代最佳实践，为 Gateway-Worker 框架设计高性能状态同步方案。

## 核心目标

1. **类型安全** - 完整的 TypeScript 类型推导
2. **高性能** - 二进制编码 + 增量更新
3. **易用性** - 装饰器语法 + 自动同步
4. **灵活性** - 支持复杂嵌套结构
5. **可扩展** - 支持自定义序列化

## 技术方案对比

### 方案 1: @colyseus/schema (Colyseus 官方)

**优点:**
- ✅ 成熟稳定，经过大量项目验证
- ✅ 二进制编码，极高性能
- ✅ 自动增量更新追踪
- ✅ 跨平台支持（JS/C#/Unity/C++等）
- ✅ 装饰器语法优雅

**缺点:**
- ❌ 需要编译时生成代码
- ❌ 学习曲线较陡
- ❌ 限制较多（64个属性限制）

```typescript
import { Schema, type } from '@colyseus/schema';

class Player extends Schema {
  @type('string') name: string;
  @type('number') x: number;
  @type('number') y: number;
}

class GameState extends Schema {
  @type({ map: Player }) players = new MapSchema<Player>();
}
```

### 方案 2: MsgPack + JSON Patch (推荐)

**优点:**
- ✅ 学习曲线平缓
- ✅ 性能优秀（MessagePack）
- ✅ 灵活性高
- ✅ 易于调试
- ✅ 无需编译时代码生成

**缺点:**
- ❌ 需要手动管理状态追踪
- ❌ 跨平台支持需要自行实现

```typescript
import msgpack from '@msgpack/msgpack';
import { applyPatch, compare } from 'fast-json-patch';

class GameState {
  players: Map<string, Player> = new Map();
  
  // 自动追踪变化
  private _snapshot: any;
  
  getPatches() {
    const current = this.toJSON();
    const patches = compare(this._snapshot, current);
    this._snapshot = current;
    return patches;
  }
}
```

### 方案 3: FlatBuffers

**优点:**
- ✅ 极致性能（零拷贝）
- ✅ 跨语言支持强
- ✅ 内存效率高

**缺点:**
- ❌ Schema 需要预定义
- ❌ 动态性差
- ❌ 开发体验较差

### 方案 4: Proxy-based 自动追踪

**优点:**
- ✅ 开发体验最佳
- ✅ 完全自动追踪
- ✅ TypeScript 友好

**缺点:**
- ❌ 性能开销较大
- ❌ Proxy 兼容性问题

```typescript
class GameState {
  players = new TrackedMap<string, Player>();
}

// 框架自动追踪所有变化
state.players.set('player1', new Player());
// 自动记录变化，下次同步时发送
```

## 推荐方案：混合方案

结合多个方案的优点，设计分层架构：

### 第一层：Schema 定义（开发者友好）

```typescript
import { State, Field, MapField } from '@roomkit/state';

class Player {
  @Field('string') name: string = '';
  @Field('number') x: number = 0;
  @Field('number') y: number = 0;
  @Field('number') hp: number = 100;
}

class GameState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @Field('string') phase: string = 'waiting';
  @Field('number') timer: number = 0;
}
```

### 第二层：自动变化追踪

```typescript
// 框架内部使用 Proxy 追踪变化
class StateTracker {
  private changes: ChangeTree = new ChangeTree();
  
  track<T extends State>(state: T): T {
    return new Proxy(state, {
      set: (target, prop, value) => {
        this.changes.record(prop, value);
        return Reflect.set(target, prop, value);
      }
    });
  }
  
  getPatches(): Patch[] {
    return this.changes.flush();
  }
}
```

### 第三层：编码层（高性能）

```typescript
// 使用 MessagePack + Differential Encoding
import msgpack from '@msgpack/msgpack';

class StateEncoder {
  // 全量编码
  encodeFull(state: State): Uint8Array {
    return msgpack.encode(state.toJSON());
  }
  
  // 增量编码（只编码变化）
  encodeDelta(patches: Patch[]): Uint8Array {
    return msgpack.encode({
      type: 'delta',
      patches: patches.map(p => [p.path, p.op, p.value])
    });
  }
}
```

## 详细实现方案

### 1. 核心包结构

```
packages/state/
├── src/
│   ├── decorators/     # 装饰器定义
│   │   ├── Field.ts
│   │   ├── MapField.ts
│   │   └── ArrayField.ts
│   ├── schema/         # Schema 基类
│   │   ├── State.ts
│   │   └── Schema.ts
│   ├── tracking/       # 变化追踪
│   │   ├── ChangeTree.ts
│   │   ├── StateTracker.ts
│   │   └── Patch.ts
│   ├── encoding/       # 编码/解码
│   │   ├── Encoder.ts
│   │   ├── Decoder.ts
│   │   └── types.ts
│   ├── collections/    # 集合类型
│   │   ├── TrackedMap.ts
│   │   ├── TrackedArray.ts
│   │   └── TrackedSet.ts
│   └── index.ts
├── package.json
└── tsconfig.json
```

### 2. 装饰器实现

```typescript
// packages/state/src/decorators/Field.ts
export function Field(type: string, options?: FieldOptions) {
  return function (target: any, propertyKey: string) {
    // 存储字段元数据
    const metadata = Reflect.getMetadata('state:fields', target) || [];
    metadata.push({
      key: propertyKey,
      type,
      options
    });
    Reflect.defineMetadata('state:fields', metadata, target);
  };
}

// packages/state/src/decorators/MapField.ts
export function MapField<T>(valueType: new () => T) {
  return function (target: any, propertyKey: string) {
    const metadata = Reflect.getMetadata('state:fields', target) || [];
    metadata.push({
      key: propertyKey,
      type: 'map',
      valueType
    });
    Reflect.defineMetadata('state:fields', metadata, target);
  };
}
```

### 3. State 基类

```typescript
// packages/state/src/schema/State.ts
export abstract class State {
  private _tracker?: StateTracker;
  
  constructor() {
    this._initializeTracking();
  }
  
  private _initializeTracking() {
    const fields = Reflect.getMetadata('state:fields', this) || [];
    
    for (const field of fields) {
      const descriptor = Object.getOwnPropertyDescriptor(this, field.key);
      
      Object.defineProperty(this, field.key, {
        get: () => descriptor?.value,
        set: (value) => {
          const oldValue = descriptor?.value;
          descriptor!.value = value;
          this._tracker?.recordChange(field.key, oldValue, value);
        },
        enumerable: true,
        configurable: true
      });
    }
  }
  
  getChanges(): Patch[] {
    return this._tracker?.getPatches() || [];
  }
  
  clearChanges() {
    this._tracker?.clear();
  }
  
  toJSON() {
    const fields = Reflect.getMetadata('state:fields', this) || [];
    const result: any = {};
    
    for (const field of fields) {
      const value = (this as any)[field.key];
      
      if (value instanceof Map) {
        result[field.key] = Array.from(value.entries());
      } else if (value instanceof Array) {
        result[field.key] = value;
      } else if (value && typeof value === 'object' && value.toJSON) {
        result[field.key] = value.toJSON();
      } else {
        result[field.key] = value;
      }
    }
    
    return result;
  }
}
```

### 4. 变化追踪

```typescript
// packages/state/src/tracking/ChangeTree.ts
export class ChangeTree {
  private changes: Map<string, Change> = new Map();
  
  record(path: string, oldValue: any, newValue: any) {
    this.changes.set(path, {
      path,
      op: oldValue === undefined ? 'add' : 'replace',
      oldValue,
      newValue,
      timestamp: Date.now()
    });
  }
  
  flush(): Patch[] {
    const patches = Array.from(this.changes.values()).map(change => ({
      op: change.op,
      path: `/${change.path}`,
      value: change.newValue
    }));
    
    this.changes.clear();
    return patches;
  }
}

export interface Patch {
  op: 'add' | 'replace' | 'remove';
  path: string;
  value?: any;
}
```

### 5. 编码器

```typescript
// packages/state/src/encoding/Encoder.ts
import msgpack from '@msgpack/msgpack';
import { deflate } from 'pako';

export class StateEncoder {
  // 编码选项
  private options = {
    useCompression: true,
    compressionThreshold: 1024  // 超过1KB才压缩
  };
  
  // 全量编码
  encodeFull(state: any): Uint8Array {
    const json = typeof state.toJSON === 'function' ? state.toJSON() : state;
    const packed = msgpack.encode(json);
    
    if (this.options.useCompression && packed.length > this.options.compressionThreshold) {
      return deflate(packed);
    }
    
    return packed;
  }
  
  // 增量编码
  encodeDelta(patches: Patch[]): Uint8Array {
    // 优化：合并同一路径的多次更改
    const optimized = this.optimizePatches(patches);
    
    const packed = msgpack.encode({
      type: 'delta',
      patches: optimized.map(p => [p.op, p.path, p.value])
    });
    
    return packed;
  }
  
  private optimizePatches(patches: Patch[]): Patch[] {
    const pathMap = new Map<string, Patch>();
    
    for (const patch of patches) {
      pathMap.set(patch.path, patch);
    }
    
    return Array.from(pathMap.values());
  }
}
```

### 6. 集成到 GameRoom

```typescript
// packages/worker/src/room/GameRoom.ts
import { State } from '@roomkit/state';
import { StateEncoder } from '@roomkit/state/encoding';

export abstract class GameRoom<TState extends State = State> {
  protected state: TState;
  private encoder = new StateEncoder();
  private patchRate = 50; // 50ms 发送一次增量更新
  private patchTimer?: NodeJS.Timer;
  
  constructor() {
    super();
    this.state = this.createState();
    this.startPatchLoop();
  }
  
  protected abstract createState(): TState;
  
  private startPatchLoop() {
    this.patchTimer = setInterval(() => {
      this.sendPatches();
    }, this.patchRate);
  }
  
  private async sendPatches() {
    const patches = this.state.getChanges();
    
    if (patches.length === 0) return;
    
    // 编码增量更新
    const encoded = this.encoder.encodeDelta(patches);
    
    // 发送给所有客户端
    await this.broadcast(MessageId.STATE_DELTA, {
      data: Array.from(encoded)
    });
    
    // 清空已发送的变化
    this.state.clearChanges();
  }
  
  async onJoin(client: ClientProxy) {
    // 发送完整状态给新加入的客户端
    const fullState = this.encoder.encodeFull(this.state);
    
    await client.send(MessageId.STATE_FULL, {
      data: Array.from(fullState)
    });
  }
  
  onDispose() {
    if (this.patchTimer) {
      clearInterval(this.patchTimer);
    }
  }
}
```

## 性能优化策略

### 1. 批量更新

```typescript
// 将多个小更新合并成一个批次
class StateBatcher {
  private pendingChanges: Patch[] = [];
  private flushTimer?: NodeJS.Timer;
  
  queueChange(patch: Patch) {
    this.pendingChanges.push(patch);
    
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => this.flush(), 16); // 60fps
    }
  }
  
  flush() {
    if (this.pendingChanges.length > 0) {
      this.sendPatches(this.pendingChanges);
      this.pendingChanges = [];
    }
    this.flushTimer = undefined;
  }
}
```

### 2. 压缩策略

```typescript
// 智能压缩：根据数据大小自动选择
class CompressionStrategy {
  shouldCompress(data: Uint8Array): boolean {
    // 小于 1KB 不压缩（压缩开销大于收益）
    if (data.length < 1024) return false;
    
    // 检测数据可压缩性
    const entropy = this.calculateEntropy(data);
    return entropy > 0.5; // 熵值高的数据适合压缩
  }
  
  compress(data: Uint8Array): Uint8Array {
    // 使用 pako (zlib) 进行压缩
    return deflate(data, { level: 6 }); // level 6 性能最佳
  }
}
```

### 3. 客户端预测

```typescript
// 客户端立即应用预测，服务器确认后回滚或接受
class PredictiveState {
  private predicted: Set<string> = new Set();
  
  predictChange(path: string, value: any) {
    this.predicted.add(path);
    // 立即应用到本地状态
    this.applyChange(path, value);
  }
  
  onServerUpdate(patches: Patch[]) {
    for (const patch of patches) {
      if (this.predicted.has(patch.path)) {
        // 预测正确，移除标记
        this.predicted.delete(patch.path);
      } else {
        // 服务器权威值，应用更新
        this.applyPatch(patch);
      }
    }
  }
}
```

## 使用示例

### 服务器端

```typescript
// 定义游戏状态
class Player {
  @Field('string') name: string = '';
  @Field('number') x: number = 0;
  @Field('number') y: number = 0;
  @Field('number') hp: number = 100;
  @Field('number') score: number = 0;
}

class BlackjackGameState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @Field('string') phase: 'waiting' | 'betting' | 'playing' = 'waiting';
  @Field('number') timer: number = 30;
  @ArrayField(Card) dealerCards = [];
}

// 使用
class BlackjackRoom extends GameRoom<BlackjackGameState> {
  createState() {
    return new BlackjackGameState();
  }
  
  onJoin(client: ClientProxy) {
    const player = new Player();
    player.name = client.userId;
    
    // 直接修改状态，框架自动追踪变化
    this.state.players.set(client.userId, player);
  }
  
  onPlayerMove(client: ClientProxy, data: { x: number; y: number }) {
    const player = this.state.players.get(client.userId);
    if (player) {
      player.x = data.x;
      player.y = data.y;
      // 框架自动在下次 patch 时发送变化
    }
  }
}
```

### 客户端

```typescript
import { StateDecoder } from '@roomkit/client/state';

const decoder = new StateDecoder();

room.onMessage(MessageId.STATE_FULL, (message) => {
  // 接收完整状态
  const state = decoder.decodeFull(new Uint8Array(message.data));
  setGameState(state);
});

room.onMessage(MessageId.STATE_DELTA, (message) => {
  // 接收增量更新
  const patches = decoder.decodeDelta(new Uint8Array(message.data));
  
  // 应用补丁
  for (const patch of patches) {
    applyPatch(gameState, patch);
  }
  
  // 触发重渲染
  setGameState({ ...gameState });
});
```

## 性能指标

### 预期性能

| 指标 | 目标值 |
|------|--------|
| 全量状态编码 | < 1ms (1000 entities) |
| 增量编码 | < 0.1ms (10 changes) |
| 解码延迟 | < 0.5ms |
| 带宽占用 | 减少 80-95% (vs JSON) |
| 内存开销 | < 100KB (tracker) |

### 对比测试

```typescript
// 性能测试代码
const state = new GameState();

// 添加 1000 个玩家
for (let i = 0; i < 1000; i++) {
  state.players.set(`player${i}`, new Player());
}

console.time('encodeFull');
const fullEncoded = encoder.encodeFull(state);
console.timeEnd('encodeFull'); // < 1ms

console.log('Full state size:', fullEncoded.length, 'bytes');

// 修改 10 个玩家
for (let i = 0; i < 10; i++) {
  state.players.get(`player${i}`)!.x += 1;
}

console.time('encodeDelta');
const delta = encoder.encodeDelta(state.getChanges());
console.timeEnd('encodeDelta'); // < 0.1ms

console.log('Delta size:', delta.length, 'bytes');
// 预期: 全量 ~100KB, 增量 ~200 bytes
```

## 实施计划

### Phase 1: 核心功能 (1-2 周)

- [x] 创建 @roomkit/state 包
- [ ] 实现装饰器系统
- [ ] 实现 State 基类
- [ ] 实现变化追踪
- [ ] 基础编码/解码

### Phase 2: 集合类型 (1 周)

- [ ] TrackedMap
- [ ] TrackedArray
- [ ] TrackedSet

### Phase 3: 优化 (1 周)

- [ ] 压缩算法
- [ ] 批量更新
- [ ] 性能测试和调优

### Phase 4: 集成 (1 周)

- [ ] 集成到 GameRoom
- [ ] 更新客户端 SDK
- [ ] 文档和示例

### Phase 5: 高级特性 (可选)

- [ ] 客户端预测
- [ ] 时间旅行/回放
- [ ] Schema 版本管理

## 依赖包

```json
{
  "dependencies": {
    "@msgpack/msgpack": "^3.0.0",
    "fast-json-patch": "^3.1.1",
    "pako": "^2.1.0",
    "reflect-metadata": "^0.2.1"
  },
  "devDependencies": {
    "@types/pako": "^2.0.3"
  }
}
```

## 总结

这个方案结合了：
- Colyseus 的装饰器语法和 Schema 概念
- MessagePack 的高性能二进制编码
- JSON Patch 的标准化增量更新
- Proxy 的自动追踪能力

优势：
1. 开发体验友好（装饰器 + 类型安全）
2. 性能优秀（二进制 + 增量 + 压缩）
3. 易于调试（标准化的 patch 格式）
4. 渐进式采用（可选性能优化）

是否开始实施这个方案？需要我先实现某个具体部分吗？

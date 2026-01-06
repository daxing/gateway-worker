# 状态同步方案对比

## 快速选择

| 场景 | 推荐方案 | 包依赖 |
|------|---------|--------|
| 🏫 学习框架 | JSON 同步 | `@roomkit/gateway` + `@roomkit/worker` + `@roomkit/client` |
| 💬 聊天室/大厅 | JSON 同步 | 同上 |
| 🎮 回合制游戏 | JSON 同步 | 同上 |
| ⚔️ 实时对战 | Binary 同步 | 上述 + `@roomkit/state` |
| 🌍 MMO 游戏 | Binary 同步 | 上述 + `@roomkit/state` |

## 方案对比

### JSON 同步（推荐新手）

**优点：**
- ✅ 零配置，立即可用
- ✅ 无需装饰器，纯 TypeScript 接口
- ✅ 跨语言友好（JavaScript、Python、Go 等）
- ✅ 易于调试（可以直接 `console.log` 状态）
- ✅ 开发速度快

**缺点：**
- ❌ 带宽占用较大
- ❌ 不支持增量更新（总是发送完整状态）
- ❌ 高频更新时性能不佳

**示例代码：**

```typescript
// Worker 端
interface GameState {
  players: Array<{ id: string; score: number }>;
  status: 'waiting' | 'playing';
}

class MyRoom extends GameRoom<GameState> {
  async onCreate() {
    this.state = {
      players: [],
      status: 'waiting',
    };
  }
  
  async onJoin(client) {
    this.state?.players.push({ id: client.userId, score: 0 });
  }
}

// Client 端
const room = await client.joinOrCreate<GameState>('my-room');
room.onStateChange((state) => {
  console.log('Players:', state.players);
});
```

**适用场景：**
- 聊天室、大厅系统
- 回合制游戏（卡牌、棋牌）
- 低频更新（< 1次/秒）
- 小型游戏（< 50 玩家）

**示例项目：** [examples/simple-chat](../examples/simple-chat)

---

### Binary 同步（高性能）

**优点：**
- ✅ 带宽节省 70%+
- ✅ 支持增量更新（只发送变化的数据）
- ✅ 高性能编解码（Protobuf-like）
- ✅ 适合高频更新（10-60 次/秒）
- ✅ 支持大规模游戏

**缺点：**
- ❌ 需要定义 Schema（使用装饰器）
- ❌ 客户端需要相同的类定义
- ❌ 学习曲线稍陡
- ❌ 调试稍复杂（需要解码）

**示例代码：**

```typescript
// 共享 Schema 定义（server 和 client 都需要）
import { State, Field, MapField } from '@roomkit/state';

class Player {
  @Field('string') id: string = '';
  @Field('number') x: number = 0;
  @Field('number') y: number = 0;
  @Field('number') score: number = 0;
}

class GameState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @Field('number') round: number = 0;
}

// Worker 端
class MyRoom extends GameRoom<GameState> {
  async onCreate() {
    this.state = new GameState();
    this.state.startTracking(); // 开始追踪变化
  }
  
  async onJoin(client) {
    const player = new Player();
    player.id = client.userId;
    this.state?.players.set(client.userId, player);
    // 框架自动检测变化并发送增量更新
  }
  
  async onMessage(client, msgType, payload) {
    if (msgType === 'move') {
      const player = this.state?.players.get(client.userId);
      if (player) {
        player.x = payload.x; // 直接修改，自动追踪
        player.y = payload.y;
      }
    }
  }
}

// Client 端
const room = await client.joinOrCreate<GameState>('my-room');

// 监听二进制状态更新
room.onBinaryState((data) => {
  const state = GameState.decode(data.data);
  room.setState(state);
});

// 监听状态变化
room.onStateChange((state) => {
  if (state instanceof GameState) {
    state.players.forEach((player, id) => {
      updatePlayerUI(player); // 渲染玩家
    });
  }
});
```

**适用场景：**
- 实时对战游戏（FPS、MOBA）
- MMO 游戏
- 高频状态更新（> 10 次/秒）
- 大规模多人（> 50 玩家）
- 需要极致性能的场景

**性能数据（100 玩家位置更新）：**
- JSON: ~15KB/update
- Binary (full): ~3KB/update
- Binary (delta): ~0.5KB/update（仅发送变化）

**示例项目：** [examples/blackjack](../examples/blackjack)（即将添加）

---

## 迁移路径

### 从 JSON 迁移到 Binary

1. **安装依赖：**
   ```bash
   pnpm add @roomkit/state
   ```

2. **定义 Schema：**
   ```typescript
   import { State, Field } from '@roomkit/state';
   
   // 之前
   interface Player {
     id: string;
     score: number;
   }
   
   // 之后
   class Player {
     @Field('string') id: string = '';
     @Field('number') score: number = 0;
   }
   
   class GameState extends State {
     @MapField(Player) players = new Map();
   }
   ```

3. **更新 Worker：**
   ```typescript
   async onCreate() {
     this.state = new GameState();
     this.state.startTracking(); // 添加这行
   }
   ```

4. **更新 Client：**
   ```typescript
   room.onBinaryState((data) => {
     const state = GameState.decode(data.data);
     room.setState(state);
   });
   ```

### 混合使用

可以在同一项目中混合使用两种方案：

```typescript
// 大厅房间 - 使用 JSON（低频更新）
class LobbyRoom extends GameRoom<LobbyState> {
  // JSON state
}

// 游戏房间 - 使用 Binary（高频更新）
class BattleRoom extends GameRoom<BattleState> {
  // Binary state (extends State)
}

const worker = await createWorker({
  rooms: {
    'lobby': LobbyRoom,
    'battle': BattleRoom,
  },
});
```

## 配置 TypeScript 装饰器

如果使用 Binary 同步，需要启用装饰器支持：

**tsconfig.json:**
```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

**对于客户端（浏览器）：**

使用 Vite：
```javascript
// vite.config.ts
import { defineConfig } from 'vite';

export default defineConfig({
  esbuild: {
    target: 'es2020',
  },
});
```

或使用 Babel：
```json
{
  "plugins": [
    ["@babel/plugin-proposal-decorators", { "legacy": true }],
    ["@babel/plugin-proposal-class-properties", { "loose": true }]
  ]
}
```

## 更多资源

- 📖 [状态同步完整指南](./STATE_USAGE.md)
- 📦 [@roomkit/state API 文档](../packages/state/README.md)
- 📦 [@roomkit/client API 文档](../packages/client/README.md)
- 🎮 [Simple Chat 示例](../examples/simple-chat) - JSON
- 🎮 [Blackjack 示例](../examples/blackjack) - Binary
- 💬 [Discord 社区](https://discord.gg/roomkit) - 获取帮助

## 常见问题

### Q: 我是新手，应该用哪个？

A: 从 **JSON 同步**开始。等你需要更高性能时再考虑 Binary。

### Q: Binary 真的值得吗？

A: 如果满足以下条件之一，就值得：
- 状态更新频率 > 10 次/秒
- 玩家数量 > 50
- 需要优化带宽成本
- 做商业级产品

### Q: 可以中途切换吗？

A: 可以！两种方案的 Worker API 完全相同，只需更改状态定义和客户端解码逻辑。

### Q: 性能差距有多大？

A: 测试数据（100 玩家位置更新）：
- JSON: 15KB（100% 基准）
- Binary Full: 3KB（节省 80%）
- Binary Delta: 0.5KB（节省 97%）

### Q: JavaScript 客户端可以用 Binary 吗？

A: 可以，但需要构建工具支持装饰器。或者使用运行时反射库（稍慢）。

---

**开始使用：**

```bash
# JSON 同步（推荐新手）
cd examples/simple-chat
pnpm install && pnpm dev

# Binary 同步（高性能）
cd examples/blackjack
pnpm install && pnpm dev
```

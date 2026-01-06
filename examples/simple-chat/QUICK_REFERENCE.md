# Simple Chat - 快速参考

## 项目结构

```
src/
├── gateway.ts       # Gateway 入口
├── worker.ts        # Worker 入口（注册两种房间）
├── chat-room.ts     # 聊天室（JSON 状态同步）
├── game-room.ts     # 游戏房间（Binary 状态同步，使用 @roomkit/state）
├── client.ts        # 简单客户端示例
├── test-chat.ts     # 聊天室测试
└── test-game.ts     # 游戏房间测试
```

## 快速启动

### 1. 启动服务

```bash
# 终端 1: Gateway
pnpm dev:gateway

# 终端 2: Worker（注册了 chat 和 game 两种房间）
pnpm dev:worker
```

### 2. 测试聊天室（JSON 状态）

```bash
pnpm test
```

### 3. 测试游戏房间（Binary 状态）

```bash
pnpm test:game
```

## 两种房间对比

| **特性** | ChatRoom | BattleRoom |
|------|----------|------------|
| **文件** | [chat-room.ts](src/chat-room.ts) | [game-room.ts](src/game-room.ts) |
| **状态同步** | JSON | Binary (`@roomkit/state`) |
| **状态定义** | `interface ChatRoomState` | `class GameRoomState extends State` |
| **装饰器** | 不需要 | 需要 (`@Field`, `@MapField`) |
| **带宽** | 较大 | 节省 70%+ |
| **更新方式** | 完整状态 | 增量更新（只发送变化） |
| **更新频率** | 低频（< 1次/秒） | 高频（10+ 次/秒） |
| **适用场景** | 聊天、大厅、回合制 | 实时对战、MMO、FPS |
| **学习曲线** | 简单 ⭐ | 中等 ⭐⭐ |

## ChatRoom 代码片段

### 服务端（Worker）

```typescript
interface ChatRoomState {
  messages: ChatMessage[];
  users: string[];
}

class ChatRoom extends GameRoom<ChatRoomState> {
  async onCreate() {
    this.state = { messages: [], users: [] };
  }
  
  async onMessage(client, msgType, payload) {
    if (msgType === 'sendMessage') {
      const message = { userId: client.userId, content: payload.content, timestamp: Date.now() };
      this.state?.messages.push(message);
      await this.broadcast('newMessage', message);
    }
  }
}
```

### 客户端

```typescript
const room = await client.joinOrCreate<ChatRoomState>('chat');

room.onMessage<ChatMessage>('newMessage', (data) => {
  console.log(`${data.userId}: ${data.content}`);
});

room.send('sendMessage', { content: 'Hello!' });
```

## GameRoom 代码片段

### 服务端（Worker）

```typescript
import { State, Field, MapField } from '@roomkit/state';

class Player {
  @Field('string') id: string = '';
  @Field('number') x: number = 0;
  @Field('number') score: number = 0;
}

class GameRoomState extends State {
  @MapField(Player) players = new Map();
  @Field('string') status: 'waiting' | 'playing' = 'waiting';
}

class BattleRoom extends GameRoom<GameRoomState> {
  async onCreate() {
    this.state = new GameRoomState();
    this.state.startTracking(); // 🔥 必须调用
  }
  
  async onMessage(client, msgType, payload) {
    if (msgType === 'move') {
      const player = this.state?.players.get(client.userId);
      if (player) {
        player.x = payload.x; // 直接修改，自动追踪变化
        player.y = payload.y;
      }
    }
  }
}
```

### 客户端

```typescript
import { State, Field, MapField } from '@roomkit/state';

// 🔥 客户端需要相同的 State 定义
class Player { /* ... */ }
class GameRoomState extends State { /* ... */ }

const room = await client.joinOrCreate<GameRoomState>('game');

// 监听二进制状态
room.onBinaryState((data) => {
  const state = GameRoomState.decode(data.data);
  room.setState(state);
  console.log(`Binary update: ${data.data.length} bytes`);
});

// 监听状态变化
room.onStateChange((state) => {
  if (state instanceof GameRoomState) {
    state.players.forEach((player) => {
      updatePlayerUI(player); // 渲染玩家
    });
  }
});

room.send('move', { x: 100, y: 200 });
```

## 性能数据

基于 100 个玩家位置更新测试：

| 方案 | 数据大小 | 带宽节省 |
|------|---------|---------|
| JSON（完整状态） | ~15KB | 0% (基准) |
| Binary（完整状态） | ~3KB | 80% |
| Binary（增量更新） | ~0.5KB | **97%** |

## 常见问题

### Q: 我应该用哪个？

A: 
- **新手/学习**：用 ChatRoom（JSON）
- **聊天/大厅**：用 ChatRoom（JSON）
- **实时游戏/MMO**：用 GameRoom（Binary）

### Q: 可以在同一项目中混用吗？

A: 可以！Worker 可以同时注册多种房间：

```typescript
const worker = await createWorker({
  rooms: {
    'lobby': LobbyRoom,    // JSON
    'battle': BattleRoom,  // Binary
  },
});
```

### Q: GameRoom 必须用装饰器吗？

A: 是的，`@roomkit/state` 需要装饰器来定义 Schema。确保 tsconfig.json 中启用：

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

### Q: Binary 状态如何调试？

A: 可以同时监听两种事件：

```typescript
// 查看原始数据
room.onBinaryState((data) => {
  console.log('Binary data:', data.data.length, 'bytes');
});

// 查看解码后的状态
room.onStateChange((state) => {
  console.log('Decoded state:', state);
});
```

## 更多资源

- 📖 [状态同步完整指南](../../docs/STATE_USAGE.md)
- 📖 [状态同步方案对比](../../docs/STATE_SYNC_COMPARISON.md)
- 📦 [@roomkit/state API](../../packages/state/README.md)
- 📦 [@roomkit/client API](../../packages/client/README.md)

## 版本信息

当前示例使用 **@roomkit v1.1.2**

主要特性：
- ✅ 改进的 TypeScript 类型（`unknown` 替代 `any`）
- ✅ 类型辅助工具（`defineMessageHandlers`, `createTypedSender`）
- ✅ 可选的生命周期方法
- ✅ 完整的类型推断支持

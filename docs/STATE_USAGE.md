# 使用 @roomkit/state 进行状态同步

`@roomkit/state` 提供了高性能的二进制状态同步机制，类似于 Colyseus Schema。

## 基本用法

### 1. 服务端定义状态

```typescript
// worker/src/my-game-room.ts
import { GameRoom, ClientProxy } from '@roomkit/worker';
import { State, Field, MapField, ArrayField } from '@roomkit/state';

// 定义玩家类
class Player {
  @Field('string') id: string = '';
  @Field('string') name: string = '';
  @Field('number') x: number = 0;
  @Field('number') y: number = 0;
  @Field('number') score: number = 0;
}

// 定义游戏状态
class GameState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @Field('number') round: number = 0;
  @Field('string') status: 'waiting' | 'playing' | 'finished' = 'waiting';
  @ArrayField('string') winners: string[] = [];
}

export class MyGameRoom extends GameRoom<GameState> {
  async onCreate(options: Record<string, unknown>): Promise<void> {
    // 创建状态实例并开始跟踪
    this.state = new GameState();
    this.state.startTracking();
  }

  async onJoin(client: ClientProxy): Promise<void> {
    // 添加玩家
    const player = new Player();
    player.id = client.userId;
    player.name = `Player-${client.userId}`;
    
    this.state?.players.set(client.userId, player);
  }

  async onMessage(client: ClientProxy, msgType: string, payload: unknown): Promise<void> {
    if (msgType === 'move' && this.state) {
      const data = payload as { x: number; y: number };
      const player = this.state.players.get(client.userId);
      
      if (player) {
        // 直接修改状态，框架会自动追踪变化
        player.x = data.x;
        player.y = data.y;
      }
    }
  }
}
```

### 2. 客户端使用状态（TypeScript）

```typescript
// client/src/game-client.ts
import { Client } from '@roomkit/client';
import { State, Field, MapField, ArrayField } from '@roomkit/state';

// ⚠️ 客户端需要定义相同的状态类
class Player {
  @Field('string') id: string = '';
  @Field('string') name: string = '';
  @Field('number') x: number = 0;
  @Field('number') y: number = 0;
  @Field('number') score: number = 0;
}

class GameState extends State {
  @MapField(Player) players = new Map<string, Player>();
  @Field('number') round: number = 0;
  @Field('string') status: 'waiting' | 'playing' | 'finished' = 'waiting';
  @ArrayField('string') winners: string[] = [];
}

const client = new Client('ws://localhost:27100/ws');
await client.auth('token');

const room = await client.joinOrCreate<GameState>('my-game');

// 监听二进制状态更新
room.onBinaryState((data) => {
  // 解码二进制状态
  const state = GameState.decode(data.data);
  
  // 更新房间状态
  room.setState(state);
  
  console.log('State updated:', state.players.size, 'players');
});

// 监听状态变化
room.onStateChange((state) => {
  if (state instanceof GameState) {
    // 遍历玩家
    state.players.forEach((player, id) => {
      console.log(`Player ${id}: ${player.name} at (${player.x}, ${player.y})`);
    });
  }
});

// 发送移动指令
room.send('move', { x: 100, y: 200 });
```

### 3. 客户端使用状态（JavaScript/无装饰器）

如果你的客户端不支持装饰器或使用纯 JavaScript，可以使用 JSON 模式：

```javascript
// client/src/game-client.js
import { Client } from '@roomkit/client';

const client = new Client('ws://localhost:27100/ws');
await client.auth('token');

// 使用简单的 TypeScript 接口定义（运行时不需要装饰器）
const room = await client.joinOrCreate('my-game');

// 监听 JSON 状态更新（不使用二进制）
room.onStateChange((state) => {
  console.log('Players:', state.players);
  console.log('Round:', state.round);
  console.log('Status:', state.status);
});

// 或者手动解析二进制状态
room.onBinaryState((data) => {
  // 如果没有 State 类，可以手动解析
  // 但这样会失去类型安全和自动解码的便利
  console.log('Binary data received:', data.data.length, 'bytes');
});
```

### 4. 简化方案：纯 JSON 同步

如果不需要二进制压缩的性能优势，可以使用纯 JSON 同步：

```typescript
// worker/src/simple-room.ts
import { GameRoom, ClientProxy } from '@roomkit/worker';

interface SimpleState {
  players: Array<{ id: string; name: string; x: number; y: number }>;
  round: number;
}

export class SimpleRoom extends GameRoom<SimpleState> {
  async onCreate(options: Record<string, unknown>): Promise<void> {
    // 使用普通对象作为状态
    this.state = {
      players: [],
      round: 0,
    };
  }

  async onJoin(client: ClientProxy): Promise<void> {
    this.state?.players.push({
      id: client.userId,
      name: `Player-${client.userId}`,
      x: 0,
      y: 0,
    });
  }
}
```

```typescript
// client/src/simple-client.ts
import { Client } from '@roomkit/client';

interface SimpleState {
  players: Array<{ id: string; name: string; x: number; y: number }>;
  round: number;
}

const client = new Client('ws://localhost:27100/ws');
await client.auth('token');

const room = await client.joinOrCreate<SimpleState>('simple-room');

// 直接监听 JSON 状态
room.onStateChange((state) => {
  console.log('Players:', state.players);
  console.log('Round:', state.round);
});
```

## 性能对比

| 方案 | 优点 | 缺点 | 适用场景 |
|------|------|------|----------|
| **@roomkit/state (二进制)** | 性能最高，带宽占用最小，支持增量更新 | 需要客户端也定义 State 类，配置稍复杂 | 大型多人游戏，高频状态更新 |
| **JSON 同步** | 简单易用，无需额外配置，跨语言友好 | 带宽占用大，性能较低 | 小型游戏，低频更新，快速原型 |

## 最佳实践

### 1. 共享状态定义

创建共享包来避免重复定义：

```typescript
// packages/shared/src/states/game-state.ts
import { State, Field, MapField } from '@roomkit/state';

export class Player {
  @Field('string') id: string = '';
  @Field('string') name: string = '';
  @Field('number') x: number = 0;
  @Field('number') y: number = 0;
}

export class GameState extends State {
  @MapField(Player) players = new Map<string, Player>();
}
```

```typescript
// worker 使用
import { GameState } from '@my-game/shared/states';

export class MyRoom extends GameRoom<GameState> {
  // ...
}
```

```typescript
// client 使用
import { GameState } from '@my-game/shared/states';

const room = await client.joinOrCreate<GameState>('my-room');
```

### 2. 只在需要时使用二进制

对于简单场景，优先使用 JSON：

```typescript
// 简单聊天室 - 使用 JSON
interface ChatRoomState {
  messages: ChatMessage[];
  users: string[];
}

// 大型 MMO - 使用 State
class MMOState extends State {
  @MapField(Player) players = new Map();
  @MapField(NPC) npcs = new Map();
  @ArrayField(Item) items: Item[] = [];
}
```

### 3. 类型安全

始终定义明确的类型：

```typescript
// ✅ 推荐
const room = await client.joinOrCreate<GameState>('game');

// ❌ 避免
const room = await client.joinOrCreate('game'); // state 会是 unknown
```

## 示例项目

查看完整示例：

- **Simple Chat**: `examples/simple-chat` - 使用 JSON 状态
- **Blackjack**: `examples/blackjack` - 使用 @roomkit/state
- **State Examples**: `packages/state/examples` - State 库使用示例

## 常见问题

### Q: 必须在客户端使用 @roomkit/state 吗？

A: 不必须。你可以：
1. 使用纯 JSON 状态同步（推荐初学者）
2. 使用 @roomkit/state 获得更好的性能（推荐生产环境）

### Q: 可以在浏览器中使用装饰器吗？

A: 可以，但需要构建工具支持：
- 使用 TypeScript 5+ 的实验性装饰器
- 使用 Babel 转译
- 或者使用 Vite/Webpack 配置装饰器支持

### Q: 如何在 React/Vue 中使用？

A: 状态可以直接集成到框架中：

```tsx
// React 示例
import { useEffect, useState } from 'react';
import { Client, Room } from '@roomkit/client';

function GameComponent() {
  const [state, setState] = useState<GameState | null>(null);
  const [room, setRoom] = useState<Room<GameState> | null>(null);

  useEffect(() => {
    const client = new Client('ws://localhost:27100/ws');
    
    client.auth('token').then(() => {
      return client.joinOrCreate<GameState>('game');
    }).then((room) => {
      setRoom(room);
      
      room.onStateChange((newState) => {
        setState(newState);
      });
    });

    return () => {
      room?.leave();
    };
  }, []);

  if (!state) return <div>Loading...</div>;

  return (
    <div>
      <h1>Players: {state.players.size}</h1>
      {Array.from(state.players.values()).map(player => (
        <div key={player.id}>
          {player.name} - Score: {player.score}
        </div>
      ))}
    </div>
  );
}
```

## 更多资源

- [State API 文档](../packages/state/README.md)
- [Client API 文档](../packages/client/README.md)
- [Worker API 文档](../packages/worker/README.md)

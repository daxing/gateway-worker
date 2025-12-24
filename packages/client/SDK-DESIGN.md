# Gateway-Worker Client SDK 设计文档

## 概述

全新设计的客户端 SDK，提供类似 Colyseus 的优雅 API，简化游戏客户端开发。

## 设计理念

### 1. **类似 Colyseus 的 API**
- `Client` - 主客户端类，管理连接和认证
- `Room` - 房间抽象，代表一个游戏房间
- 状态同步 - 自动接收和触发状态变化事件
- 事件驱动 - 基于事件的消息处理

### 2. **类型安全**
```typescript
// 强类型支持
const room = await client.joinOrCreate<MyGameState>('poker');
room.onStateChange((state: MyGameState) => {
  // state 是类型安全的
});
```

### 3. **开发者友好**
- 简洁的 API
- 完整的 TypeScript 支持
- 清晰的错误处理
- 详细的文档和示例

## 架构设计

```
┌─────────────────────────────────────────┐
│           Game Client Code              │
│  (使用 Client 和 Room API)               │
└─────────────────────────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│        Client SDK (@gw/client)          │
│  ┌─────────────┐    ┌─────────────┐    │
│  │   Client    │───▶│    Room     │    │
│  └─────────────┘    └─────────────┘    │
│         │                  │            │
│         ▼                  ▼            │
│  ┌──────────────────────────────────┐  │
│  │    WebSocket Connection          │  │
│  └──────────────────────────────────┘  │
└─────────────────────────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│         Gateway Server                  │
│      (packages/gateway)                 │
└─────────────────────────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│         Worker Server                   │
│      (packages/worker)                  │
└─────────────────────────────────────────┘
```

## 核心类

### Client

**职责：**
- 管理 WebSocket 连接
- 处理认证
- 创建和管理 Room 实例
- 心跳机制
- 自动重连

**关键方法：**
```typescript
class Client {
  auth(token: string): Promise<void>
  create<State>(roomName: string, options?): Promise<Room<State>>
  join<State>(roomId: string, options?): Promise<Room<State>>
  joinOrCreate<State>(roomName: string, options?): Promise<Room<State>>
  disconnect(): void
  onStateChange(listener): () => void
}
```

### Room

**职责：**
- 代表一个游戏房间
- 管理房间状态
- 处理房间内消息
- 提供事件监听

**关键方法：**
```typescript
class Room<State> {
  readonly id: string
  readonly state: State | null
  
  onStateChange(callback): () => void
  onMessage(type, callback): () => void
  onJoin(callback): () => void
  onLeave(callback): () => void
  onError(callback): () => void
  
  send(type, message): void
  request<T>(type, message): Promise<T>
  leave(): Promise<void>
}
```

## 特性实现

### 1. 状态同步

```typescript
// 服务器发送 STATE_FULL 或 STATE_DELTA
// SDK 自动更新 room.state 并触发事件

room.onStateChange((state, previousState) => {
  // 自动接收状态更新
  console.log('State changed:', state);
});
```

### 2. 消息类型映射

支持两种消息类型：
- **数字** - 直接使用 msgId
- **字符串** - 自动映射到 msgId（使用哈希）

```typescript
// 两种方式都支持
room.onMessage(3101, callback);
room.onMessage('player_action', callback);
```

### 3. 请求/响应模式

```typescript
// 支持异步请求
const response = await room.request('get_info', { playerId: 123 });
console.log(response);
```

### 4. 自动重连

```typescript
const client = new Client(url, {
  autoReconnect: true,
  reconnectDelay: 1000,
  maxReconnectAttempts: 10,
});

// 自动处理断线重连
client.onStateChange((state) => {
  if (state === 'connected') {
    console.log('Reconnected!');
  }
});
```

### 5. 心跳机制

```typescript
// 自动发送心跳保持连接
const client = new Client(url, {
  heartbeatInterval: 20000, // 20秒
});
```

## 使用场景

### 场景1：简单游戏

```typescript
const client = new Client('ws://...');
await client.auth('token');

const room = await client.joinOrCreate('simple_game');

room.onStateChange((state) => {
  updateUI(state);
});

room.send('player_action', { action: 'move' });
```

### 场景2：复杂游戏（带类型）

```typescript
interface PokerState {
  phase: 'betting' | 'playing' | 'showdown';
  players: Player[];
  pot: number;
}

const room = await client.joinOrCreate<PokerState>('poker');

room.onStateChange((state: PokerState) => {
  // 类型安全
  console.log(state.phase);
});
```

### 场景3：React集成

```typescript
function GameComponent() {
  const [state, setState] = useState<GameState | null>(null);
  const roomRef = useRef<Room<GameState>>();
  
  useEffect(() => {
    const init = async () => {
      const client = new Client('ws://...');
      await client.auth('token');
      
      const room = await client.joinOrCreate<GameState>('game');
      roomRef.current = room;
      
      room.onStateChange((newState) => {
        setState(newState);
      });
    };
    
    init();
    
    return () => {
      roomRef.current?.leave();
    };
  }, []);
  
  return <div>{/* render state */}</div>;
}
```

### 场景4：Unity集成（未来）

```csharp
// C# API 设计
var client = new Client("ws://...");
await client.Auth("token");

var room = await client.JoinOrCreate<GameState>("poker");

room.OnStateChange += (state) => {
    Debug.Log("State: " + state);
};

room.Send("action", new { type = "move" });
```

## 与旧版本对比

### 旧版本 (GameClient)

```typescript
const client = new GameClient('ws://...');
await client.connect();
await client.authenticate('token');
const roomId = await client.joinOrCreate('game');

// 直接监听 msgId
client.on(MessageId.PLAYER_JOINED, (payload) => {
  console.log(payload);
});

// 直接发送
client.send(MessageId.PLAYER_ACTION, { action: 'move' });
```

**缺点：**
- 没有 Room 抽象
- 状态管理需要手动处理
- API 不够直观
- 类型支持不够好

### 新版本 (Client + Room)

```typescript
const client = new Client('ws://...');
await client.auth('token');
const room = await client.joinOrCreate<GameState>('game');

// 房间级别的状态管理
room.onStateChange((state) => {
  console.log(state);
});

// 消息类型更灵活
room.onMessage('player_joined', (payload) => {
  console.log(payload);
});

// 房间级别的发送
room.send('player_action', { action: 'move' });
```

**优点：**
- ✅ Room 抽象更清晰
- ✅ 状态自动管理
- ✅ API 更直观
- ✅ 完整的 TypeScript 支持
- ✅ 类似 Colyseus，学习曲线低

## 后端需要的调整

### 1. 状态同步消息

确保 Worker 发送完整状态：

```typescript
// packages/worker
await room.broadcast(MessageId.STATE_FULL, roomState);
```

### 2. 消息路由

确保消息正确路由到房间：

```typescript
// 已实现，无需修改
```

### 3. 离开房间响应

确保返回 success 字段：

```typescript
// 已在之前修复
```

## 测试计划

### 单元测试
- [ ] Client 连接测试
- [ ] Client 认证测试
- [ ] Room 创建测试
- [ ] Room 加入测试
- [ ] 状态同步测试
- [ ] 消息收发测试
- [ ] 重连测试

### 集成测试
- [ ] 完整游戏流程测试
- [ ] 多房间测试
- [ ] 并发测试
- [ ] 断线重连测试

### 示例项目
- [ ] Blackjack 客户端重写
- [ ] React 示例
- [ ] Vue 示例
- [ ] Unity 示例（未来）

## 发布计划

### Phase 1: 核心功能 ✅
- Client 类
- Room 类
- 基础消息收发
- 状态同步

### Phase 2: 完善功能
- [ ] 增量状态更新（STATE_DELTA）
- [ ] 房间列表查询
- [ ] 重连到房间
- [ ] 更好的错误处理

### Phase 3: 扩展
- [ ] Unity C# SDK
- [ ] 更多示例
- [ ] 性能优化
- [ ] 文档完善

## 文档

- ✅ README.md - 使用指南
- ✅ API 参考
- ✅ 示例代码
- [ ] 视频教程
- [ ] 最佳实践

## 总结

新的 SDK 设计提供了：

1. **更好的开发体验** - 类似 Colyseus 的 API
2. **类型安全** - 完整的 TypeScript 支持
3. **简化开发** - Room 抽象和状态管理
4. **易于扩展** - 支持自定义消息类型
5. **跨平台** - 未来支持 Unity/Unreal

这将极大地简化游戏客户端的开发工作！🎮

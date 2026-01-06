# Simple Chat Example

这是一个使用 @roomkit 框架的简单聊天室示例，展示了**纯 JSON 状态同步**的用法。

## 📖 状态同步说明

本示例使用 **JSON 状态同步**（不使用 `@roomkit/state`），这是推荐给初学者的方式：

**优点：**
- ✅ 简单直接，无需额外配置
- ✅ 无需装饰器，纯 TypeScript 接口
- ✅ 跨语言友好（JavaScript、Python 等客户端都能用）
- ✅ 易于调试和理解

**适用场景：**
- 聊天室、大厅、低频更新场景
- 快速原型开发
- 不需要极致性能的小型游戏

**如果你需要高性能二进制同步（适合 MMO、实时对战），请查看：**
- 📖 [状态同步完整指南](../../docs/STATE_USAGE.md)
- 📦 [@roomkit/state 包](../../packages/state)

## 架构说明

```
客户端 (Client)  ←→  Gateway  ←→  Redis  ←→  Worker
    │                   │                      │
    └─ WebSocket ───────┘                      └─ 房间逻辑
```

- **客户端**: 只需要知道 Gateway 的 WebSocket 地址 (`ws://localhost:27100`)
- **Gateway**: 处理 WebSocket 连接、认证、消息路由
- **Worker**: 处理房间逻辑、状态管理
- **Redis**: Gateway 和 Worker 之间通信的桥梁

**重要**: 客户端代码**不需要**访问 Redis，`.env` 文件只用于 Gateway 和 Worker。

## 功能特性

- ✅ 实时消息发送和接收
- ✅ 多用户聊天室
- ✅ 用户加入/离开通知
- ✅ 完整的 Gateway-Worker 架构演示
- ✅ 纯 JSON 状态同步（易于理解）

## 快速开始

### 1. 安装依赖

```bash
cd examples/simple-chat
pnpm install
```

### 2. 配置 Redis

编辑 `.env` 文件：
```env
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=your-password

# 端口配置（使用统一的 27x00 系列）
GATEWAY_PORT=27100
GATEWAY_ADMIN_PORT=27200
WORKER_ADMIN_PORT=27300
```

### 3. 启动 Redis

```bash
docker run -d --name redis -p 6379:6379 redis:7-alpine \
  --requirepass GatewayWorkerRedis123
```

### 4. 运行

**方式 A: 测试聊天室（JSON 状态同步）**

```bash
# 终端 1: 启动 Gateway
pnpm dev:gateway

# 终端 2: 启动 Worker
pnpm dev:worker

# 终端 3: 运行聊天测试
pnpm test
```

**方式 B: 测试游戏房间（Binary 状态同步）**

```bash
# 确保 Gateway 和 Worker 已启动

# 运行游戏测试
pnpm test:game
```

你会看到：
- ✅ 二进制状态编码和解码
- ✅ 增量更新（只发送变化的字段）
- ✅ 高频状态更新（10 次/秒）
- ✅ 带宽节省 70%+

## 两种房间类型对比

本示例包含两种房间实现，展示不同的状态同步方案：

| 房间类型 | 文件 | 状态同步 | 适用场景 |
|---------|------|---------|---------|
| **ChatRoom** | [chat-room.ts](src/chat-room.ts) | JSON | 聊天室、大厅、低频更新 |
| **GameRoom** | [game-room.ts](src/game-room.ts) | Binary (@roomkit/state) | 实时游戏、高频更新、MMO |

## 代码说明

### Gateway ([src/gateway.ts](src/gateway.ts))

使用简化的 `port` 参数配置：

```typescript
const gateway = await createGateway({
  port: 27100,  // 快捷参数，等同于 ws: { port: 27100 }
  redis: { host: 'localhost', port: 6379, password: '...' },
});
```

### Worker ([src/worker.ts](src/worker.ts))

注册自定义房间类型：

```typescript
const worker = await createWorker({
  redis: '...',
  rooms: { 'chat': ChatRoom },  // 注册聊天室
  admin: { port: 27300 }
});
```

### ChatRoom ([src/chat-room.ts](src/chat-room.ts))

**使用纯 JSON 状态同步**，无需 `@roomkit/state`：

```typescript
// 定义状态类型（纯 TypeScript 接口）
interface ChatRoomState {
  messages: ChatMessage[];
  users: string[];
}

class ChatRoom extends GameRoom<ChatRoomState> {
  async onCreate(options) {
    // 使用普通对象作为状态
    this.state = {
      messages: [],
      users: [],
    };
  }
  
  async onJoin(client) {
    // 直接修改状态
    this.state?.users.push(client.userId);
    
    // 广播给所有客户端
    await this.broadcast('userJoined', { userId: client.userId });
  }
  
  async onMessage(client, msgType, payload) {
    if (msgType === 'sendMessage') {
      const message = {
        userId: client.userId,
        content: payload.content,
        timestamp: Date.now(),
      };
      
      // 保存到状态
      this.state?.messages.push(message);
      
      // 广播新消息
      await this.broadcast('newMessage', message);
    }
  }
}
```

**为什么不用 `@roomkit/state`？**

本示例使用纯 JSON 是为了：
1. 降低学习曲线 - 无需理解装饰器和 Schema
2. 更好的跨平台支持 - JavaScript、Python 客户端都能轻松对接
3. 适合低频更新场景 - 聊天室不需要极致性能

**如果你需要高性能二进制同步（MMO、实时对战），请参考本目录的 GameRoom 示例：**
- 📄 [game-room.ts](src/game-room.ts) - Binary 状态同步示例
- 📄 [test-game.ts](src/test-game.ts) - 测试客户端
- 📖 [状态同步完整指南](../../docs/STATE_USAGE.md)

### GameRoom ([src/game-room.ts](src/game-room.ts))

**使用 @roomkit/state 进行高性能二进制同步：**

```typescript
import { State, Field, MapField } from '@roomkit/state';

// 定义 State 类（使用装饰器）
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
    this.state.startTracking(); // 🔥 开始追踪变化
  }
  
  async onMessage(client, msgType, payload) {
    if (msgType === 'move') {
      const player = this.state?.players.get(client.userId);
      if (player) {
        // 直接修改，框架自动检测变化并发送增量更新
        player.x = payload.x;
        player.y = payload.y;
      }
    }
  }
}
```

**特点：**
- ✅ 二进制编码，节省 70%+ 带宽
- ✅ 增量更新，只发送变化的字段
- ✅ 适合高频更新（10+ 次/秒）
- ✅ 完美支持大型多人游戏

**测试：**
```bash
pnpm test:game
```

**客户端使用：**

```typescript
import { State, Field, MapField } from '@roomkit/state';

// 客户端需要相同的 State 定义
class Player { /* ... */ }
class GameRoomState extends State { /* ... */ }

const room = await client.joinOrCreate<GameRoomState>('game');

// 监听二进制状态
room.onBinaryState((data) => {
  const state = GameRoomState.decode(data.data); // 解码
  room.setState(state);
});

// 监听状态变化
room.onStateChange((state) => {
  state.players.forEach((player) => {
    console.log(`Player ${player.id}: (${player.x}, ${player.y})`);
  });
});
```

**从 v1.1.0 开始，所有生命周期方法都是可选的：**

```typescript
class ChatRoom extends GameRoom {
  // ✅ 只需实现你需要的方法
  
  async onCreate(options) {
    // 可选：初始化房间状态
  }
  
  async onJoin(client, options) {
    // 可选：处理玩家加入
  }
  
  async onMessage(client, msgType, payload) {
    // 可选：处理消息
    this.broadcast('chat', { from: client.userId, ...payload });
  }
  
  // onLeave 和 onDispose 也都是可选的
}
```

```bash
redis-server
```

### 4. 启动服务（两种方式）

**方式 A: 同时启动（推荐）**
```bash
pnpm dev
```

**方式 B: 分别启动（便于调试）**

终端 1 - 启动 Gateway:
```bash
pnpm dev:gateway
```

终端 2 - 启动 Worker:
```bash
pnpm dev:worker
```

### 5. 测试聊天

等待服务启动完成后，在新终端运行：

```bash
pnpm test
```

你会看到三个用户（Alice, Bob, Charlie）自动加入聊天室并互相发送消息。

## 版本说明

当前示例使用 **@roomkit v1.1.0**，享受以下新特性：

- ✅ 简化的 API：`createGateway({ port: 27100, ... })`
- ✅ 可选的生命周期方法：不再需要实现所有抽象方法
- ✅ 统一的端口规范：27x00 系列
- ✅ 完整的 TypeScript 类型定义

查看更多：[CHANGELOG.md](../../CHANGELOG.md)

## 架构说明

```
┌─────────────┐
│   Client    │ ←→ WebSocket
└─────────────┘
       ↓
┌─────────────┐
│   Gateway   │ ←→ Redis Pub/Sub
└─────────────┘
       ↓
┌─────────────┐
│   Worker    │ ←→ Room Logic
└─────────────┘
```

## 项目结构

```
src/
├── gateway.ts        # Gateway 服务 (WebSocket 入口)
├── worker.ts         # Worker 服务 (房间逻辑)
├── chat-room.ts      # 聊天室实现
├── client.ts         # 客户端 SDK 使用示例
└── test-chat.ts      # 完整测试脚本
```

## API 说明

### 客户端消息类型

#### 发送消息
```typescript
{
  type: 'sendMessage',
  data: { content: string }
}
```

#### 接收消息
```typescript
{
  type: 'newMessage',
  data: { 
    userId: string,
    content: string,
    timestamp: number
  }
}
```

#### 用户加入
```typescript
{
  type: 'userJoined',
  data: { userId: string }
}
```

#### 用户离开
```typescript
{
  type: 'userLeft',
  data: { userId: string }
}
```

## 下一步

- 查看 [chat-room.ts](./src/chat-room.ts) 了解房间逻辑实现
- 查看 [client.ts](./src/client.ts) 了解客户端 SDK 使用
- 修改代码实现更多功能（私聊、@提及、表情等）

## 相关资源

- [@roomkit/core](https://www.npmjs.com/package/@roomkit/core)
- [@roomkit/client](https://www.npmjs.com/package/@roomkit/client)
- [@roomkit/gateway](https://www.npmjs.com/package/@roomkit/gateway)
- [@roomkit/worker](https://www.npmjs.com/package/@roomkit/worker)

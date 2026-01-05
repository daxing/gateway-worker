# Gateway-Worker 框架 SDK 设计规范

## 设计原则

### 1. 分层架构

```
┌─────────────────────────────────────────────────────────────────┐
│                     业务层 (开发者代码)                          │
│  ┌──────────────────────┐    ┌──────────────────────┐          │
│  │ GameRoom 子类实现      │    │ 前端游戏逻辑           │          │
│  │ - onCreate/onJoin     │    │ - 状态渲染             │          │
│  │ - onMessage          │    │ - 用户交互             │          │
│  │ - 游戏规则            │    │ - 消息发送             │          │
│  └──────────────────────┘    └──────────────────────┘          │
└─────────────────────────────────────────────────────────────────┘
                              ↕
┌─────────────────────────────────────────────────────────────────┐
│                     框架层 (SDK提供)                            │
│  ┌──────────────────────┐    ┌──────────────────────┐          │
│  │ @roomkit/worker            │    │ @roomkit/client            │          │
│  │ - GameRoom 基类        │    │ - Client              │          │
│  │ - ClientProxy         │    │ - Room                │          │
│  │ - createWorker()      │    │ - 消息路由             │          │
│  └──────────────────────┘    └──────────────────────┘          │
└─────────────────────────────────────────────────────────────────┘
                              ↕
┌─────────────────────────────────────────────────────────────────┐
│                     协议层 (@roomkit/core)                           │
│  - MessageId 定义 (1000-5999 保留)                              │
│  - 消息格式规范                                                  │
│  - Redis 键值规范                                                │
│  - 类型定义                                                      │
└─────────────────────────────────────────────────────────────────┘
```

### 2. 职责分离

#### 框架负责（开发者无需关心）
- WebSocket 连接管理
- 心跳保活
- 消息序列化/反序列化
- 请求/响应匹配
- 房间路由
- 状态同步传输
- Gateway-Worker 通信
- 负载均衡
- 断线检测

#### 开发者负责
- 游戏规则实现
- 消息类型定义（3000-3999）
- 状态结构设计
- 业务逻辑处理
- UI 渲染

---

## 后端 SDK (@roomkit/worker)

### 核心类

#### GameRoom<T>
房间基类，开发者需要继承实现业务逻辑。

```typescript
import { GameRoom, ClientProxy } from '@roomkit/worker';
import { MessageId } from '@roomkit/core';

// 定义状态类型
interface MyGameState {
  round: number;
  players: PlayerData[];
}

// 定义消息ID（使用 3000-3999 范围）
const GameMessageId = {
  PLAYER_ACTION: 3001,
  GAME_EVENT: 3002,
};

class MyGameRoom extends GameRoom<MyGameState> {
  private state: MyGameState = { round: 0, players: [] };

  // 必须实现的生命周期方法
  async onCreate(options: Record<string, unknown>): Promise<void> {
    // 初始化房间配置
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    // 玩家加入处理
    // 发送初始状态
    await client.send(MessageId.STATE_FULL, { state: this.state });
  }

  async onMessage(client: ClientProxy, msgId: number, payload: unknown): Promise<void> {
    // 处理业务消息
    switch (msgId) {
      case GameMessageId.PLAYER_ACTION:
        await this.handlePlayerAction(client, payload);
        break;
    }
  }

  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    // 玩家离开处理
  }

  async onDispose(): Promise<void> {
    // 房间销毁清理
  }
}
```

#### ClientProxy
玩家连接代理，框架提供，用于与玩家通信。

```typescript
interface ClientProxy {
  readonly userId: string;
  readonly gatewayId: string;
  readonly connectionId: string;
  roomId?: string;
  
  // 发送消息给玩家
  send(msgId: number, payload: unknown): Promise<void>;
}
```

### 启动 Worker

```typescript
import { createWorker } from '@roomkit/worker';
import { MyGameRoom } from './my-game-room';

const worker = await createWorker({
  // 可选：Worker ID
  id: process.env.WORKER_ID,
  
  // Redis 配置
  redis: 'redis://localhost:6379',
  
  // 注册房间类型
  rooms: {
    'my-game': MyGameRoom,
  },
  
  // 可选：自定义认证
  auth: async (token) => {
    return { valid: true, userId: token };
  },
  
  // 可选：Admin API
  admin: { port: 18080, enabled: true },
});

await worker.listen();
```

---

## 前端 SDK (@roomkit/client)

### 核心类

#### Client
主客户端类，管理连接和房间。

```typescript
import { Client } from '@roomkit/client';

// 创建客户端
const client = new Client('ws://localhost:27100/ws', {
  autoReconnect: true,
  requestTimeout: 5000,
});

// 连接并认证
await client.auth('player_token');

// 加入或创建房间
const room = await client.joinOrCreate<MyGameState>('my-game', {
  // 可选配置
});

// 获取房间列表
const rooms = await client.getAvailableRooms('my-game');
```

#### Room<T>
房间类，处理房间内的通信和状态。

```typescript
// 监听状态变化（全量更新触发）
room.onStateChange((state, previousState) => {
  console.log('New state:', state);
});

// 监听特定消息
room.onMessage(GameMessageId.GAME_EVENT, (payload) => {
  console.log('Game event:', payload);
});

// 监听玩家加入/离开
room.onMessage(MessageId.PLAYER_JOINED, ({ userId, name }) => {
  console.log(`${name} joined`);
});

// 发送消息
room.send(GameMessageId.PLAYER_ACTION, { action: 'move', x: 10 });

// 离开房间
await room.leave();
```

---

## 消息ID 规范

```typescript
// @roomkit/core 中定义
export enum MessageId {
  // 系统消息 1000-1999（框架保留）
  AUTH_REQ = 1001,
  AUTH_RES = 1002,
  HEARTBEAT = 1003,
  HEARTBEAT_ACK = 1004,
  
  // 房间管理 2000-2999（框架保留）
  CREATE_ROOM_REQ = 2001,
  JOIN_ROOM_REQ = 2003,
  LEAVE_ROOM_REQ = 2005,
  JOIN_OR_CREATE_REQ = 2009,
  
  // 游戏逻辑 3000-3999（用户自定义）
  USER_MESSAGE_START = 3000,
  
  // 状态同步 4000-4999（框架保留）
  STATE_FULL = 4001,      // 全量状态
  STATE_DELTA = 4002,     // 增量更新
  PLAYER_JOINED = 4003,   // 玩家加入通知
  PLAYER_LEFT = 4004,     // 玩家离开通知
  ROOM_CLOSING = 4005,    // 房间关闭通知
  
  // 错误 5000-5999（框架保留）
  ERROR = 5000,
}

// 用户自定义消息示例
const MyMessageId = {
  PLAYER_ACTION: 3001,
  ACTION_RESULT: 3002,
  GAME_START: 3010,
  GAME_END: 3011,
};
```

---

## 最简开发流程

### 后端（3个文件）

1. **types.ts** - 定义消息和状态类型
2. **game-room.ts** - 实现 GameRoom 子类
3. **worker.ts** - 启动 Worker

### 前端（2个步骤）

1. 创建 Client 并连接
2. 加入房间并监听状态

### 示例项目结构

```
my-game/
├── backend/
│   ├── src/
│   │   ├── types.ts        # 消息/状态定义
│   │   ├── game-room.ts    # 房间实现
│   │   └── worker.ts       # 启动入口
│   ├── package.json
│   └── tsconfig.json
└── frontend/
    ├── src/
    │   ├── game.ts         # 游戏逻辑
    │   └── main.ts         # 入口
    └── package.json
```

---

## 测试建议

### 单元测试
- 房间逻辑测试（mock ClientProxy）
- 消息处理测试

### 集成测试
- 使用 simple-test 示例模式
- 验证连接、房间、消息、状态

### 压力测试
- 多客户端并发
- 消息吞吐量
- 状态同步延迟

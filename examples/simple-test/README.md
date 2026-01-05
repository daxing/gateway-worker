# Simple Test Example - 框架验证测试

这是一个极简的框架验证示例，用于测试和观察 Gateway-Worker 框架的核心功能。

## 设计目标

1. **可测可观察** - 所有状态变化都有日志输出
2. **最简化开发** - 展示框架的最小使用方式
3. **功能完整** - 覆盖框架核心功能：连接、认证、房间、消息、状态同步

## 测试功能点

- ✅ 连接 Gateway
- ✅ 用户认证
- ✅ 创建/加入房间
- ✅ 多玩家同步
- ✅ 消息收发
- ✅ 状态同步（全量 + 增量）
- ✅ 断线重连
- ✅ 房间生命周期

## 目录结构

```
simple-test/
├── backend/
│   ├── src/
│   │   ├── worker.ts          # Worker 启动入口
│   │   ├── test-room.ts       # 测试房间实现
│   │   └── types.ts           # 消息类型定义
│   ├── package.json
│   └── tsconfig.json
├── client/
│   ├── test-single.ts         # 单客户端测试
│   ├── test-multi.ts          # 多客户端测试
│   ├── test-state-sync.ts     # 状态同步测试
│   └── test-reconnect.ts      # 断线重连测试
└── README.md
```

## 快速开始

### 1. 启动基础设施

```bash
# 在项目根目录
docker-compose up -d redis
pnpm run start:gateway  # 或 docker-compose up gateway
```

### 2. 启动 Worker

```bash
cd examples/simple-test/backend
pnpm install
pnpm run dev
```

### 3. 运行测试

```bash
# 单客户端测试
pnpm run test:single

# 多客户端测试
pnpm run test:multi

# 状态同步测试
pnpm run test:state

# 断线重连测试
pnpm run test:reconnect

# 运行所有测试
pnpm run test:all
```

## 框架SDK设计理念

### 后端开发者视角（@roomkit/worker）

```typescript
import { createWorker, GameRoom, ClientProxy, MessageId } from '@roomkit/worker';

// 1. 定义房间类（只需实现业务逻辑）
class MyRoom extends GameRoom<MyState> {
  async onCreate(options) { /* 初始化 */ }
  async onJoin(client, options) { /* 玩家加入 */ }
  async onMessage(client, msgId, payload) { /* 处理消息 */ }
  async onLeave(client, reason) { /* 玩家离开 */ }
  async onDispose() { /* 房间销毁 */ }
}

// 2. 启动 Worker（一行代码）
const worker = await createWorker({
  redis: 'redis://localhost:6379',
  rooms: { 'my-game': MyRoom }
});
await worker.listen();
```

### 前端开发者视角（@roomkit/client）

```typescript
import { Client } from '@roomkit/client';

// 1. 创建客户端并连接
const client = new Client('ws://localhost:18080/ws');
await client.auth('my-token');

// 2. 加入房间（会自动接收初始状态）
const room = await client.joinOrCreate<MyState>('my-game');

// 3. 监听状态变化
room.onStateChange((state) => console.log('State:', state));

// 4. 监听自定义消息
room.onMessage(3001, (msg) => console.log('Message:', msg));

// 5. 发送消息
room.send(3001, { action: 'test' });
```

## 框架分层设计

```
┌─────────────────────────────────────────────────────────────┐
│                      业务层 (用户代码)                        │
│  - GameRoom 子类实现                                         │
│  - 消息处理逻辑                                              │
│  - 游戏状态管理                                              │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                     框架层 (@roomkit/worker, @roomkit/client)          │
│  - 连接管理                                                  │
│  - 认证处理                                                  │
│  - 房间生命周期                                              │
│  - 消息路由                                                  │
│  - 状态同步                                                  │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                     协议层 (@roomkit/core)                        │
│  - MessageId 定义                                           │
│  - 消息格式                                                  │
│  - Redis 键值规范                                            │
└─────────────────────────────────────────────────────────────┘
```

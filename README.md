# Gateway-Worker 分布式游戏服务器框架

[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-blue.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-18+-green.svg)](https://nodejs.org/)
[![Redis](https://img.shields.io/badge/Redis-7+-red.svg)](https://redis.io/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

一个专为高并发、高可用性设计的分布式游戏服务器解决方案，采用 TypeScript 开发，基于 **WebSocket + Redis** 实现高效、安全、稳定的消息转发机制。

## ✨ 核心特性

- 🚀 **高性能架构** - Gateway专注连接管理，Worker专注业务逻辑，职责清晰
- ⚡ **多Gateway支持** - 支持多实例负载均衡，水平扩展能力
- 🔄 **双通道RPC** - 通过Redis Pub/Sub实现Gateway-Worker高效通信
- 🎮 **Colyseus风格** - 完整的房间生命周期管理API
- 💪 **弹性伸缩** - Gateway和Worker可独立水平扩展
- 🛡️ **熔断保护** - 内置熔断器，防止级联故障
- 🔧 **运维友好** - 完善的Admin API、指标监控和房间迁移
- 🧪 **测试完备** - 单元测试、集成测试、负载测试全覆盖

## 📋 目录

- [快速开始](#快速开始)
- [状态同步指南](#状态同步指南)
- [TypeScript 类型指南](#typescript-类型指南)
- [多Gateway部署](#多gateway部署)
- [系统架构](#系统架构)
- [Framework Design](#framework-design)
- [测试](#测试)
- [部署](#部署)
- [性能基准](#性能基准)

## 🚀 快速开始

### 环境要求

- **Node.js** >= 18.0.0
- **pnpm** >= 8.0.0  
- **Redis** 7+
- **Docker** (可选，用于容器化部署)

### 安装

```bash
# 从 npm 安装
npm install @roomkit/gateway @roomkit/worker @roomkit/client

# 或使用 pnpm
pnpm add @roomkit/gateway @roomkit/worker @roomkit/client
```

### 环境变量配置

框架使用 **`GW_`** 前缀的环境变量。你可以：
1. 在代码中直接配置（推荐）
2. 或创建 `.env` 文件

```bash
# .env 示例（可选）
GW_REDIS_HOST=localhost
GW_REDIS_PORT=6379
GW_REDIS_PASSWORD=your-password

# Gateway 端口配置
GW_GATEWAY_PORT=27100        # WebSocket 端口
GW_GATEWAY_ADMIN_PORT=27200  # 管理 API 端口

# Worker 端口配置  
GW_WORKER_ADMIN_PORT=27300   # Worker 管理 API 端口
```

**推荐端口范围**：使用 **27x00** 系列端口
- Gateway WebSocket: `27100`
- Gateway Admin: `27200`
- Worker Admin: `27300`

### 快速示例

**1. 创建 Gateway (gateway.ts)**
```typescript
import { createGateway } from '@roomkit/gateway';

const gateway = await createGateway({
  port: 27100,  // WebSocket 端口（快捷参数）
  redis: 'redis://:password@localhost:6379',
  admin: { port: 27200 }
});

await gateway.listen();
console.log(`Gateway 运行在 ws://localhost:27100`);
```

**2. 创建 Worker (worker.ts)**
```typescript
import { createWorker, GameRoom } from '@roomkit/worker';

class ChatRoom extends GameRoom {
  // 所有生命周期方法都是可选的，只需实现你需要的
  async onMessage(client, msgType, payload) {
    // 广播消息给所有玩家
    this.broadcast('chat', { 
      from: client.userId, 
      message: payload 
    });
  }
}

const worker = await createWorker({
  redis: 'redis://:password@localhost:6379',
  rooms: { 'chat': ChatRoom },
  admin: { port: 27300 }
});

await worker.listen();
console.log('Worker 已启动');
```

**3. 客户端连接 (client.ts)**
```typescript
import { Client } from '@roomkit/client';

const client = new Client('ws://localhost:27100');
await client.connect();
await client.auth('user-token');

const room = await client.joinOrCreate('chat', 'room-1');

room.onMessage('chat', (data) => {
  console.log(`${data.from}: ${data.message}`);
});

room.send('chat', 'Hello World!');
```

查看完整示例：[examples/simple-chat](examples/simple-chat/)

### 启动服务

**单实例模式：**
```bash
# 启动Redis
docker run -d --name redis -p 6379:6379 redis:7-alpine

# 启动服务
pnpm dev
```

**多Gateway模式（推荐）：**
```bash
cd examples/blackjack
./start-simple-multi.sh
```

## ⚡ 多Gateway部署

支持多个Gateway实例同时运行，实现真正的负载均衡：

### 服务端口分配

| 服务 | 端口 | 说明 |
|------|------|------|
| Gateway-1 WebSocket | 27100 | 主WebSocket连接 |
| Gateway-1 Admin | 27200 | Gateway-1管理接口 |
| Worker Admin | 28200 | Worker管理接口 |  
| Gateway-2 WebSocket | 27101 | 备用WebSocket连接 |
| Gateway-2 Admin | 27201 | Gateway-2管理接口 |

### 负载测试

```bash
cd examples/blackjack

# 运行多Gateway负载测试
npx ts-node multi-gateway-test.ts

# 单客户端测试  
npx ts-node test-client.ts

# 压力测试
npx ts-node stress-test.ts
```

### 健康检查

```bash
# 检查各服务状态
curl http://localhost:18081/admin/health  # Gateway-1
curl http://localhost:18084/admin/health  # Gateway-2  
curl http://localhost:18082/admin/health  # Worker
```
pnpm build:shared
```

### 启动开发环境

```bash
# 启动 Redis
pnpm dev:redis

# 启动 Gateway (终端1)
pnpm dev:gateway

# 启动 Worker (终端2)
pnpm dev:worker
```

服务端口：
- **Gateway WebSocket**: `ws://localhost:3001/ws`
- **Gateway Admin API**: `http://localhost:3001`
- **Worker Admin API**: `http://localhost:3002`
- **Redis**: `localhost:6379`

### 测试连接

```bash
# 运行测试客户端
npx ts-node scripts/test-client.ts

# 或使用WebSocket客户端连接
wscat -c ws://localhost:3001/ws
```

## 🏗️ 系统架构

### 整体架构

```
┌─────────────────────────────────────────────────────────┐
│                     客户端层                              │
│              WebSocket 客户端                            │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│                  Gateway 层                              │
│  - WebSocket 连接管理                                     │
│  - 消息路由转发                                           │
│  - 连接状态同步                                           │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│                   Redis 层                               │
│  - 服务发现 (Worker注册)                                  │
│  - 消息队列 (RPC通道)                                     │
│  - 状态存储 (会话、房间)                                   │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│                  Worker 层                               │
│  - 房间生命周期管理                                        │
│  - 游戏逻辑处理                                           │
│  - 状态同步                                               │
└─────────────────────────────────────────────────────────┘
```

### 核心通信机制

**三个关键的Redis Pub/Sub通道：**

1. **`gf:rpc:worker:{workerId}`** - Gateway → Worker 请求
2. **`gf:rpc:gateway:{gatewayId}`** - Worker → Gateway 响应
3. **`gf:broadcast`** - Worker → 所有Gateway 广播

消息流示例：

```
Client -> Gateway -> Redis(gf:rpc:worker:w1) -> Worker
                                                   ↓ 处理
Client <- Gateway <- Redis(gf:rpc:gateway:g1) <- Worker
```

## 💡 核心概念

### Gateway 职责

- ✅ 维持WebSocket连接
- ✅ 消息路由转发
- ✅ 连接状态管理
- ❌ **不负责** 用户鉴权
- ❌ **不负责** 业务逻辑

### Worker 职责

- ✅ 房间创建和销毁
- ✅ 游戏逻辑处理
- ✅ 状态同步
- ✅ 用户鉴权
- ❌ **不负责** 连接管理

## 📚 状态同步指南

框架提供两种状态同步方案：

### 方案 1: JSON 状态同步（推荐新手）

简单直接，无需额外配置：

```typescript
// Worker 端
interface GameState {
  players: string[];
  score: number;
}

class MyRoom extends GameRoom<GameState> {
  async onCreate() {
    this.state = { players: [], score: 0 };
  }
}

// Client 端
const room = await client.joinOrCreate<GameState>('my-room');
room.onStateChange((state) => {
  console.log(state.players, state.score); // ✓ 类型安全
});
```

### 方案 2: 二进制状态同步（高性能）

使用 `@roomkit/state` 实现高性能二进制同步：

```typescript
// 共享状态定义
import { State, Field, MapField } from '@roomkit/state';

class Player {
  @Field('string') id: string = '';
  @Field('number') score: number = 0;
}

class GameState extends State {
  @MapField(Player) players = new Map();
}

// Worker 使用
class MyRoom extends GameRoom<GameState> {
  async onCreate() {
    this.state = new GameState();
    this.state.startTracking();
  }
}

// Client 使用
const room = await client.joinOrCreate<GameState>('my-room');
room.onBinaryState((data) => {
  const state = GameState.decode(data.data);
  room.setState(state);
});
```

**性能对比：**
- JSON: 简单易用，适合低频更新
- Binary: 带宽节省 70%+，适合高频更新（MMO、实时对战）

**详细文档：** 📖 [状态同步完整指南](docs/STATE_USAGE.md)

## 🎯 TypeScript 类型指南

v1.1.2+ 提供改进的类型系统，使用 `unknown` 替代 `any`：

```typescript
// ✅ 推荐：显式指定类型
interface MyGameState {
  score: number;
  players: string[];
}

const room = await client.joinOrCreate<MyGameState>('game');

room.onStateChange((state) => {
  console.log(state.score); // ✓ 完整的类型推断
});

// ✅ 推荐：为消息指定类型
interface ChatMessage {
  userId: string;
  content: string;
}

room.onMessage<ChatMessage>('chat', (msg) => {
  console.log(msg.userId, msg.content); // ✓ 类型安全
});
```

**类型辅助工具：**

```typescript
import { defineMessageHandlers, createTypedSender } from '@roomkit/client';

// 定义消息类型映射
interface MyMessages {
  move: { x: number; y: number };
  chat: { content: string };
}

// 类型安全的发送器
const send = createTypedSender<MyMessages>(room);
send('move', { x: 10, y: 20 }); // ✓ 智能提示

// 类型安全的处理器
const handlers = defineMessageHandlers<MyMessages>()({
  move: (msg) => console.log(msg.x, msg.y),
  chat: (msg) => console.log(msg.content),
});
```

**详细文档：** 📖 [TypeScript 类型完整指南](docs/TYPESCRIPT_GUIDE.md)

### 房间生命周期

参考 [Colyseus](https://colyseus.io/) 设计：

```typescript
class GameRoom {
  onCreate(options): Promise<void>
  onJoin(client, options): Promise<void>
  onMessage(client, msgId, payload): void
  onLeave(client, reason): Promise<void>
  onDispose(): Promise<void>
}
```

## 📚 Framework Design

### 创建自定义房间

```typescript
// packages/worker/src/room/rooms/my-game-room.ts
import { GameRoom, ClientProxy } from '../game-room';

export class MyGameRoom extends GameRoom {
  private gameState = {
    players: new Map(),
    started: false,
  };

  async onCreate(options: any): Promise<void> {
    console.log('房间创建:', this.roomId);
    // 初始化游戏状态
  }

  async onJoin(client: ClientProxy, options: any): Promise<void> {
    console.log('玩家加入:', client.userId);
    
    // 添加玩家
    this.gameState.players.set(client.userId, {
      id: client.userId,
      score: 0,
    });

    // 广播玩家加入
    client.broadcast(MessageId.PLAYER_JOINED, {
      userId: client.userId,
    });

    // 发送完整状态给新玩家
    client.send(MessageId.STATE_FULL, this.gameState);
  }

  onMessage(client: ClientProxy, msgId: number, payload: any): void {
    switch (msgId) {
      case 3001: // 自定义游戏操作
        this.handleGameAction(client, payload);
        break;
    }
  }

  private handleGameAction(client: ClientProxy, payload: any): void {
    // 处理游戏逻辑
    
    // 响应操作者
    client.send(3002, { success: true });
    
    // 广播给其他玩家
    client.broadcast(3003, { 
      userId: client.userId, 
      action: payload 
    });
  }

  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    console.log('玩家离开:', client.userId, reason);
    
    this.gameState.players.delete(client.userId);
    
    // 通知其他玩家
    this.broadcast(MessageId.PLAYER_LEFT, {
      userId: client.userId,
    });
  }

  async onDispose(): Promise<void> {
    console.log('房间销毁:', this.roomId);
    // 清理资源
  }
}
```

### 注册房间类型

```typescript
// packages/worker/src/room/room-registry.service.ts
this.roomTypes.set('my-game', MyGameRoom);
```

### 消息协议定义

```typescript
// packages/shared/src/protocol/messages.ts
export enum MessageId {
  // 系统消息 1000-1999
  AUTH_REQ = 1001,
  AUTH_RES = 1002,
  
  // 房间管理 2000-2999
  CREATE_ROOM_REQ = 2001,
  CREATE_ROOM_RES = 2002,
  
  // 自定义游戏消息 3000+
  MY_GAME_ACTION = 3001,
  MY_GAME_RESULT = 3002,
}
```

## 🧪 测试

### 运行测试

```bash
# 运行所有测试
pnpm test

# 运行Gateway测试
pnpm --filter @roomkit/gateway test

# 运行Worker测试
pnpm --filter @roomkit/worker test

# 运行端到端测试
pnpm --filter @roomkit/gateway test e2e
```

### 负载测试

```bash
# 连接测试 - 1000个并发连接
npx ts-node scripts/load-test.ts --scenario connections --clients 1000

# 消息吞吐测试 - 100个客户端，持续60秒，每秒10条消息
npx ts-node scripts/load-test.ts --scenario messages --clients 100 --duration 60 --rate 10

# 房间测试 - 100个房间，每房间4个玩家
npx ts-node scripts/load-test.ts --scenario rooms --rooms 100 --players 4

# 压力测试
npx ts-node scripts/load-test.ts --scenario stress --clients 500 --duration 120
```

## 🐳 部署

### Docker Compose (开发环境)

```bash
# 构建镜像
docker compose build

# 启动所有服务
docker compose up -d

# 查看日志
docker compose logs -f

# 停止服务
docker compose down
```

### 生产部署

```bash
# 构建生产镜像
pnpm docker:prod:build

# 启动生产环境 (3 Gateway + 3 Worker + Nginx + Prometheus + Grafana)
pnpm docker:prod:up

# 查看生产日志
docker compose -f docker-compose.prod.yml logs -f

# 停止生产环境
pnpm docker:prod:down
```

生产环境端口：
- **Nginx负载均衡**: `http://localhost:80` (WebSocket: `/ws`)
- **Prometheus**: `http://localhost:9090`
- **Grafana**: `http://localhost:3000` (admin/admin)

详见 [部署文档](docs/DEPLOYMENT.md)

## 📊 性能基准

基于单机测试（4核8G）：

| 指标 | 数值 |
|------|------|
| 单Gateway连接数 | 10,000+ |
| 消息吞吐 | 50,000 msg/s |
| P99延迟 | < 50ms |
| 房间数 | 1,000+ |

## 📖 文档

- [Framework Design](docs/FRAMEWORK_DESIGN.md) - System architecture and framework design specifications
- [部署指南](docs/DEPLOYMENT.md) - 生产环境部署和运维手册
- [API文档](docs/api.md) - 消息协议和API接口
- [运维手册](docs/ops.md) - 部署、监控、故障排查

## 🛠️ 技术栈

- **框架**: [NestJS](https://nestjs.com/)
- **WebSocket**: [ws](https://github.com/websockets/ws)
- **Redis**: [ioredis](https://github.com/redis/ioredis)
- **测试**: [Jest](https://jestjs.io/)
- **构建**: [TypeScript](https://www.typescriptlang.org/)

## 🗂️ 项目结构

```
gateway-worker-lab/
├── packages/
│   ├── gateway/          # Gateway服务
│   │   ├── src/
│   │   │   ├── ws/       # WebSocket网关
│   │   │   ├── connection/ # 连接管理
│   │   │   ├── ratelimit/  # 限流
│   │   │   └── admin/    # 管理API
│   │   └── test/         # 测试
│   ├── worker/           # Worker服务
│   │   ├── src/
│   │   │   ├── room/     # 房间管理
│   │   │   ├── auth/     # 鉴权
│   │   │   ├── migration/ # 房间迁移
│   │   │   └── circuit-breaker/ # 熔断器
│   │   └── test/
│   └── shared/           # 共享库
│       └── src/
│           ├── protocol/ # 消息协议
│           ├── redis/    # Redis工具
│           └── types/    # 类型定义
├── scripts/              # 工具脚本
│   ├── test-client.ts    # 测试客户端
│   └── load-test.ts      # 负载测试
├── docs/                 # 文档
└── docker-compose.yml    # Docker配置
```

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

## 📄 License

MIT License

## 🙏 致谢

本项目设计灵感来源于：
- [Colyseus](https://colyseus.io/) - 房间生命周期设计
- [Socket.io](https://socket.io/) - WebSocket抽象
- [NestJS](https://nestjs.com/) - 框架设计

---

**Made with ❤️ for game developers**

# RoomKit - 分布式多人游戏服务器框架

<div align="center">

[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-blue.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-18+-green.svg)](https://nodejs.org/)
[![Redis](https://img.shields.io/badge/Redis-7+-red.svg)](https://redis.io/)
[![Unity](https://img.shields.io/badge/Unity-2021.3+-purple.svg)](https://unity.com/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**企业级分布式游戏服务器框架 | 高性能 | 高可用 | 易扩展**

[快速开始](#快速开始) • [核心特性](#核心特性) • [架构设计](#架构设计) • [示例代码](#示例代码) • [文档](#文档)

</div>

---

## 🎯 什么是 RoomKit？

RoomKit 是一个专为 **多人在线游戏** 设计的分布式服务器框架，采用现代化的 **Gateway-Worker** 架构模式，帮助开发者快速构建高性能、高可用的游戏后端服务。

### 为什么选择 RoomKit？

| 传统单体架构 | RoomKit 分布式架构 |
|------------|------------------|
| ❌ 单点故障风险 | ✅ 多实例负载均衡 |
| ❌ 扩展能力受限 | ✅ 水平无限扩展 |
| ❌ 连接和业务耦合 | ✅ 职责清晰分离 |
| ❌ 运维复杂度高 | ✅ 独立部署升级 |
| ❌ 性能瓶颈明显 | ✅ 高并发支持 |

---

## ✨ 核心特性

### 🚀 高性能架构

**Gateway-Worker 分离设计**
- **Gateway**: 专注 WebSocket 连接管理和消息路由
- **Worker**: 专注游戏业务逻辑处理
- **Redis**: 作为高速消息总线和状态存储

```
10,000+ 并发连接 | 毫秒级消息延迟 | 99.9% 可用性
```

### ⚡ 多实例负载均衡

- ✅ 支持多个 Gateway 实例同时运行
- ✅ 支持多个 Worker 实例分担负载
- ✅ 自动服务发现和健康检查
- ✅ 弹性伸缩，按需扩容

### 🎮 类 Colyseus API

如果你熟悉 Colyseus，那么你会立刻上手 RoomKit：

```typescript
// 创建房间
class GameRoom extends Room {
  async onCreate(options) {
    this.setState({ players: [] });
  }
  
  async onJoin(client, options) {
    this.state.players.push(client.userId);
    this.broadcast('player_joined', { userId: client.userId });
  }
  
  async onMessage(client, msgType, payload) {
    // 处理游戏消息
  }
}
```

### 🛡️ 企业级可靠性

- **熔断保护**: 内置熔断器防止级联故障
- **优雅重启**: 支持房间迁移和连接转移
- **健康检查**: 完善的监控和告警机制
- **限流保护**: 多级限流防止资源耗尽

### 🔧 运维友好

- **Admin API**: 查看服务状态、房间列表、玩家信息
- **指标监控**: Prometheus 集成，实时监控系统指标
- **日志追踪**: 结构化日志，方便问题排查
- **热更新**: 支持不停机更新 Worker 业务逻辑

### 🌍 多平台客户端

| 平台 | SDK | 状态 |
|------|-----|------|
| **TypeScript/JavaScript** | [@roomkit/client](https://www.npmjs.com/package/@roomkit/client) | ✅ 稳定 |
| **Unity C#** | [client-csharp](packages/client-csharp) | ✅ 稳定 |
| **Unreal C++** | 规划中 | 🚧 开发中 |
| **Godot** | 规划中 | 📋 计划 |

---

## 🏗️ 架构设计

### 整体架构图

```
┌─────────────────────────────────────────────────────┐
│                  客户端层                             │
│   Web | Unity | Unreal | Cocos | Native Apps       │
└───────────────────┬─────────────────────────────────┘
                    │ WebSocket
                    ▼
┌─────────────────────────────────────────────────────┐
│              Gateway 集群 (负载均衡)                  │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐          │
│  │Gateway-1 │  │Gateway-2 │  │Gateway-N │          │
│  │  :27100  │  │  :27101  │  │  :2710N  │          │
│  └──────────┘  └──────────┘  └──────────┘          │
│        │              │              │               │
│        └──────────────┼──────────────┘               │
└──────────────────────┬──────────────────────────────┘
                       │ Redis Pub/Sub
                       ▼
┌─────────────────────────────────────────────────────┐
│                 Redis 消息总线                        │
│  - RPC 通道 (gf:rpc:*)                               │
│  - 广播通道 (gf:broadcast)                           │
│  - 状态存储 (session/room)                           │
└──────────────────────┬──────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────┐
│               Worker 集群 (游戏逻辑)                  │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐          │
│  │ Worker-1 │  │ Worker-2 │  │ Worker-N │          │
│  │  房间池   │  │  房间池   │  │  房间池   │         │
│  └──────────┘  └──────────┘  └──────────┘          │
└─────────────────────────────────────────────────────┘
```

### 核心通信机制

**双向 RPC 通道设计**

```typescript
// Gateway → Worker (请求)
gf:rpc:worker:{workerId}

// Worker → Gateway (响应)
gf:rpc:gateway:{gatewayId}

// Worker → All Gateways (广播)
gf:broadcast
```

---

## 🚀 快速开始

### 安装

**TypeScript/JavaScript**
```bash
npm install @roomkit/gateway @roomkit/worker @roomkit/client
```

**Unity C#**
```bash
# 通过 UPM 或直接复制文件
# 详见：packages/client-csharp/INSTALLATION.md
```

### 30 秒创建你的第一个多人游戏

#### 1️⃣ 创建 Gateway

```typescript
import { createGateway } from '@roomkit/gateway';

const gateway = await createGateway({
  port: 27100,
  redis: 'redis://localhost:6379'
});

await gateway.listen();
console.log('🚀 Gateway running on ws://localhost:27100');
```

#### 2️⃣ 创建 Worker

```typescript
import { createWorker, Room } from '@roomkit/worker';

class ChatRoom extends Room {
  async onMessage(client, msgType, payload) {
    // 广播消息给所有玩家
    this.broadcast('chat', {
      from: client.userId,
      message: payload.text,
      timestamp: Date.now()
    });
  }
}

const worker = await createWorker({
  redis: 'redis://localhost:6379',
  rooms: { 'chat': ChatRoom }
});

await worker.listen();
console.log('✅ Worker ready');
```

#### 3️⃣ 客户端连接

**TypeScript 客户端**
```typescript
import { Client } from '@roomkit/client';

const client = new Client('ws://localhost:27100');
await client.auth('user-token');

const room = await client.joinOrCreate('chat', 'lobby');

room.onMessage('chat', (data) => {
  console.log(`${data.from}: ${data.message}`);
});

room.send('chat', { text: 'Hello RoomKit!' });
```

**Unity C# 客户端**
```csharp
using RoomKit;

var client = new RoomKitClient("ws://localhost:27100/ws");
await client.AuthAsync("user-token");

var room = await client.JoinOrCreateAsync<GameState>("chat", "lobby");

room.OnMessage<ChatMessage>("chat", (msg) => {
    Debug.Log($"{msg.From}: {msg.Message}");
});

room.Send("chat", new { text = "Hello from Unity!" });
```

---

## 📊 示例代码

### 🃏 德州扑克游戏

```typescript
class PokerRoom extends Room {
  private deck: Card[];
  private players: Map<string, Player>;
  
  async onCreate(options) {
    this.setState({
      phase: 'waiting',
      pot: 0,
      communityCards: []
    });
  }
  
  async onJoin(client, options) {
    this.players.set(client.userId, {
      chips: 1000,
      hand: [],
      bet: 0
    });
    
    if (this.players.size >= 2) {
      this.startGame();
    }
  }
  
  async onMessage(client, msgType, payload) {
    switch(msgType) {
      case 'fold':
        this.handleFold(client);
        break;
      case 'raise':
        this.handleRaise(client, payload.amount);
        break;
      case 'call':
        this.handleCall(client);
        break;
    }
  }
  
  private startGame() {
    this.deck = this.shuffleDeck();
    this.dealCards();
    this.setState({ phase: 'preflop' });
    this.broadcast('game_start', { players: this.getPlayersState() });
  }
}
```

### 🎲 实时战斗游戏

```typescript
class BattleRoom extends Room {
  private tickRate = 60; // 60fps
  private gameLoop: NodeJS.Timer;
  
  async onCreate(options) {
    this.setState({
      entities: new Map(),
      projectiles: []
    });
    
    // 开启游戏循环
    this.gameLoop = setInterval(() => {
      this.tick();
    }, 1000 / this.tickRate);
  }
  
  private tick() {
    // 更新实体位置
    for (const [id, entity] of this.state.entities) {
      entity.x += entity.velocityX;
      entity.y += entity.velocityY;
    }
    
    // 碰撞检测
    this.checkCollisions();
    
    // 广播状态快照（优化：增量同步）
    this.broadcast('state_update', this.getStateDelta());
  }
  
  async onMessage(client, msgType, payload) {
    if (msgType === 'move') {
      const entity = this.state.entities.get(client.userId);
      entity.velocityX = payload.x;
      entity.velocityY = payload.y;
    }
  }
  
  async onLeave(client) {
    this.state.entities.delete(client.userId);
  }
  
  async onDispose() {
    clearInterval(this.gameLoop);
  }
}
```

### 🏠 MMO 世界地图

```typescript
class WorldMapRoom extends Room {
  private chunkSize = 100;
  private visibilityRange = 200;
  
  async onJoin(client, options) {
    const player = {
      x: options.spawnX || 0,
      y: options.spawnY || 0,
      chunk: this.getChunk(options.spawnX, options.spawnY)
    };
    
    this.state.players.set(client.userId, player);
    
    // 只发送可见范围内的数据
    this.sendVisibleData(client, player);
  }
  
  async onMessage(client, msgType, payload) {
    if (msgType === 'move') {
      const player = this.state.players.get(client.userId);
      const oldChunk = player.chunk;
      
      player.x = payload.x;
      player.y = payload.y;
      player.chunk = this.getChunk(payload.x, payload.y);
      
      // 切换区块时重新计算可见范围
      if (oldChunk !== player.chunk) {
        this.sendVisibleData(client, player);
      }
      
      // 通知附近玩家
      this.broadcastToNearby(client.userId, 'player_move', {
        userId: client.userId,
        x: player.x,
        y: player.y
      });
    }
  }
  
  private broadcastToNearby(userId: string, msgType: string, data: any) {
    const player = this.state.players.get(userId);
    
    for (const [id, other] of this.state.players) {
      if (id === userId) continue;
      
      const distance = Math.hypot(
        player.x - other.x,
        player.y - other.y
      );
      
      if (distance <= this.visibilityRange) {
        this.send(id, msgType, data);
      }
    }
  }
}
```

---

## 🔥 生产级功能

### 房间迁移

在不中断玩家连接的情况下迁移房间：

```bash
# 通过 Admin API 触发迁移
curl -X POST http://localhost:27200/admin/room/migrate \
  -H "Content-Type: application/json" \
  -d '{
    "roomId": "room_123",
    "targetWorkerId": "worker_2"
  }'
```

### 限流配置

```typescript
const gateway = await createGateway({
  port: 27100,
  redis: 'redis://localhost:6379',
  rateLimit: {
    enabled: true,
    maxRequests: 100,      // 每个连接每窗口最多 100 个请求
    windowMs: 60000,       // 1 分钟窗口
    blockDurationMs: 300000 // 超限封禁 5 分钟
  }
});
```

### 熔断配置

```typescript
const worker = await createWorker({
  redis: 'redis://localhost:6379',
  rooms: { 'game': GameRoom },
  circuitBreaker: {
    enabled: true,
    failureThreshold: 5,    // 5 次失败后熔断
    resetTimeout: 60000,    // 1 分钟后尝试恢复
    halfOpenRequests: 3     // 半开状态允许 3 个请求
  }
});
```

### Prometheus 监控

```typescript
// Gateway 指标
http://localhost:27100/metrics

// Worker 指标
http://localhost:27300/metrics
```

关键指标：
- `gateway_active_connections` - 活跃连接数
- `gateway_messages_total` - 消息总数
- `worker_active_rooms` - 活跃房间数
- `worker_message_processing_duration` - 消息处理耗时

---

## 📚 完整文档

- 📖 [快速开始指南](README.md#快速开始)
- 🏗️ [架构设计文档](docs/framework/)
- 🎯 [状态同步指南](docs/STATE_USAGE.md)
- 🔧 [TypeScript 类型指南](docs/TYPESCRIPT_GUIDE.md)
- 🚀 [部署指南](docs/DEPLOYMENT.md)
- 🧪 [测试指南](README.md#测试)
- 📦 [SDK 设计文档](docs/SDK_DESIGN.md)

### Unity 开发者

- 📱 [Unity SDK 文档](packages/client-csharp/README.md)
- 🛠️ [安装指南](packages/client-csharp/INSTALLATION.md)
- 📚 [API 参考](packages/client-csharp/README.md#api-文档)
- 💡 [示例代码](packages/client-csharp/Examples/)

---

## 🎯 适用场景

RoomKit 适合以下类型的多人游戏：

| 游戏类型 | 适用性 | 示例 |
|---------|-------|------|
| 🃏 **卡牌游戏** | ⭐⭐⭐⭐⭐ | 德州扑克、炉石传说、万智牌 |
| 🎲 **回合制游戏** | ⭐⭐⭐⭐⭐ | 国际象棋、五子棋、文明 |
| 🎯 **休闲游戏** | ⭐⭐⭐⭐⭐ | 你画我猜、狼人杀、派对游戏 |
| ⚔️ **MOBA 游戏** | ⭐⭐⭐⭐ | 5v5 对战、自走棋 |
| 🏃 **实时动作游戏** | ⭐⭐⭐ | 轻量级动作游戏（建议配合客户端预测） |
| 🌍 **MMO 游戏** | ⭐⭐⭐ | 分区域架构的 MMO（使用房间分片） |

---

## 📊 性能基准

测试环境：
- CPU: 8 Core AMD EPYC 7K62
- RAM: 16GB
- Redis: 7.2-alpine
- Network: localhost

| 指标 | 数值 |
|------|------|
| **并发连接** | 10,000+ |
| **消息吞吐** | 50,000 msg/s |
| **平均延迟** | < 5ms |
| **P99 延迟** | < 20ms |
| **内存占用** | ~200MB (Gateway + Worker) |

---

## 🤝 社区与支持

### 获取帮助

- 📖 [文档中心](README.md)
- 💬 [GitHub Discussions](../../discussions)
- 🐛 [问题反馈](../../issues)
- 📧 联系作者

### 贡献指南

欢迎贡献代码、文档或提出建议！

1. Fork 本仓库
2. 创建特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 提交 Pull Request

---

## 📦 生态系统

| 项目 | 描述 | 状态 |
|------|------|------|
| [@roomkit/gateway](packages/gateway) | Gateway 服务核心 | ✅ 稳定 |
| [@roomkit/worker](packages/worker) | Worker 服务核心 | ✅ 稳定 |
| [@roomkit/client](packages/client) | TypeScript/JS 客户端 | ✅ 稳定 |
| [@roomkit/core](packages/core) | 核心协议和类型 | ✅ 稳定 |
| [@roomkit/state](packages/state) | 二进制状态同步 | ✅ 稳定 |
| [client-csharp](packages/client-csharp) | Unity C# 客户端 | ✅ 稳定 |
| [@roomkit/create](packages/create-roomkit) | 项目脚手架 | ✅ 稳定 |
| roomkit-admin-ui | Web 管理面板 | 🚧 开发中 |
| roomkit-cli | 命令行工具 | 📋 计划中 |

---

## 📄 开源协议

本项目采用 [MIT License](LICENSE) 开源协议。

---

## ⭐ Star History

如果 RoomKit 对你有帮助，请给我们一个 Star ⭐️

[![Star History Chart](https://api.star-history.com/svg?repos=yourusername/roomkit&type=Date)](https://star-history.com/#yourusername/roomkit&Date)

---

<div align="center">

**Built with ❤️ by game developers, for game developers**

[快速开始](#快速开始) • [查看文档](README.md) • [示例项目](examples/)

</div>

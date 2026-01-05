# 框架文档索引

欢迎阅读 Gateway-Worker 实时游戏服务器框架文档。

## 📚 文档目录

### 1. [框架概述](./01_overview.md)
- 简介与核心特性
- 架构图
- 核心概念
- 技术栈

### 2. [架构设计](./02_architecture.md)
- 分层架构详解
- 核心服务说明
- 通信协议
- 扩展性设计
- 故障处理

### 3. [节点生命周期管理](./03_node_lifecycle.md) ⭐
- 设计理念（借鉴ZooKeeper）
- 节点状态机
- 心跳与TTL机制
- 健康检查
- 优雅关闭流程
- 运维场景

### 4. [状态持久化](./04_state_persistence.md) 🚧
- 混合持久化模式
- 定期快照
- 增量事件
- 恢复流程
- 性能优化
- *状态：设计完成，待实施*

### 5. [房间迁移](./05_migration.md) 🚧
- 迁移流程
- 主动迁移
- 被动接管
- 客户端透明性
- 批量迁移
- *状态：设计完成，待实施*

### 6. [Redis数据结构](./06_redis_data_structure.md)
- 命名规范
- 节点注册
- 会话管理
- 房间管理
- 并发控制
- Pub/Sub通道
- 数据清理策略

### 7. [消息协议](./07_message_protocol.md)
- 消息类型定义
- 客户端 ↔ Gateway协议
- Gateway ↔ Worker RPC
- 错误处理
- 消息序列化
- SDK示例

### 8. [部署配置](./08_deployment.md)
- 部署架构
- 环境变量配置
- Redis配置
- Docker部署
- Kubernetes部署
- 监控配置
- 运维操作

## 🚀 快速开始

### 本地开发

```bash
# 1. 安装依赖
pnpm install

# 2. 启动Redis
redis-server --requirepass GatewayWorkerRedis123

# 3. 启动Gateway
cd packages/gateway
GW_GATEWAY_PORT=27100 GW_REDIS_PASSWORD=GatewayWorkerRedis123 pnpm dev

# 4. 启动Worker
cd packages/worker
GW_REDIS_PASSWORD=GatewayWorkerRedis123 pnpm dev

# 5. 运行测试
cd examples/simple-test/client
pnpm test:single
```

### 使用框架

```typescript
// 创建Worker
import { createWorker } from '@roomkit/worker';
import { MyGameRoom } from './my-game-room';

const worker = await createWorker({
  redis: { host: 'localhost', port: 6379 },
  rooms: { 'my-game': MyGameRoom },
  auth: async (token) => ({ valid: true, userId: token }),
});

await worker.listen();
```

```typescript
// 客户端连接
import { Client } from '@roomkit/client';

const client = new Client('ws://localhost:27100');
await client.auth('player_token');

const room = await client.joinOrCreate('my-game', {
  name: 'Player1'
});

room.onStateChange((state) => console.log('State:', state));
room.send('game:move', { x: 10, y: 20 });
```

## 📋 实施状态

### ✅ Phase 1: 节点生命周期管理（已完成）
- [x] 心跳机制
- [x] TTL自动过期
- [x] 健康检查
- [x] 优雅关闭
- [x] Worker过滤逻辑
- [x] 信号处理集成

### 🚧 Phase 2: 状态持久化（设计完成）
- [ ] RoomPersistenceService
- [ ] 定期快照
- [ ] 增量事件记录
- [ ] 恢复机制
- [ ] 集成到RoomManager

### 🚧 Phase 3: 房间迁移（设计完成）
- [ ] RoomMigrationService
- [ ] 主动迁移
- [ ] 被动接管
- [ ] Gateway路由更新
- [ ] 客户端SDK支持

## 🔗 相关链接

- [GitHub仓库](https://github.com/your-org/gateway-worker-lab)
- [问题反馈](https://github.com/your-org/gateway-worker-lab/issues)
- [贡献指南](../CONTRIBUTING.md)

## 📖 推荐阅读顺序

**新手入门**：
1. [框架概述](./01_overview.md) - 了解框架全貌
2. [架构设计](./02_architecture.md) - 理解系统结构
3. [消息协议](./07_message_protocol.md) - 学习API使用

**深入理解**：
4. [节点生命周期管理](./03_node_lifecycle.md) - 可靠性机制
5. [Redis数据结构](./06_redis_data_structure.md) - 存储设计
6. [部署配置](./08_deployment.md) - 生产环境配置

**高级特性**：
7. [状态持久化](./04_state_persistence.md) - 数据安全
8. [房间迁移](./05_migration.md) - 零停机更新

## 💡 设计原则

本框架的设计遵循以下原则：

1. **分离关注点**：Gateway负责连接，Worker负责业务
2. **自动化优先**：心跳、健康检查、故障恢复自动化
3. **优雅降级**：系统部分故障不影响整体可用性
4. **开发友好**：简单API，完整类型支持
5. **生产就绪**：监控、日志、运维工具齐全

## ❓ 常见问题

**Q: Gateway和Worker必须一起部署吗？**  
A: 不必须。可以独立扩展，但需要共享Redis。

**Q: 支持多种游戏类型吗？**  
A: 支持。一个Worker可以注册多种游戏类型。

**Q: 如何实现零停机更新？**  
A: 使用优雅关闭（SIGTERM）+ 滚动更新 + 房间迁移（Phase 3）。

**Q: 性能如何？**  
A: 单Gateway 10,000+连接，单Worker 100+房间，P99延迟 < 50ms。

## 📝 更新日志

### 2025-12-29
- ✅ 完成 Phase 1：节点生命周期管理
- 📝 完成所有文档的初版编写
- 🏗️ 文档结构化，拆分为独立章节

---

**欢迎贡献！** 如果发现文档问题或有改进建议，请提交Issue或PR。

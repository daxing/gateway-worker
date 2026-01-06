# 升级指南

## 从 v1.0.0 升级到 v1.1.0

### 💡 主要改进

v1.1.0 带来了更简洁的 API 和更灵活的开发体验，所有改动都向后兼容。

### 📦 更新依赖

```bash
# 使用 npm
npm update @roomkit/gateway @roomkit/worker @roomkit/client

# 使用 pnpm
pnpm update @roomkit/gateway @roomkit/worker @roomkit/client
```

### 🔄 推荐的代码更新

虽然所有旧代码仍然可以正常工作，但我们推荐进行以下改进：

#### 1. 简化 Gateway 配置

**之前**:
```typescript
const gateway = await createGateway({
  ws: { port: 18080 },
  redis: 'redis://localhost:6379'
});
```

**现在**:
```typescript
const gateway = await createGateway({
  port: 27100,  // 更简洁的端口配置
  redis: 'redis://localhost:6379'
});
```

#### 2. 统一端口号

建议更新为标准端口：

```typescript
// 推荐的端口配置
const gateway = await createGateway({
  port: 27100,        // WebSocket 端口 (原 18080)
  admin: { 
    port: 27200       // Admin API 端口 (原 18081)
  },
  redis: '...'
});

const worker = await createWorker({
  admin: { 
    port: 27300       // Worker Admin 端口 (原 18082)
  },
  redis: '...',
  rooms: { ... }
});
```

#### 3. 简化 GameRoom 实现

**之前** - 必须实现所有抽象方法:
```typescript
class ChatRoom extends GameRoom {
  async onCreate(options) {
    // 必须实现
  }
  
  async onJoin(client, options, auth) {
    // 必须实现
  }
  
  async onLeave(client, reason) {
    // 必须实现
  }
  
  async onMessage(client, msgType, payload) {
    // 必须实现
  }
  
  async onDispose() {
    // 必须实现
  }
}
```

**现在** - 只需实现你需要的方法:
```typescript
class ChatRoom extends GameRoom {
  // onCreate, onJoin, onLeave, onDispose 现在都是可选的
  
  async onMessage(client, msgType, payload) {
    // 只实现你实际需要的方法
    this.broadcast('chat', { from: client.userId, ...payload });
  }
}
```

#### 4. 环境变量

如果你使用 `.env` 文件，注意所有环境变量都使用 `GW_` 前缀：

```env
# 新的标准端口
GW_GATEWAY_PORT=27100
GW_GATEWAY_ADMIN_PORT=27200
GW_WORKER_ADMIN_PORT=27300

# Redis 配置
GW_REDIS_HOST=localhost
GW_REDIS_PORT=6379
GW_REDIS_PASSWORD=your-password
```

### ⚠️ 注意事项

1. **端口冲突**: 如果你已经在使用 27x00 系列端口，需要先停止相关服务
2. **类型检查**: 更新后运行 `tsc --noEmit` 确保没有类型错误
3. **客户端连接**: 如果你更新了服务端端口，记得同步更新客户端的 WebSocket URL

### 🧪 测试你的升级

```bash
# 1. 停止旧服务
pkill -f "node.*gateway"
pkill -f "node.*worker"

# 2. 更新依赖
pnpm update

# 3. 重新构建
pnpm build

# 4. 运行测试
pnpm test

# 5. 启动新服务
pnpm dev:gateway  # 终端 1
pnpm dev:worker   # 终端 2
```

### 📚 更多资源

- [完整 Changelog](CHANGELOG.md)
- [环境变量说明](.env.example)
- [Simple Chat 示例](examples/simple-chat/)
- [API 文档](https://www.npmjs.com/package/@roomkit/gateway)

### 🤝 需要帮助？

如果在升级过程中遇到问题：
1. 检查 [GitHub Issues](https://github.com/daxing/gateway-worker/issues)
2. 查看 [示例代码](examples/)
3. 提交新的 Issue

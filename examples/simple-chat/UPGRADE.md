# Simple Chat - v1.1.0 更新说明

## 🎉 已更新到 @roomkit v1.1.0

本示例已更新使用最新版本的 @roomkit 框架，享受以下新特性。

## ✨ 主要改进

### 1. 简化的 API

**之前 (v1.0.0)**:
```typescript
const gateway = await createGateway({
  ws: { port: 18080 },
  redis: '...'
});
```

**现在 (v1.1.0)**:
```typescript
const gateway = await createGateway({
  port: 27100,  // 更简洁！
  redis: '...'
});
```

### 2. 可选的生命周期方法

**ChatRoom** 类现在不需要实现所有方法：

```typescript
class ChatRoom extends GameRoom {
  // ✅ 所有方法都是可选的，只实现你需要的
  
  async onMessage(client, msgType, payload) {
    // 只需实现实际使用的方法
  }
  
  // onCreate, onJoin, onLeave, onDispose 都是可选的
}
```

### 3. 统一的端口规范

使用 **27x00** 系列端口：
- Gateway WebSocket: **27100** (原 18080)
- Gateway Admin: **27200** (原 18081)
- Worker Admin: **27300** (原 18082)

### 4. 完整的类型定义

所有 API 都有完整的 TypeScript 类型支持：
- `Client` - 完整的类型定义
- `Room` - 完整的类型定义
- `GameRoom` - 完整的类型定义

## 📝 更新步骤

已经完成的更新：

1. ✅ 依赖版本更新到 v1.1.0
2. ✅ 端口配置更新为 27x00 系列
3. ✅ ChatRoom 代码添加注释说明可选方法
4. ✅ Gateway 使用简化的 `port` 参数
5. ✅ 文档更新

## 🚀 快速开始

```bash
# 1. 安装依赖（已自动使用 v1.1.0）
pnpm install

# 2. 启动服务
./start-all.sh

# 3. 运行测试
pnpm test
```

## 🔗 相关链接

- [框架 Changelog](../../CHANGELOG.md)
- [升级指南](../../UPGRADE_GUIDE.md)
- [npm @roomkit/gateway](https://www.npmjs.com/package/@roomkit/gateway)
- [npm @roomkit/worker](https://www.npmjs.com/package/@roomkit/worker)
- [npm @roomkit/client](https://www.npmjs.com/package/@roomkit/client)

## 💡 提示

- 所有旧代码继续兼容，无需强制修改
- 建议逐步采用新的简化 API
- 查看 [src/gateway.ts](src/gateway.ts) 和 [src/chat-room.ts](src/chat-room.ts) 了解最佳实践

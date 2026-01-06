# Changelog

## [1.1.2] - 2026-01-05

### 🎯 重大改进：TypeScript 类型体验优化

- **更严格的类型安全**: 所有泛型默认类型从 `any` 改为 `unknown`
  - `Room<State = unknown>` (原 `Room<State = any>`)
  - `room.onMessage<T = unknown>()` (原 `onMessage<T = any>()`)
  - `client.joinOrCreate<State = unknown>()` (原 `joinOrCreate<State = any>()`)
  - 这将促使开发者显式指定类型，获得更好的 IDE 智能提示

### ✨ 新增类型辅助工具

新增 `type-helpers.ts` 提供 4 个实用工具函数：

- **`defineMessageHandlers<T>()`**: 定义类型安全的消息处理器映射
  ```typescript
  interface MyMessages {
    chat: { content: string };
    move: { x: number; y: number };
  }
  const handlers = defineMessageHandlers<MyMessages>()({
    chat: (msg) => console.log(msg.content),  // 完整类型推断
    move: (msg) => console.log(msg.x, msg.y), // 完整类型推断
  });
  ```

- **`isMessageType<T>(message, keys)`**: 类型守卫，安全检查消息结构
  ```typescript
  room.onMessage('event', (msg) => {
    if (isMessageType<ChatMessage>(msg, ['userId', 'content'])) {
      // msg 现在是 ChatMessage 类型
    }
  });
  ```

- **`assertMessageType<T>(message, keys)`**: 断言消息类型，不匹配时抛出错误

- **`createTypedSender<T>(room)`**: 创建类型安全的消息发送器
  ```typescript
  const send = createTypedSender<GameMessages>(room);
  send('move', { x: 10, y: 20 }); // 完整类型检查
  ```

### 📚 文档改进

- 在 `Room` 和 `Client` 类的 JSDoc 中添加详细的泛型使用示例
- 在 `index.ts` 中添加完整的 TypeScript 使用指南
- 所有方法的 `@template` 标签标注了泛型参数

### 🔄 迁移指南

对于使用了显式类型参数的代码，无需任何修改：
```typescript
// ✅ 这些代码无需修改
const room = await client.joinOrCreate<MyState>('game');
room.onMessage<ChatMsg>('chat', handler);
```

对于未指定类型的代码，现在会提示 `unknown` 而非 `any`，建议补充类型：
```typescript
// ⚠️ Before: message 是 any，没有类型检查
room.onMessage('event', (message) => {
  console.log(message.foo); // 不会报错，但不安全
});

// ✅ After: 添加类型获得完整的类型安全
interface EventMessage { foo: string }
room.onMessage<EventMessage>('event', (message) => {
  console.log(message.foo); // 完整的类型检查和智能提示
});
```

## [1.1.0] - 2026-01-05

### ✨ 新特性

- **简化的 API**: `createGateway()` 和 `createWorker()` 现在支持 `port` 快捷参数
- **可选的生命周期方法**: `Room`（原 `GameRoom`）的所有抽象方法现在都提供默认实现，不再强制要求实现
  - `onCreate()` - 可选
  - `onJoin()` - 可选
  - `onLeave()` - 可选
  - `onMessage()` - 可选
  - `onDispose()` - 可选

### 🔧 改进

- **统一端口规范**: 统一使用 27x00 系列端口
  - Gateway WebSocket: `27100` (原 18080)
  - Gateway Admin: `27200` (原 18081)
  - Worker Admin: `27300` (原 18082)
- **完整的类型定义**: 所有发布的包都包含完整的 `.d.ts` 类型定义文件
- **环境变量文档**: 新增完整的环境变量说明，所有变量使用 `GW_` 前缀

### 📚 文档

- 更新 README 添加快速开始指南
- 更新 `.env.example` 添加详细的环境变量说明
- 简化 simple-chat 示例代码

### 🎯 使用示例

**之前 (v1.0.0)**:
```typescript
// Gateway
const gateway = await createGateway({
  ws: { port: 18080 },
  redis: '...'
});

// Room 必须实现所有方法
class MyRoom extends Room {
  abstract async onCreate() { ... }
  abstract async onJoin() { ... }
  abstract async onLeave() { ... }
  abstract async onMessage() { ... }
  abstract async onDispose() { ... }
}
```

**现在 (v1.1.0)**:
```typescript
// Gateway - 更简洁
const gateway = await createGateway({
  port: 27100,  // 快捷参数
  redis: '...'
});

// Room - 只需实现你需要的方法
class MyRoom extends Room {
  async onMessage(client, msgType, payload) {
    // 只实现你需要的方法即可
  }
}
```

---

## [1.0.0] - 2026-01-05

### 🎉 首次发布

- 发布 5 个核心包到 npm
  - `@roomkit/core` - 核心类型和协议
  - `@roomkit/client` - 客户端 SDK
  - `@roomkit/gateway` - Gateway 服务器
  - `@roomkit/worker` - Worker 服务器
  - `@roomkit/state` - 状态同步工具
- 完整的 CI/CD 流程
- 基础文档和示例

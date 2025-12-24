# Blackjack 测试客户端更新

## 🎉 已使用新的 @gw/client SDK

所有测试客户端已更新为使用新的 `@gw/client` SDK，提供更优雅的API和更好的类型安全。

## 📁 文件说明

### 新版本（使用 @gw/client SDK）
- **test-client.ts** - 简单测试客户端
- **play-game.ts** - 完整游戏流程测试
- **multi-player-test.ts** - 多玩家同时游戏测试

### 旧版本（备份）
- **test-client.old.ts** - 旧版本使用原生 WebSocket
- **play-game.old.ts** - 旧版本游戏测试

## 🚀 使用方法

### 1. 启动服务器
```bash
cd /home/ubuntu/gateway-worker-lab/examples/blackjack/backend
pnpm dev
```

### 2. 运行测试客户端

#### 简单测试
```bash
pnpm exec ts-node test-client.ts
```

#### 完整游戏测试
```bash
# 单个玩家
pnpm exec ts-node play-game.ts

# 指定玩家名称
pnpm exec ts-node play-game.ts Alice
```

#### 多玩家测试
```bash
pnpm exec ts-node multi-player-test.ts
```

## 🎯 新SDK的优势

### 旧版本（原生 WebSocket）
```typescript
const ws = new WebSocket('ws://localhost:27100/ws');

ws.on('message', (data) => {
  const msg = JSON.parse(data.toString());
  // 手动处理各种消息...
});

ws.send(JSON.stringify({
  msgId: MessageId.AUTH_REQ,
  payload: { token: 'xxx' }
}));
```

### 新版本（@gw/client SDK）
```typescript
const client = new Client('ws://localhost:27100/ws');

// 简洁的认证
await client.auth('token');

// 优雅的房间管理
const room = await client.joinOrCreate<GameState>('blackjack');

// 类型安全的状态监听
room.onStateChange((state) => {
  // state 是类型安全的
});

// 简单的消息发送
room.send('action', { data: 'value' });
```

## ✨ 主要改进

1. **类型安全** - 完整的 TypeScript 支持
2. **自动重连** - 内置重连机制
3. **状态同步** - 自动处理状态更新
4. **事件驱动** - 优雅的事件监听
5. **房间抽象** - 简化房间管理
6. **错误处理** - 更好的错误处理机制

## 📊 测试功能

### test-client.ts
- 连接和认证
- 加入房间
- 下注
- Hit/Stand 操作

### play-game.ts
- 完整游戏流程
- 状态显示
- 实时游戏进度
- 结果显示

### multi-player-test.ts
- 多玩家同时游戏
- 自动下注策略
- 自动玩牌决策
- 不同策略（保守/激进/随机）

## 🔧 配置

通过环境变量配置：

```bash
# WebSocket URL
export WS_URL=ws://localhost:27100/ws

# 玩家ID
export PLAYER_ID=player_alice

# 认证令牌
export TOKEN=player_test123
```

## 📝 示例输出

```
🔌 Connecting as Alice...
✅ Authenticated! User ID: user_abc123

🎮 Joining Blackjack game...
✅ Joined room: blackjack-room-1

🎉 Successfully joined the game!

============================================================
📊 GAME STATE
============================================================
🎩 Dealer: K♠ (10)
👤 YOU [Alice]: 10♥ 7♦ (17) | Bet: $50 | Balance: $950
============================================================

💰 Bet placed: $50
🃏 Card dealt: 7♦
✋ Action: STAND

🏁 ===== ROUND ENDED =====
📊 RESULTS:
👤 YOU [Alice]: WIN | Won: $100

👋 Leaving game...
✅ Game finished!
```

## 🐛 故障排查

### 连接失败
- 确保 Gateway 和 Worker 正在运行
- 检查 WS_URL 是否正确

### 认证失败
- 确认 TOKEN 格式正确（需要 'player_' 前缀）
- 检查服务器日志

### 房间加入失败
- 确认房间类型 'blackjack' 已注册
- 检查 Worker 是否正常运行

## 📚 更多信息

查看 SDK 文档：
- [Client SDK README](/home/ubuntu/gateway-worker-lab/packages/client/README.md)
- [SDK API 参考](/home/ubuntu/gateway-worker-lab/packages/client/SDK-DESIGN.md)

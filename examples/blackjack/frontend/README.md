# Blackjack 前端

Gateway-Worker 框架的 Blackjack 游戏前端，用于测试和演示游戏功能。

## 功能特性

- 🎮 **完整的 21点游戏** - 包含标准规则和游戏流程
- 🎯 **实时对战** - 基于 WebSocket 的实时游戏体验
- 👥 **多人游戏** - 支持多玩家同时游戏
- 💰 **下注系统** - 完整的筹码和下注机制
- 🎨 **精美界面** - 模拟真实赌桌的游戏体验

## 快速开始

### 安装依赖

```bash
pnpm install
```

### 开发模式启动

```bash
pnpm dev
```

启动后访问：http://localhost:5174

### 生产环境构建

```bash
pnpm build
```

## 游戏规则

### 基本规则

1. **目标**：使手牌点数尽可能接近 21 点，但不能超过
2. **牌值**：
   - A 可以算作 1 点或 11 点
   - K、Q、J 算作 10 点
   - 其他牌按面值计算
3. **游戏流程**：
   - 玩家下注
   - 发牌（玩家2张明牌，庄家1张明牌1张暗牌）
   - 玩家选择要牌或停牌
   - 庄家翻牌并按规则要牌
   - 比较点数，决定胜负

### 特殊情况

- **Blackjack**：前两张牌总和为 21 点
- **爆牌**：牌总和超过 21 点，自动败北
- **平局**：玩家和庄家点数相同

## 技术实现

### WebSocket 通信

游戏使用 Socket.IO 与 Gateway 建立实时连接：

```typescript
import io from 'socket.io-client'

const socket = io('ws://localhost:3000')

// 监听游戏事件
socket.on('game:card-dealt', (data) => {
  // 处理发牌事件
})

// 发送游戏动作
socket.emit('game:hit', { roomId: 'room-123' })
```

### 状态管理

使用 React Query 管理游戏状态和服务端通信：

```typescript
const { data: gameState, mutate: makeMove } = useQuery({
  queryKey: ['game', roomId],
  queryFn: () => fetchGameState(roomId)
})
```

### 组件结构

```
src/
├── components/
│   ├── GameTable/     # 游戏桌面
│   ├── PlayerHand/    # 玩家手牌
│   ├── DealerHand/    # 庄家手牌
│   ├── BettingArea/   # 下注区域
│   └── GameControls/  # 游戏控制按钮
├── hooks/
│   ├── useSocket.ts   # Socket.IO 连接
│   ├── useGameState.ts # 游戏状态管理
│   └── useSound.ts    # 音效控制
├── types/
│   └── game.ts        # 游戏类型定义
└── utils/
    ├── cardUtils.ts   # 牌局工具函数
    └── gameLogic.ts   # 游戏逻辑
```

## 游戏流程

1. **进入房间**
   ```typescript
   socket.emit('room:join', { roomId: 'blackjack-123' })
   ```

2. **下注**
   ```typescript
   socket.emit('game:bet', { amount: 100 })
   ```

3. **游戏动作**
   ```typescript
   // 要牌
   socket.emit('game:hit')
   
   // 停牌
   socket.emit('game:stand')
   
   // 加倍
   socket.emit('game:double')
   
   // 分牌（如果可能）
   socket.emit('game:split')
   ```

4. **监听游戏事件**
   ```typescript
   socket.on('game:state-updated', (gameState) => {
     // 更新游戏界面
   })
   
   socket.on('game:round-end', (result) => {
     // 处理游戏结果
   })
   ```

## 配置选项

### 环境变量

```env
VITE_GATEWAY_URL=ws://localhost:3000
VITE_API_URL=http://localhost:3000
```

### 游戏设置

```typescript
const gameConfig = {
  minBet: 10,        // 最小下注
  maxBet: 1000,      // 最大下注
  enableSound: true,  // 启用音效
  autoPlay: false,   // 自动游戏
  dealerSpeed: 1000, // 庄家发牌速度(ms)
}
```

## 测试说明

### 单人测试

启动后端服务和前端，即可进行单人游戏测试。

### 多人测试

可以开启多个浏览器标签页，模拟多人同时游戏。

### 压力测试

使用提供的测试脚本进行压力测试：

```bash
cd examples/blackjack
node stress-test.ts
```

## 部署说明

### 与后端集成

确保 Gateway 和 Worker 服务正在运行：

```bash
# 启动 Redis
redis-server

# 启动多网关集群
cd examples/blackjack
./start-simple-multi.sh
```

### 独立部署

构建并部署到静态文件服务器：

```bash
pnpm build
# 将 dist 目录内容部署到 nginx 或其他静态服务器
```
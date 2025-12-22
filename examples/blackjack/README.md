# Blackjack Game Example

这是一个使用 Gateway-Worker 框架开发的完整 Blackjack (21点) 游戏示例，包含后端游戏逻辑和前端界面。

## 项目结构

```
blackjack/
├── backend/           # 游戏后端
│   ├── src/
│   │   ├── gateway.ts              # Gateway 服务
│   │   ├── worker.ts               # Worker 服务
│   │   ├── blackjack-room.ts       # 游戏房间逻辑
│   │   ├── cluster-with-dashboard.ts  # 集群启动（含管理后台）
│   │   └── types.ts                # 类型定义
│   ├── start-simple-multi.sh       # 快速启动脚本
│   ├── package.json
│   └── .env.example
└── frontend/          # 游戏前端
    ├── src/
    ├── package.json
    └── vite.config.ts
```

## 快速开始

### 1. 安装依赖

```bash
# 在项目根目录
pnpm install
```

### 2. 配置环境

```bash
cd examples/blackjack/backend
cp .env.example .env
# 根据需要调整配置
```

### 3. 启动方式

#### 方式一：基础启动（不含管理后台）

```bash
cd examples/blackjack/backend
./start-simple-multi.sh
```

#### 方式二：带管理后台启动

```bash
cd examples/blackjack/backend
./start-simple-multi.sh --dashboard
```

#### 方式三：使用 npm 脚本

```bash
cd examples/blackjack/backend

# 启动集群（不含管理后台）
pnpm run dev:cluster

# 启动集群（含管理后台）
pnpm run dev:with-dashboard
```

#### 方式四：生产环境启动

```bash
cd examples/blackjack/backend

# 构建
pnpm build

# 启动（不含管理后台）
pnpm run start:cluster

# 启动（含管理后台）
pnpm run start:with-dashboard
```

## 管理后台功能

当启用管理后台时，可以通过 Web 界面监控和管理游戏集群：

### 访问地址
- 管理后台：http://localhost:5173

### 功能特性
- 🎯 **系统概览** - 实时监控 Gateway、Worker 状态
- 🔧 **Gateway 管理** - 查看连接数、重启/停止网关
- ⚙️ **Worker 管理** - 监控资源使用、管理工作进程
- 🏠 **房间管理** - 查看游戏房间、踢出玩家
- 📊 **性能监控** - 实时图表显示系统指标

### 配置选项

在 `.env` 文件中配置管理后台：

```env
# 启用 Admin API
ADMIN_ENABLED=true

# 启用管理后台 UI
DASHBOARD_ENABLED=true
DASHBOARD_PORT=5173

# 集群配置
GATEWAY_COUNT=2
WORKER_COUNT=1
```

## 游戏前端

游戏前端位于 `frontend/` 目录，提供完整的 Blackjack 游戏界面。

### 启动前端

```bash
cd examples/blackjack/frontend
pnpm install
pnpm dev
```

访问：http://localhost:5174

### 功能特性
- 🎮 完整的 21点 游戏规则
- 🎯 实时多人对战
- 💰 筹码下注系统
- 🎨 精美的游戏界面

## 环境变量说明

### Gateway 配置
```env
GATEWAY_ID=blackjack-gateway-1          # Gateway 唯一标识
GW_GATEWAY_PORT=3000                    # WebSocket 端口
GW_GATEWAY_ADMIN_PORT=27200             # Admin API 端口
```

### Worker 配置
```env
GW_WORKER_ID=blackjack-worker-1         # Worker 唯一标识
WORKER_ADMIN_PORT=18081                 # Admin API 端口
```

### Redis 配置
```env
REDIS_URL=redis://localhost:6379        # Redis 连接字符串
# 或者分开配置：
# GW_REDIS_HOST=localhost
# GW_REDIS_PORT=6379
# GW_REDIS_PASSWORD=
```

### 管理后台配置
```env
ADMIN_ENABLED=true                      # 启用 Admin API
DASHBOARD_ENABLED=false                 # 启用管理后台 UI
DASHBOARD_PORT=5173                     # 管理后台端口
```

## 测试说明

### 运行游戏测试

```bash
cd examples/blackjack/backend

# 单网关测试
npx ts-node single-gateway-test.ts

# 多网关测试
npx ts-node multi-gateway-test.ts

# 压力测试
npx ts-node stress-test.ts
```

### API 测试

```bash
# 检查 Gateway 状态
curl http://localhost:27200/admin/status

# 检查 Worker 状态
curl http://localhost:18081/admin/status
```

## 开发指南

### 集成管理后台到你的项目

1. **在 Gateway 配置中启用**：

```typescript
const gateway = await createGateway({
  // 基础配置...
  
  // 启用 Admin API
  admin: {
    port: 27200,
    enabled: true,
  },
  
  // 配置管理后台（可选）
  dashboard: {
    enabled: process.env.DASHBOARD_ENABLED === 'true',
    port: 5173,
    gateways: [{
      id: 'gateway-1',
      adminUrl: 'http://localhost:27200',
    }],
    workers: [{
      id: 'worker-1', 
      adminUrl: 'http://localhost:18081',
    }]
  }
});
```

2. **在 Worker 配置中启用**：

```typescript
const worker = await createWorker({
  // 基础配置...
  
  // 启用 Admin API
  admin: {
    port: 18081,
    enabled: true,
  },
  
  // 可选：启用管理后台集成
  dashboard: {
    enabled: process.env.DASHBOARD_ENABLED === 'true',
    port: 5173,
  }
});
```

3. **启动管理后台**：

管理后台会自动通过 `packages/admin-dashboard` 提供的界面连接到各个服务的 Admin API。

## 故障排除

### 端口占用
如果遇到端口占用错误：

```bash
# 查看端口占用
lsof -i:3000
lsof -i:5173

# 清理端口
pkill -f "gateway.ts|worker.ts|vite"
```

### 服务状态检查
```bash
# 检查所有相关进程
ps aux | grep -E "gateway.ts|worker.ts|admin-dashboard"

# 检查 PID 文件
cat .gateway*.pid .worker.pid .dashboard.pid
```

### 日志查看
```bash
# 如果启用了日志记录
tail -f /tmp/gateway-*.log
tail -f /tmp/worker-*.log
```

## 更多信息

- [Framework Documentation](../../../docs/)
- [Gateway API Reference](../../../packages/gateway/)
- [Worker API Reference](../../../packages/worker/)
- [Admin Dashboard Guide](../../../packages/admin-dashboard/README.md)
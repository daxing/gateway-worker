# Admin Dashboard

Gateway-Worker 框架的管理后台，提供对网关、工作进程、房间和系统监控的管理界面。

## 架构特点

- ✅ **框架级工具** - 作为框架的一部分，不依赖具体游戏实现
- 🔄 **Redis 驱动** - 直接从 Redis 读取所有 Gateway 和 Worker 信息
- 📡 **Pub/Sub 实时通信** - 使用 Redis Pub/Sub 进行实时状态更新
- 🎯 **零配置** - 无需硬编码服务地址，自动发现所有节点

## 功能特性

- 🎯 **总览面板** - 系统概览和实时状态监控
- 🔧 **Gateway 管理** - 网关节点状态监控和操作
- ⚙️ **Worker 管理** - 工作进程监控、资源使用和负载均衡
- 🏠 **房间管理** - 游戏房间状态和玩家管理
- 📊 **监控面板** - 实时性能指标和图表可视化

## 快速开始

### 安装依赖

```bash
pnpm install
```

### 启动管理后台

管理后台包含两部分：后端服务（读取Redis）和前端界面

**注意：如果 Redis 有密码，必须通过环境变量配置！**

```bash
# 设置 Redis 密码（如果需要）
export GW_REDIS_PASSWORD=GatewayWorkerRedis123

# 同时启动后端和前端
pnpm dev

# 或分别启动
pnpm dev:server  # 后端服务（端口 5173）
pnpm dev:client  # 前端界面（端口 5174）

# 一行命令启动（包含密码配置）
GW_REDIS_PASSWORD=GatewayWorkerRedis123 pnpm dev
```

访问：http://localhost:5174

### 生产环境构建

```bash
pnpm build
```

## 配置说明

### 环境变量

```env
# Redis 配置
GW_REDIS_HOST=localhost
GW_REDIS_PORT=6379
GW_REDIS_PASSWORD=GatewayWorkerRedis123  # ⚠️ 必填：Redis密码

# 服务端口
GW_DASHBOARD_PORT=5173     # 后端API服务端口（默认5173）
```

**重要提示：**
- `GW_REDIS_PASSWORD` 必须与 Gateway/Worker 使用的 Redis 密码一致
- 建议从项目的 `.env` 文件中获取密码配置

## 工作原理

### 数据获取方式

1. **自动服务发现**
   - 所有 Gateway 和 Worker 启动时会自动在 Redis 中注册
   - Dashboard 通过 Redis Keys 模式匹配获取所有服务信息
   - 无需手动配置服务地址列表

2. **实时状态更新**
   - 使用 Redis Pub/Sub 订阅所有 `gw:*` 频道
   - 服务状态变化时自动推送到前端
   - WebSocket 连接实现前端实时更新

3. **操作下发**
   - 管理操作通过 Redis Pub/Sub 发布命令
   - 目标服务订阅命令频道并执行操作
   - 无需直接HTTP调用各个服务

### Redis 数据结构

```
gw:gateway:<id>:info     - Gateway 信息 (Hash)
gw:worker:<id>:info      - Worker 信息 (Hash)
gw:room:<id>             - 房间信息 (Hash)

# Pub/Sub 频道
gw:gateway:<id>:command  - Gateway 命令频道
gw:worker:<id>:command   - Worker 命令频道
gw:room:command          - 房间命令频道
```

## 技术栈

- **React 18** - 用户界面库
- **TypeScript** - 类型安全
- **Ant Design** - UI 组件库
- **Vite** - 构建工具
- **React Query** - 状态管理和数据获取
- **Express** - 后端API服务器
- **ioredis** - Redis 客户端
- **WebSocket** - 实时通信

## 项目结构

```
packages/admin-dashboard/
├── server/            # 后端服务
│   └── index.ts      # Redis 数据读取和 Pub/Sub
├── src/              # 前端应用
│   ├── components/   # 可复用组件
│   ├── pages/        # 页面组件
│   ├── App.tsx       # 主应用
│   └── main.tsx      # 入口点
├── package.json
├── tsconfig.json     # 前端 TS 配置
└── tsconfig.server.json  # 后端 TS 配置
```

## 使用方式

### 独立启动

```bash
cd packages/admin-dashboard
pnpm dev
```

### 与游戏集群一起使用

1. 启动游戏后端（Gateway + Worker）
```bash
cd examples/blackjack/backend
./start-simple-multi.sh
```

2. 启动管理后台
```bash
cd packages/admin-dashboard
pnpm dev
```

3. 访问 http://localhost:5174

管理后台会自动发现并显示所有运行中的 Gateway 和 Worker。

## API 端点

所有端点由后端服务提供（端口 5173）：

### 系统信息
- `GET /api/stats` - 系统统计概览

### Gateway 管理
- `GET /api/admin/gateways` - 获取所有 Gateway
- `POST /api/admin/gateways/:id/restart` - 重启 Gateway
- `POST /api/admin/gateways/:id/stop` - 停止 Gateway

### Worker 管理
- `GET /api/admin/workers` - 获取所有 Worker
- `POST /api/admin/workers/:id/restart` - 重启 Worker
- `POST /api/admin/workers/:id/stop` - 停止 Worker

### 房间管理
- `GET /api/admin/rooms` - 获取所有房间
- `DELETE /api/admin/rooms/:id` - 删除房间

### 监控
- `GET /api/admin/metrics` - 获取监控指标

### WebSocket
- `ws://localhost:5173/ws` - 实时状态推送

## 扩展和定制

### 添加新的监控指标

在 [server/index.ts](server/index.ts) 中添加新的 Redis 查询和 API 端点。

### 自定义前端页面

在 `src/pages/` 目录下创建新组件，并在 `App.tsx` 中添加路由。

### 自定义主题

修改 `src/main.tsx` 中的 Ant Design 主题配置。
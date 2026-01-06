# Simple Test Frontend

Gateway-Worker 框架的简单测试前端界面。

## 功能

- 多客户端管理：支持同时添加多个客户端进行测试
- WebSocket 连接：直接连接 Gateway 服务器
- 认证和加入房间：自动完成认证和房间加入流程
- 实时状态显示：展示房间状态、玩家列表
- 计数器操作：增加/减少计数器测试消息收发
- 消息日志：详细记录所有收发的消息

## 使用方法

### 方式一：直接打开

直接在浏览器中打开 `index.html` 文件即可使用。

### 方式二：使用静态服务器

```bash
# 安装依赖
pnpm install

# 启动服务器
pnpm start
# 或
npx serve -p 3000 .
```

然后访问 http://localhost:3000

## 前置条件

1. 启动 Redis：
```bash
docker run -d --name redis -p 6379:6379 redis:7-alpine redis-server --requirepass GatewayWorkerRedis123
```

2. 启动 Gateway：
```bash
cd packages/gateway && pnpm start:dev
```

3. 启动 Worker：
```bash
cd packages/worker && pnpm start:dev
```

4. 启动测试后端（注册 TestRoom）：
```bash
cd examples/simple-test/backend && pnpm start
```

## 界面说明

- **左侧面板**：连接控制
  - Gateway 地址：默认 `ws://localhost:18080`
  - 用户 ID：留空自动生成
  - 显示名称：留空自动生成
  - 房间 ID：留空自动创建新房间

- **中间面板**：消息日志
  - 蓝色边框：发送的消息
  - 绿色边框：接收的消息
  - 红色边框：错误信息
  - 灰色边框：系统信息

- **右侧面板**：房间状态
  - 计数器值
  - 在线玩家列表
  - 计数器控制按钮

## 测试流程

1. 点击「添加客户端」创建第一个客户端
2. 系统自动完成连接 → 认证 → 加入房间
3. 点击「添加客户端」创建第二个客户端（使用相同房间 ID）
4. 观察两个客户端的状态同步
5. 使用计数器按钮测试状态更新广播

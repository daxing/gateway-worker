# C# Client Example (RoomKit SDK)

演示如何使用 RoomKit 协议结构在纯 .NET 环境中连接到 Gateway。

## 特性

- ✅ 使用 RoomKit 消息类型常量
- ✅ 类型安全的协议消息
- ✅ 完整的认证流程
- ✅ 房间加入演示
- ✅ 心跳保活
- ✅ 游戏消息发送

## 运行

```bash
# 本地运行
dotnet run --project examples/csharp-client

# 或指定 Gateway 地址
GATEWAY_WS=ws://your-server:27100/ws dotnet run --project examples/csharp-client
```

## Docker 运行

```bash
# Build image
docker build -t roomkit-csharp-client:latest examples/csharp-client

# Run container using host network
docker run --rm --network host roomkit-csharp-client:latest
```

## 输出示例

```
Connecting to ws://localhost:27100/ws...
✓ Connected.

[1/3] Authenticating...
→ SENT: gw:auth
← RECV: {"msgType":"gw:auth","payload":{"success":true,"userId":"user-123"}...}
✓ Authenticated as: user-123

[2/3] Joining room...
→ SENT: gw:room:join_or_create
✓ Room joined (demo-room)

[3/3] Sending game messages...
→ SENT: move
  → Sent move: (456, 789)
→ SENT: attack
  → Sent attack
...

✓ Demo completed!
```

## 与 Unity SDK 的关系

此示例使用与 Unity SDK 相同的协议定义（MessageTypes.cs, Protocol.cs），但：
- 不依赖 Unity 引擎
- 使用 .NET 标准库（System.Text.Json）
- 适用于 .NET Core/Framework 应用

完整的 Unity SDK 请查看：[packages/client-csharp](../../packages/client-csharp/)

## 协议说明

### 消息格式
```json
{
  "msgType": "gw:auth",
  "payload": { "token": "your-token" },
  "reqId": "uuid"
}
```

### 系统消息类型
- `gw:auth` - 认证
- `gw:room:create` - 创建房间
- `gw:room:join` - 加入房间
- `gw:room:join_or_create` - 加入或创建
- `gw:room:message` - 房间消息
- `gw:state:full` - 完整状态
- `gw:heartbeat` - 心跳

### 自定义消息
任何不以 `gw:` 开头的消息类型都是自定义游戏消息：
```json
{
  "msgType": "move",
  "payload": { "x": 100, "y": 200 }
}
```

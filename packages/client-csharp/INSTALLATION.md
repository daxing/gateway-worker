# RoomKit Unity C# Client - 安装指南

## 依赖项

RoomKit Unity 客户端需要 WebSocket 支持。推荐使用 [NativeWebSocket](https://github.com/endel/NativeWebSocket)。

### 安装 NativeWebSocket

1. 打开 Unity Package Manager
2. 点击 "+" → "Add package from git URL"
3. 输入：`https://github.com/endel/NativeWebSocket.git#upm`

或者手动编辑 `Packages/manifest.json`：

```json
{
  "dependencies": {
    "com.endel.nativewebsocket": "https://github.com/endel/NativeWebSocket.git#upm"
  }
}
```

### 替代方案

如果 NativeWebSocket 不可用，也可以使用其他 WebSocket 库：

#### WebSocketSharp

1. 下载 [websocket-sharp](https://github.com/sta/websocket-sharp)
2. 将 DLL 放入 `Assets/Plugins/` 目录
3. 修改 `RoomKitClient.cs` 使用 `WebSocketSharp.WebSocket`

#### Unity WebGL

对于 WebGL 平台，可以使用浏览器原生 WebSocket：

```csharp
#if UNITY_WEBGL && !UNITY_EDITOR
// 使用 jslib 桥接浏览器 WebSocket
#else
// 使用 NativeWebSocket
#endif
```

## 安装 RoomKit 客户端

### 方法 1：直接复制文件

将以下文件复制到 Unity 项目：

```
Assets/
├── Scripts/
│   └── RoomKit/
│       ├── RoomKitClient.cs
│       ├── Room.cs
│       ├── Protocol.cs
│       └── MessageTypes.cs
```

### 方法 2：使用 Unity Package

1. 创建 `package.json`：

```json
{
  "name": "com.roomkit.client",
  "version": "1.3.1",
  "displayName": "RoomKit Client",
  "description": "RoomKit multiplayer client for Unity",
  "unity": "2020.3",
  "dependencies": {
    "com.endel.nativewebsocket": "1.1.3"
  }
}
```

2. 在 Package Manager 中添加本地包

## 配置

### 1. 创建 GameManager

创建一个空的 GameObject，添加示例脚本：

```csharp
using RoomKit;
using UnityEngine;

public class GameManager : MonoBehaviour
{
    private RoomKitClient client;
    
    async void Start()
    {
        client = new RoomKitClient("ws://localhost:27100/ws");
        await client.AuthAsync("your-token");
    }
    
    void Update()
    {
        // 重要：必须在 Update 中调用以处理消息
        client?.DispatchMessageQueue();
    }
    
    void OnDestroy()
    {
        client?.Disconnect();
    }
}
```

### 2. 设置服务器 URL

在 Unity Inspector 中配置服务器地址：

- 开发环境：`ws://localhost:27100/ws`
- 生产环境：`wss://your-server.com/ws`

### 3. 处理跨线程 UI 更新

WebSocket 回调在后台线程执行，不能直接更新 UI。使用 `UnityMainThreadDispatcher`：

```csharp
// 安装 UnityMainThreadDispatcher
// https://github.com/PimDeWitte/UnityMainThreadDispatcher

room.OnMessage<ChatMessage>("chat", (msg) =>
{
    UnityMainThreadDispatcher.Instance().Enqueue(() =>
    {
        // 在主线程更新 UI
        chatText.text = msg.Content;
    });
});
```

## 构建设置

### WebGL

WebGL 平台需要特殊处理：

```csharp
void Update()
{
    #if !UNITY_WEBGL || UNITY_EDITOR
    client?.DispatchMessageQueue();
    #endif
}
```

### iOS / Android

确保在 Player Settings 中启用：
- ✅ Internet Access: Required
- ✅ Allow downloads over HTTP: Yes（如果使用 ws://）

### 独立应用

Windows/macOS/Linux 无需特殊配置。

## 常见问题

### 1. WebSocket 连接失败

**问题**：`WebSocket connection failed`

**解决**：
- 检查服务器是否运行
- 检查防火墙设置
- 使用 `wss://` 替代 `ws://`（生产环境）

### 2. JSON 序列化错误

**问题**：`Failed to parse state`

**解决**：
使用 `[Serializable]` 标记类型：

```csharp
[System.Serializable]
public class MyGameState
{
    public int Score;
    public List<Player> Players;
}
```

### 3. 跨线程错误

**问题**：`get_transform can only be called from the main thread`

**解决**：
使用 `UnityMainThreadDispatcher` 或 `Loom`：

```csharp
room.OnStateChange += (state) =>
{
    UnityMainThreadDispatcher.Instance().Enqueue(() =>
    {
        // 安全地更新 Unity 对象
        transform.position = new Vector3(state.X, state.Y, 0);
    });
});
```

### 4. Async/Await 支持

**问题**：Unity 2020 及以下版本不完全支持 async/await

**解决**：
安装 [UniTask](https://github.com/Cysharp/UniTask)：

```csharp
// 使用 UniTask 代替 Task
public async UniTask ConnectAndJoin()
{
    await client.AuthAsync("token");
    var room = await client.JoinAsync<GameState>("room_id");
}
```

## 性能优化

### 1. 消息批处理

```csharp
private List<Action> pendingActions = new List<Action>();

room.OnMessage<Position>("update", (pos) =>
{
    pendingActions.Add(() => UpdatePlayerPosition(pos));
});

void LateUpdate()
{
    foreach (var action in pendingActions)
    {
        action();
    }
    pendingActions.Clear();
}
```

### 2. 状态差异更新

只更新变化的部分：

```csharp
private GameState lastState;

room.OnStateChange += (state) =>
{
    if (lastState == null || state.Score != lastState.Score)
    {
        UpdateScoreUI(state.Score);
    }
    lastState = state;
};
```

### 3. 对象池

避免频繁创建销毁对象：

```csharp
private Queue<GameObject> playerPool = new Queue<GameObject>();

void SpawnPlayer(PlayerData data)
{
    GameObject player = playerPool.Count > 0 
        ? playerPool.Dequeue() 
        : Instantiate(playerPrefab);
    
    // 配置玩家...
}
```

## 调试技巧

### 1. 启用详细日志

```csharp
// 在 RoomKitClient.cs 中添加
#define ROOMKIT_DEBUG

#if ROOMKIT_DEBUG
Debug.Log($"[RoomKit] Sending: {msgType}");
#endif
```

### 2. 监控连接状态

```csharp
client.OnStateChange += (state) =>
{
    switch (state)
    {
        case ConnectionState.Connecting:
            statusText.text = "Connecting...";
            break;
        case ConnectionState.Connected:
            statusText.text = "Connected";
            break;
        case ConnectionState.Authenticated:
            statusText.text = "Ready";
            break;
        case ConnectionState.Disconnected:
            statusText.text = "Disconnected";
            break;
    }
};
```

### 3. 捕获所有消息

```csharp
// 在 Room.cs HandleMessage 中添加日志
Debug.Log($"[Room {Id}] Received: {msgType}");
```

## 下一步

- 查看 [Examples/](./Examples/) 目录的完整示例
- 阅读 [README.md](./README.md) 了解 API 文档
- 访问 [RoomKit 文档](https://github.com/daxing/gateway-worker) 了解服务端开发

## 支持

- GitHub Issues: https://github.com/daxing/gateway-worker/issues
- 文档: https://github.com/daxing/gateway-worker

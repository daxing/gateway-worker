# RoomKit Client for Unity (C#)

适用于 Unity 的 RoomKit 客户端 SDK，提供类似 Colyseus 的 API 接口。

## 特性

- ✅ WebSocket 通信
- ✅ 认证和会话管理
- ✅ 房间创建、加入、重连
- ✅ 状态同步（JSON 和二进制）
- ✅ 自定义消息
- ✅ 自动重连
- ✅ 心跳检测
- ✅ 类型安全的 API

## 安装

将以下文件复制到 Unity 项目的 `Assets/Scripts/RoomKit/` 目录：

- `RoomKitClient.cs` - 主客户端类
- `Room.cs` - 房间类
- `MessageTypes.cs` - 消息类型定义
- `Protocol.cs` - 协议消息结构

## 快速开始

```csharp
using RoomKit;
using UnityEngine;
using System.Threading.Tasks;

public class GameManager : MonoBehaviour
{
    private RoomKitClient client;
    private Room<MyGameState> room;

    async void Start()
    {
        // 创建客户端
        client = new RoomKitClient("ws://localhost:27100/ws");

        // 认证
        await client.AuthAsync("your-auth-token");

        // 加入或创建房间
        room = await client.JoinOrCreateAsync<MyGameState>("game_room", new RoomOptions
        {
            MaxPlayers = 4
        });

        // 监听状态变化
        room.OnStateChange += (state) =>
        {
            Debug.Log($"State updated: {state.Players.Count} players");
        };

        // 监听自定义消息
        room.OnMessage<ChatMessage>("chat", (message) =>
        {
            Debug.Log($"{message.UserId}: {message.Content}");
        });

        // 发送消息
        room.Send("player_action", new { action = "move", x = 10, y = 20 });
    }

    void OnDestroy()
    {
        room?.LeaveAsync();
        client?.Disconnect();
    }
}

// 定义游戏状态
[System.Serializable]
public class MyGameState
{
    public List<PlayerInfo> Players;
    public string Status;
    public int Score;
}

// 定义消息类型
[System.Serializable]
public class ChatMessage
{
    public string UserId;
    public string Content;
    public long Timestamp;
}
```

## API 文档

### RoomKitClient

主客户端类，管理 WebSocket 连接和房间。

#### 构造函数

```csharp
RoomKitClient(string url, ClientOptions options = null)
```

#### 选项

```csharp
public class ClientOptions
{
    public bool AutoReconnect = true;
    public int ReconnectDelay = 1000;
    public int MaxReconnectAttempts = 10;
    public int RequestTimeout = 10000;
    public int HeartbeatInterval = 20000;
}
```

#### 方法

**ConnectAsync()**
连接到服务器

```csharp
await client.ConnectAsync();
```

**AuthAsync(string token)**
认证（自动连接）

```csharp
await client.AuthAsync("your-token");
```

**CreateAsync<T>(string roomName, RoomOptions options)**
创建房间

```csharp
var room = await client.CreateAsync<GameState>("poker", new RoomOptions
{
    MaxPlayers = 6
});
```

**JoinAsync<T>(string roomId, RoomOptions options)**
加入房间

```csharp
var room = await client.JoinAsync<GameState>("room_123");
```

**JoinOrCreateAsync<T>(string roomName, RoomOptions options)**
加入或创建房间

```csharp
var room = await client.JoinOrCreateAsync<GameState>("game_room");
```

**GetAvailableRoomsAsync(string roomName)**
获取可用房间列表

```csharp
var rooms = await client.GetAvailableRoomsAsync("poker");
foreach (var room in rooms)
{
    Debug.Log($"Room: {room.RoomId}, Players: {room.Clients}/{room.MaxClients}");
}
```

**Reconnect()**
手动重连

```csharp
await client.Reconnect();
```

**Disconnect()**
断开连接

```csharp
client.Disconnect();
```

#### 属性

```csharp
ConnectionState State { get; }  // disconnected, connecting, connected, authenticated
string UserId { get; }
bool IsConnected { get; }
bool IsAuthenticated { get; }
```

#### 事件

```csharp
event Action<ConnectionState> OnStateChange;
```

### Room<T>

房间类，处理房间相关操作。

#### 属性

```csharp
string Id { get; }
string SessionId { get; }
string Name { get; }
T State { get; }
```

#### 方法

**Send(string type, object payload)**
发送消息到服务器

```csharp
room.Send("chat", new ChatMessage
{
    Content = "Hello!"
});
```

**LeaveAsync()**
离开房间

```csharp
await room.LeaveAsync();
```

#### 事件

**OnStateChange**
状态变化事件

```csharp
room.OnStateChange += (state) =>
{
    Debug.Log($"State: {state}");
};
```

**OnJoin**
加入房间事件

```csharp
room.OnJoin += () =>
{
    Debug.Log("Joined room");
};
```

**OnLeave**
离开房间事件

```csharp
room.OnLeave += (code) =>
{
    Debug.Log($"Left room: {code}");
};
```

**OnError**
错误事件

```csharp
room.OnError += (code, message) =>
{
    Debug.LogError($"Error {code}: {message}");
};
```

**OnMessage<T>(string type, Action<T> callback)**
监听自定义消息

```csharp
room.OnMessage<PlayerAction>("player_action", (action) =>
{
    Debug.Log($"Player {action.PlayerId} moved to ({action.X}, {action.Y})");
});
```

## 消息类型

框架内置消息类型（以 `gw:` 为前缀）：

```csharp
public static class MessageType
{
    public const string AUTH = "gw:auth";
    public const string ROOM_CREATE = "gw:room:create";
    public const string ROOM_JOIN = "gw:room:join";
    public const string ROOM_JOIN_OR_CREATE = "gw:room:join_or_create";
    public const string ROOM_LEAVE = "gw:room:leave";
    public const string ROOM_LIST = "gw:room:list";
    public const string ROOM_MESSAGE = "gw:room:message";
    public const string STATE_FULL = "gw:state:full";
    public const string STATE_PATCH = "gw:state:patch";
    public const string HEARTBEAT = "gw:heartbeat";
}
```

自定义消息使用自己的字符串标识符（不要使用 `gw:` 前缀）。

## 状态同步

### JSON 状态（默认）

```csharp
// 服务端自动序列化为 JSON
public class GameState
{
    public int Score { get; set; }
    public List<Player> Players { get; set; }
}

// 客户端自动反序列化
room.OnStateChange += (state) =>
{
    Debug.Log($"Score: {state.Score}");
};
```

### 二进制状态（@roomkit/state）

如果服务端使用 `@roomkit/state` 库：

```csharp
room.OnBinaryState += (data) =>
{
    // 使用自定义解码器
    var state = GameState.Decode(data.Data);
    // 手动更新房间状态
    // room.SetState(state);
};
```

## 错误处理

```csharp
try
{
    var room = await client.JoinAsync<GameState>("room_123");
}
catch (System.Exception ex)
{
    Debug.LogError($"Failed to join room: {ex.Message}");
}

// 或使用事件
room.OnError += (code, message) =>
{
    Debug.LogError($"Room error {code}: {message}");
};
```

## 重连机制

客户端支持自动重连：

```csharp
var client = new RoomKitClient("ws://localhost:27100/ws", new ClientOptions
{
    AutoReconnect = true,
    ReconnectDelay = 1000,        // 1秒后重连
    MaxReconnectAttempts = 10     // 最多尝试10次
});

// 监听连接状态
client.OnStateChange += (state) =>
{
    Debug.Log($"Connection state: {state}");
};
```

## 完整示例

查看 `Examples/` 目录下的完整示例：

- `SimpleChat.cs` - 简单聊天室
- `TicTacToe.cs` - 井字棋游戏
- `MultiRoom.cs` - 多房间管理

## 注意事项

1. **Unity 主线程**：所有回调在后台线程执行，需要通过 `UnityMainThreadDispatcher` 或类似机制更新 UI
2. **JSON 序列化**：使用 Unity 的 `JsonUtility` 或 `Newtonsoft.Json`
3. **WebSocket 库**：需要添加 WebSocket 库支持（推荐 `NativeWebSocket` 或 `WebSocketSharp`）
4. **异步编程**：需要 Unity 2021+ 或使用 `UniTask` 库

## 许可证

MIT License

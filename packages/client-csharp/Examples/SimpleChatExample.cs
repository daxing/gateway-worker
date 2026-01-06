using RoomKit;
using UnityEngine;
using System.Collections.Generic;

/// <summary>
/// 简单聊天室示例
/// 演示基本的连接、房间加入和消息发送
/// </summary>
public class SimpleChatExample : MonoBehaviour
{
    [Header("Connection Settings")]
    [SerializeField] private string serverUrl = "ws://localhost:27100/ws";
    [SerializeField] private string authToken = "test-token";
    
    [Header("Room Settings")]
    [SerializeField] private string roomName = "chat_room";
    
    private RoomKitClient client;
    private Room<ChatRoomState> room;
    
    // ============ Unity 生命周期 ============
    
    async void Start()
    {
        try
        {
            // 1. 创建客户端
            client = new RoomKitClient(serverUrl, new ClientOptions
            {
                AutoReconnect = true,
                ReconnectDelay = 1000,
                MaxReconnectAttempts = 5
            });
            
            // 监听连接状态变化
            client.OnStateChange += OnConnectionStateChanged;
            
            // 2. 认证
            Debug.Log("Authenticating...");
            await client.AuthAsync(authToken);
            Debug.Log($"Authenticated as: {client.UserId}");
            
            // 3. 加入或创建房间
            Debug.Log($"Joining room: {roomName}");
            room = await client.JoinOrCreateAsync<ChatRoomState>(roomName, new RoomOptions
            {
                MaxPlayers = 10
            });
            Debug.Log($"Joined room: {room.Id}");
            
            // 4. 设置事件监听
            SetupRoomListeners();
            
            // 5. 发送加入消息
            room.Send("join", new JoinMessage
            {
                Username = $"Player_{Random.Range(1000, 9999)}"
            });
        }
        catch (System.Exception ex)
        {
            Debug.LogError($"Failed to connect: {ex.Message}");
        }
    }
    
    void Update()
    {
        // 处理 WebSocket 消息队列（NativeWebSocket 需要）
        client?.DispatchMessageQueue();
        
        // 测试发送消息（按空格键）
        if (Input.GetKeyDown(KeyCode.Space) && room != null)
        {
            SendChatMessage("Hello from Unity!");
        }
    }
    
    void OnDestroy()
    {
        room?.LeaveAsync();
        client?.Disconnect();
    }
    
    // ============ 事件处理 ============
    
    private void SetupRoomListeners()
    {
        // 监听状态变化
        room.OnStateChange += (state) =>
        {
            Debug.Log($"[State] Players: {state.Players.Count}, Messages: {state.Messages.Count}");
            
            foreach (var player in state.Players)
            {
                Debug.Log($"  - {player.Username} (ID: {player.UserId})");
            }
        };
        
        // 监听加入事件
        room.OnJoin += () =>
        {
            Debug.Log("[Room] Successfully joined");
        };
        
        // 监听离开事件
        room.OnLeave += (code) =>
        {
            Debug.Log($"[Room] Left room with code: {code}");
        };
        
        // 监听错误
        room.OnError += (code, message) =>
        {
            Debug.LogError($"[Room] Error {code}: {message}");
        };
        
        // 监听聊天消息
        room.OnMessage<ChatMessageData>("chat", (msg) =>
        {
            Debug.Log($"[Chat] {msg.Username}: {msg.Content}");
        });
        
        // 监听玩家加入
        room.OnMessage<PlayerJoinedData>("player_joined", (data) =>
        {
            Debug.Log($"[System] {data.Username} joined the room");
        });
        
        // 监听玩家离开
        room.OnMessage<PlayerLeftData>("player_left", (data) =>
        {
            Debug.Log($"[System] {data.Username} left the room");
        });
    }
    
    private void OnConnectionStateChanged(ConnectionState state)
    {
        Debug.Log($"[Connection] State changed to: {state}");
    }
    
    // ============ 消息发送 ============
    
    private void SendChatMessage(string content)
    {
        if (room == null)
        {
            Debug.LogWarning("Not in a room");
            return;
        }
        
        room.Send("chat", new SendChatMessage
        {
            Content = content
        });
        
        Debug.Log($"[Sent] {content}");
    }
}

// ============ 数据结构 ============

/// <summary>
/// 聊天室状态
/// </summary>
[System.Serializable]
public class ChatRoomState
{
    public List<PlayerInfo> Players = new List<PlayerInfo>();
    public List<ChatMessage> Messages = new List<ChatMessage>();
    public long CreatedAt;
}

/// <summary>
/// 玩家信息
/// </summary>
[System.Serializable]
public class PlayerInfo
{
    public string UserId;
    public string Username;
    public long JoinedAt;
}

/// <summary>
/// 聊天消息
/// </summary>
[System.Serializable]
public class ChatMessage
{
    public string Id;
    public string UserId;
    public string Username;
    public string Content;
    public long Timestamp;
}

/// <summary>
/// 加入消息
/// </summary>
[System.Serializable]
public class JoinMessage
{
    public string Username;
}

/// <summary>
/// 发送聊天消息
/// </summary>
[System.Serializable]
public class SendChatMessage
{
    public string Content;
}

/// <summary>
/// 聊天消息数据（接收）
/// </summary>
[System.Serializable]
public class ChatMessageData
{
    public string UserId;
    public string Username;
    public string Content;
    public long Timestamp;
}

/// <summary>
/// 玩家加入数据
/// </summary>
[System.Serializable]
public class PlayerJoinedData
{
    public string UserId;
    public string Username;
}

/// <summary>
/// 玩家离开数据
/// </summary>
[System.Serializable]
public class PlayerLeftData
{
    public string UserId;
    public string Username;
}

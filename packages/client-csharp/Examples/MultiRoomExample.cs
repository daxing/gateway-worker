using RoomKit;
using UnityEngine;
using System.Collections.Generic;

/// <summary>
/// 多房间管理示例
/// 演示如何同时管理多个房间
/// </summary>
public class MultiRoomExample : MonoBehaviour
{
    [Header("Connection Settings")]
    [SerializeField] private string serverUrl = "ws://localhost:27100/ws";
    [SerializeField] private string authToken = "test-token";
    
    private RoomKitClient client;
    private Dictionary<string, Room<GameRoomState>> rooms = new Dictionary<string, Room<GameRoomState>>();
    
    async void Start()
    {
        try
        {
            // 创建客户端并认证
            client = new RoomKitClient(serverUrl);
            await client.AuthAsync(authToken);
            Debug.Log($"✓ Authenticated as: {client.UserId}");
            
            // 获取可用房间列表
            await ListAvailableRooms();
            
            // 创建多个房间
            await CreateMultipleRooms();
            
            // 演示房间切换
            DemonstratRoomSwitching();
        }
        catch (System.Exception ex)
        {
            Debug.LogError($"✗ Error: {ex.Message}");
        }
    }
    
    void Update()
    {
        client?.DispatchMessageQueue();
        
        // 按键测试
        if (Input.GetKeyDown(KeyCode.L))
        {
            _ = ListAvailableRooms();
        }
        
        if (Input.GetKeyDown(KeyCode.C))
        {
            _ = CreateNewRoom();
        }
        
        if (Input.GetKeyDown(KeyCode.Alpha1))
        {
            SendMessageToRoom(0, "Hello from Room 1!");
        }
        
        if (Input.GetKeyDown(KeyCode.Alpha2))
        {
            SendMessageToRoom(1, "Hello from Room 2!");
        }
    }
    
    void OnDestroy()
    {
        foreach (var room in rooms.Values)
        {
            room.LeaveAsync();
        }
        client?.Disconnect();
    }
    
    // ============ 房间管理 ============
    
    private async System.Threading.Tasks.Task ListAvailableRooms()
    {
        Debug.Log("\n========== Available Rooms ==========");
        
        var availableRooms = await client.GetAvailableRoomsAsync("game_room");
        
        if (availableRooms.Length == 0)
        {
            Debug.Log("No rooms available");
        }
        else
        {
            foreach (var room in availableRooms)
            {
                Debug.Log($"Room: {room.roomId}");
                Debug.Log($"  Name: {room.name}");
                Debug.Log($"  Players: {room.clients}/{room.maxClients}");
            }
        }
    }
    
    private async System.Threading.Tasks.Task CreateMultipleRooms()
    {
        Debug.Log("\n========== Creating Multiple Rooms ==========");
        
        // 创建3个房间
        for (int i = 1; i <= 3; i++)
        {
            try
            {
                var room = await client.JoinOrCreateAsync<GameRoomState>("game_room", new RoomOptions
                {
                    MaxPlayers = 4
                });
                
                rooms[room.Id] = room;
                SetupRoomListeners(room, i);
                
                Debug.Log($"✓ Created/Joined Room {i}: {room.Id}");
            }
            catch (System.Exception ex)
            {
                Debug.LogError($"✗ Failed to create room {i}: {ex.Message}");
            }
        }
        
        Debug.Log($"Total rooms: {rooms.Count}");
    }
    
    private async System.Threading.Tasks.Task CreateNewRoom()
    {
        try
        {
            var room = await client.CreateAsync<GameRoomState>("game_room", new RoomOptions
            {
                MaxPlayers = 4
            });
            
            rooms[room.Id] = room;
            SetupRoomListeners(room, rooms.Count);
            
            Debug.Log($"✓ New room created: {room.Id}");
        }
        catch (System.Exception ex)
        {
            Debug.LogError($"✗ Failed to create room: {ex.Message}");
        }
    }
    
    private void SetupRoomListeners(Room<GameRoomState> room, int roomIndex)
    {
        // 状态变化
        room.OnStateChange += (state) =>
        {
            Debug.Log($"[Room {roomIndex}] State updated - Players: {state.Players.Count}");
        };
        
        // 收到消息
        room.OnMessage<ChatData>("chat", (msg) =>
        {
            Debug.Log($"[Room {roomIndex}] {msg.UserId}: {msg.Content}");
        });
        
        // 离开房间
        room.OnLeave += (code) =>
        {
            Debug.Log($"[Room {roomIndex}] Left with code: {code}");
            rooms.Remove(room.Id);
        };
    }
    
    private void DemonstratRoomSwitching()
    {
        Debug.Log("\n========== Room Switching ==========");
        Debug.Log("Press 1-3 to send message to Room 1-3");
        Debug.Log("Press L to list available rooms");
        Debug.Log("Press C to create a new room");
    }
    
    private void SendMessageToRoom(int roomIndex, string content)
    {
        if (roomIndex >= rooms.Count)
        {
            Debug.LogWarning($"Room {roomIndex + 1} does not exist");
            return;
        }
        
        var roomList = new List<Room<GameRoomState>>(rooms.Values);
        var room = roomList[roomIndex];
        
        room.Send("chat", new ChatData
        {
            Content = content
        });
        
        Debug.Log($"[Sent to Room {roomIndex + 1}] {content}");
    }
    
    // ============ 离开所有房间 ============
    
    private async System.Threading.Tasks.Task LeaveAllRooms()
    {
        Debug.Log("\n========== Leaving All Rooms ==========");
        
        var tasks = new List<System.Threading.Tasks.Task>();
        foreach (var room in rooms.Values)
        {
            tasks.Add(room.LeaveAsync());
        }
        
        await System.Threading.Tasks.Task.WhenAll(tasks);
        rooms.Clear();
        
        Debug.Log("✓ Left all rooms");
    }
}

// ============ 数据结构 ============

[System.Serializable]
public class GameRoomState
{
    public List<RoomPlayer> Players = new List<RoomPlayer>();
    public string Status;
    public int Score;
}

[System.Serializable]
public class RoomPlayer
{
    public string UserId;
    public string Username;
    public int Score;
}

[System.Serializable]
public class ChatData
{
    public string UserId;
    public string Content;
}

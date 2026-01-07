using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using UnityEngine;
using NativeWebSocket; // 需要安装 NativeWebSocket 包

namespace RoomKit
{
    /// <summary>
    /// RoomKit 客户端 - 管理 WebSocket 连接和房间
    /// 类似 Colyseus 的 Client API
    /// </summary>
    public class RoomKitClient
    {
        // ============ 公开属性 ============
        
        /// <summary>当前连接状态</summary>
        public ConnectionState State { get; private set; }
        
        /// <summary>用户ID</summary>
        public string UserId { get; private set; }
        
        /// <summary>是否已连接</summary>
        public bool IsConnected => State != ConnectionState.Disconnected && State != ConnectionState.Connecting;
        
        /// <summary>是否已认证</summary>
        public bool IsAuthenticated => State == ConnectionState.Authenticated;
        
        // ============ 事件 ============
        
        /// <summary>连接状态变化事件</summary>
        public event Action<ConnectionState> OnStateChange;
        
        // ============ 私有字段 ============
        
        private readonly string url;
        private readonly ClientOptions options;
        private WebSocket ws;
        private int reqCounter;
        private int reconnectAttempts;
        private string sessionToken;
        
        private readonly Dictionary<string, TaskCompletionSource<string>> pendingRequests;
        private readonly Dictionary<string, object> rooms; // roomId -> Room
        
        private System.Threading.CancellationTokenSource heartbeatCts;
        
        // ============ 构造函数 ============
        
        /// <summary>
        /// 创建 RoomKit 客户端
        /// </summary>
        /// <param name="url">WebSocket 服务器地址，例如 ws://localhost:27100/ws</param>
        /// <param name="options">客户端选项</param>
        public RoomKitClient(string url, ClientOptions options = null)
        {
            this.url = url;
            this.options = options ?? new ClientOptions();
            this.pendingRequests = new Dictionary<string, TaskCompletionSource<string>>();
            this.rooms = new Dictionary<string, object>();
            this.State = ConnectionState.Disconnected;
        }
        
        // ============ 连接管理 ============
        
        /// <summary>
        /// 连接到服务器
        /// </summary>
        public async Task ConnectAsync()
        {
            if (ws != null)
            {
                Disconnect();
            }
            
            SetState(ConnectionState.Connecting);
            
            ws = new WebSocket(url);
            
            ws.OnOpen += () =>
            {
                reconnectAttempts = 0;
                SetState(ConnectionState.Connected);
                StartHeartbeat();
            };
            
            ws.OnClose += (e) =>
            {
                HandleDisconnect(e);
            };
            
            ws.OnError += (e) =>
            {
                Debug.LogError($"WebSocket error: {e}");
            };
            
            ws.OnMessage += (bytes) =>
            {
                var message = System.Text.Encoding.UTF8.GetString(bytes);
                HandleMessage(message);
            };
            
            await ws.Connect();
        }
        
        /// <summary>
        /// 认证（自动连接）
        /// </summary>
        /// <param name="token">认证令牌</param>
        public async Task AuthAsync(string token)
        {
            if (State == ConnectionState.Disconnected)
            {
                await ConnectAsync();
            }
            
            var response = await RequestAsync<AuthResponse>(MessageType.AUTH, new { token });
            
            if (response.success && !string.IsNullOrEmpty(response.userId))
            {
                UserId = response.userId;
                sessionToken = response.sessionToken;
                SetState(ConnectionState.Authenticated);
            }
            else
            {
                throw new Exception(response.error ?? "Authentication failed");
            }
        }
        
        /// <summary>
        /// 断开连接
        /// </summary>
        public void Disconnect()
        {
            StopHeartbeat();
            
            if (ws != null)
            {
                ws.Close();
                ws = null;
            }
            
            ClearPendingRequests();
            SetState(ConnectionState.Disconnected);
            
            // 通知所有房间断开连接
            foreach (var roomObj in rooms.Values)
            {
                var room = roomObj as dynamic;
                room?.HandleLeave(1000);
            }
            rooms.Clear();
        }
        
        /// <summary>
        /// 手动重连
        /// </summary>
        public async Task ReconnectAsync()
        {
            if (reconnectAttempts >= options.MaxReconnectAttempts)
            {
                Debug.LogError("Max reconnect attempts reached");
                return;
            }
            
            reconnectAttempts++;
            
            await Task.Delay(options.ReconnectDelay);
            
            try
            {
                await ConnectAsync();
                
                // 如果有 sessionToken，重新认证
                if (!string.IsNullOrEmpty(sessionToken))
                {
                    // TODO: 实现使用 sessionToken 重新认证
                }
            }
            catch (Exception ex)
            {
                Debug.LogError($"Reconnect failed: {ex.Message}");
                
                if (options.AutoReconnect && reconnectAttempts < options.MaxReconnectAttempts)
                {
                    await ReconnectAsync();
                }
            }
        }
        
        // ============ 房间操作 ============
        
        /// <summary>
        /// 创建房间
        /// </summary>
        /// <typeparam name="TState">房间状态类型</typeparam>
        /// <param name="roomName">房间名称（游戏类型）</param>
        /// <param name="options">房间选项</param>
        public async Task<Room<TState>> CreateAsync<TState>(string roomName, RoomOptions options = null) where TState : class
        {
            if (!IsAuthenticated)
            {
                throw new Exception("Not authenticated");
            }
            
            options = options ?? new RoomOptions();
            var roomId = options.RoomId ?? GenerateRoomId();
            
            // 先创建 Room 对象并注册
            var room = new Room<TState>(this, roomId, roomName, UserId);
            rooms[roomId] = room;
            
            try
            {
                var payload = new Dictionary<string, object>
                {
                    ["roomId"] = roomId,
                    ["gameType"] = roomName
                };
                
                // 添加自定义选项
                if (options.MaxPlayers.HasValue)
                {
                    payload["maxPlayers"] = options.MaxPlayers.Value;
                }
                
                foreach (var kvp in options.Metadata)
                {
                    payload[kvp.Key] = kvp.Value;
                }
                
                var response = await RequestAsync<CreateRoomResponse>(MessageType.ROOM_CREATE, payload);
                
                if (!response.success)
                {
                    rooms.Remove(roomId);
                    throw new Exception(response.error ?? "Failed to create room");
                }
                
                room.MarkAsJoined();
                return room;
            }
            catch
            {
                rooms.Remove(roomId);
                throw;
            }
        }
        
        /// <summary>
        /// 加入房间
        /// </summary>
        /// <typeparam name="TState">房间状态类型</typeparam>
        /// <param name="roomId">房间ID</param>
        /// <param name="options">房间选项</param>
        public async Task<Room<TState>> JoinAsync<TState>(string roomId, RoomOptions options = null) where TState : class
        {
            if (!IsAuthenticated)
            {
                throw new Exception("Not authenticated");
            }
            
            options = options ?? new RoomOptions();
            
            var room = new Room<TState>(this, roomId, "", UserId);
            rooms[roomId] = room;
            
            try
            {
                var payload = new Dictionary<string, object>
                {
                    ["roomId"] = roomId
                };
                
                foreach (var kvp in options.Metadata)
                {
                    payload[kvp.Key] = kvp.Value;
                }
                
                var response = await RequestAsync<JoinRoomResponse>(MessageType.ROOM_JOIN, payload);
                
                if (!response.success)
                {
                    rooms.Remove(roomId);
                    throw new Exception(response.error ?? "Failed to join room");
                }
                
                room.MarkAsJoined();
                return room;
            }
            catch
            {
                rooms.Remove(roomId);
                throw;
            }
        }
        
        /// <summary>
        /// 加入或创建房间
        /// </summary>
        /// <typeparam name="TState">房间状态类型</typeparam>
        /// <param name="roomName">房间名称（游戏类型）</param>
        /// <param name="options">房间选项</param>
        public async Task<Room<TState>> JoinOrCreateAsync<TState>(string roomName, RoomOptions options = null) where TState : class
        {
            if (!IsAuthenticated)
            {
                throw new Exception("Not authenticated");
            }
            
            options = options ?? new RoomOptions();
            var roomId = options.RoomId ?? GenerateRoomId();
            
            var room = new Room<TState>(this, roomId, roomName, UserId);
            rooms[roomId] = room;
            
            try
            {
                var payload = new Dictionary<string, object>
                {
                    ["roomId"] = roomId,
                    ["gameType"] = roomName
                };
                
                if (options.MaxPlayers.HasValue)
                {
                    payload["maxPlayers"] = options.MaxPlayers.Value;
                }
                
                foreach (var kvp in options.Metadata)
                {
                    payload[kvp.Key] = kvp.Value;
                }
                
                var response = await RequestAsync<JoinOrCreateResponse>(MessageType.ROOM_JOIN_OR_CREATE, payload);
                
                if (!response.success)
                {
                    rooms.Remove(roomId);
                    throw new Exception(response.error ?? "Failed to join or create room");
                }
                
                room.MarkAsJoined();
                return room;
            }
            catch
            {
                rooms.Remove(roomId);
                throw;
            }
        }
        
        /// <summary>
        /// 获取可用房间列表
        /// </summary>
        /// <param name="roomName">房间名称（游戏类型）</param>
        public async Task<AvailableRoom[]> GetAvailableRoomsAsync(string roomName = null)
        {
            var payload = new Dictionary<string, object>();
            if (!string.IsNullOrEmpty(roomName))
            {
                payload["roomName"] = roomName;
            }
            
            var response = await RequestAsync<RoomListResponse>(MessageType.ROOM_LIST, payload);
            return response.rooms ?? new AvailableRoom[0];
        }
        
        /// <summary>
        /// 离开房间
        /// </summary>
        internal async Task LeaveRoomAsync(string roomId)
        {
            if (rooms.TryGetValue(roomId, out var roomObj))
            {
                await RequestAsync<object>(MessageType.ROOM_LEAVE, new { roomId });
                
                var room = roomObj as dynamic;
                room?.HandleLeave(1000);
                rooms.Remove(roomId);
            }
        }
        
        /// <summary>
        /// 发送房间消息（内部使用）
        /// </summary>
        internal void SendRoomMessage(string roomId, string type, object payload)
        {
            Send(new WsMessage
            {
                msgType = MessageType.ROOM_MESSAGE,
                roomId = roomId,
                payload = new Dictionary<string, object>
                {
                    ["type"] = type,
                    ["data"] = payload
                }
            });
        }
        
        // ============ 消息处理 ============
        
        private void HandleMessage(string data)
        {
            try
            {
                var message = JsonUtility.FromJson<WsMessage>(data);
                
                // 响应消息
                if (!string.IsNullOrEmpty(message.reqId))
                {
                    if (pendingRequests.TryGetValue(message.reqId, out var tcs))
                    {
                        pendingRequests.Remove(message.reqId);
                        var payloadJson = JsonUtility.ToJson(message.payload);
                        tcs.SetResult(payloadJson);
                    }
                    return;
                }
                
                // 房间消息
                if (!string.IsNullOrEmpty(message.roomId) && rooms.TryGetValue(message.roomId, out var roomObj))
                {
                    var room = roomObj as dynamic;
                    room?.HandleMessage(message.msgType, message.payload);
                    return;
                }
                
                // 其他系统消息
                HandleSystemMessage(message.msgType, message.payload);
            }
            catch (Exception ex)
            {
                Debug.LogError($"Failed to handle message: {ex.Message}");
            }
        }
        
        private void HandleSystemMessage(string msgType, object payload)
        {
            switch (msgType)
            {
                case MessageType.ERROR:
                    var error = ConvertObject<ErrorResponse>(payload);
                    Debug.LogError($"Server error {error.code}: {error.message}");
                    break;
                    
                case MessageType.HEARTBEAT:
                    // 心跳响应，忽略
                    break;
                    
                case MessageType.SERVER_RECONNECT:
                    _ = HandleServerReconnectAsync(payload);
                    break;
                    
                default:
                    Debug.LogWarning($"Unhandled system message: {msgType}");
                    break;
            }
        }
        
        private void HandleDisconnect(WebSocketCloseCode code)
        {
            Debug.Log($"WebSocket closed: {code}");
            
            StopHeartbeat();
            ClearPendingRequests();
            SetState(ConnectionState.Disconnected);
            
            // 通知所有房间
            foreach (var roomObj in rooms.Values)
            {
                var room = roomObj as dynamic;
                room?.HandleLeave((int)code);
            }
            
            // 自动重连
            if (options.AutoReconnect && reconnectAttempts < options.MaxReconnectAttempts)
            {
                _ = ReconnectAsync(); // 不等待
            }
        }
        
        // ============ 请求/响应 ============
        
        private async Task<TResponse> RequestAsync<TResponse>(string msgType, object payload)
        {
            var reqId = GenerateRequestId();
            var tcs = new TaskCompletionSource<string>();
            
            pendingRequests[reqId] = tcs;
            
            Send(new WsMessage
            {
                msgType = msgType,
                payload = payload,
                reqId = reqId
            });
            
            // 超时处理
            var timeoutTask = Task.Delay(options.RequestTimeout);
            var completedTask = await Task.WhenAny(tcs.Task, timeoutTask);
            
            if (completedTask == timeoutTask)
            {
                pendingRequests.Remove(reqId);
                throw new TimeoutException($"Request timeout: {msgType}");
            }
            
            var responseJson = await tcs.Task;
            return JsonUtility.FromJson<TResponse>(responseJson);
        }
        
        private void Send(WsMessage message)
        {
            if (ws == null || ws.State != WebSocketState.Open)
            {
                throw new Exception("WebSocket is not connected");
            }
            
            var json = JsonUtility.ToJson(message);
            var bytes = System.Text.Encoding.UTF8.GetBytes(json);
            ws.Send(bytes);
        }
        
        // ============ 心跳 ============
        
        private async void StartHeartbeat()
        {
            heartbeatCts = new System.Threading.CancellationTokenSource();
            
            while (!heartbeatCts.Token.IsCancellationRequested)
            {
                try
                {
                    await Task.Delay(options.HeartbeatInterval, heartbeatCts.Token);
                    
                    if (ws != null && ws.State == WebSocketState.Open)
                    {
                        Send(new WsMessage
                        {
                            msgType = MessageType.HEARTBEAT,
                            payload = new { timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }
                        });
                    }
                }
                catch (TaskCanceledException)
                {
                    break;
                }
                catch (Exception ex)
                {
                    Debug.LogError($"Heartbeat error: {ex.Message}");
                }
            }
        }
        
        private void StopHeartbeat()
        {
            heartbeatCts?.Cancel();
            heartbeatCts = null;
        }
        
        // ============ 服务器重连处理 ============
        
        /// <summary>
        /// 处理服务器要求重连的消息（用于热更新）
        /// </summary>
        private async Task HandleServerReconnectAsync(object payload)
        {
            try
            {
                var data = ConvertObject<ServerReconnectData>(payload);
                var gracePeriod = data.gracePeriod > 0 ? data.gracePeriod : 3000;
                
                Debug.Log($"Server requested reconnect. Reason: {data.reason}, Grace period: {gracePeriod}ms");
                
                // 保存当前房间列表
                var activeRooms = new List<string>(rooms.Keys);
                
                // 等待宽限期
                await Task.Delay(gracePeriod);
                
                // 断开连接
                Disconnect();
                
                // 等待一小段时间让服务器准备好
                await Task.Delay(1000);
                
                // 重新连接
                await ConnectAsync();
                
                // 如果有 sessionToken，重新认证
                if (!string.IsNullOrEmpty(sessionToken))
                {
                    try
                    {
                        var response = await RequestAsync<AuthResponse>(MessageType.AUTH, new
                        {
                            sessionToken
                        });
                        
                        if (response.success)
                        {
                            UserId = response.userId;
                            SetState(ConnectionState.Authenticated);
                            Debug.Log("Reconnected and re-authenticated successfully");
                            
                            // 尝试重新加入房间
                            foreach (var roomId in activeRooms)
                            {
                                await RejoinRoomAsync(roomId);
                            }
                        }
                    }
                    catch (Exception ex)
                    {
                        Debug.LogError($"Failed to re-authenticate: {ex.Message}");
                    }
                }
            }
            catch (Exception ex)
            {
                Debug.LogError($"Failed to handle server reconnect: {ex.Message}");
            }
        }
        
        /// <summary>
        /// 重新加入房间
        /// </summary>
        private async Task RejoinRoomAsync(string roomId)
        {
            try
            {
                if (!rooms.TryGetValue(roomId, out var roomObj))
                {
                    return;
                }
                
                // 向服务器请求重新加入
                var response = await RequestAsync<object>(MessageType.RECONNECT_ROOM, new
                {
                    roomId,
                    userId = UserId,
                    sessionToken
                });
                
                Debug.Log($"Rejoined room {roomId} after server reconnect");
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"Failed to rejoin room {roomId}: {ex.Message}");
                rooms.Remove(roomId);
            }
        }
        
        // ============ 工具方法 ============
        
        private void SetState(ConnectionState newState)
        {
            if (State != newState)
            {
                State = newState;
                OnStateChange?.Invoke(newState);
            }
        }
        
        private void ClearPendingRequests()
        {
            foreach (var tcs in pendingRequests.Values)
            {
                tcs.TrySetException(new Exception("Connection closed"));
            }
            pendingRequests.Clear();
        }
        
        private string GenerateRequestId()
        {
            return $"req_{++reqCounter}_{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        }
        
        private string GenerateRoomId()
        {
            return $"room_{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}_{UnityEngine.Random.Range(1000, 9999)}";
        }
        
        private T ConvertObject<T>(object obj)
        {
            if (obj is T typed)
            {
                return typed;
            }
            
            var json = JsonUtility.ToJson(obj);
            return JsonUtility.FromJson<T>(json);
        }
        
        /// <summary>
        /// 在 Unity Update 中调用以处理 WebSocket 消息
        /// </summary>
        public void DispatchMessageQueue()
        {
            #if !UNITY_WEBGL || UNITY_EDITOR
            ws?.DispatchMessageQueue();
            #endif
        }
    }
}

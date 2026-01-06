using System;
using System.Collections.Generic;

namespace RoomKit
{
    /// <summary>
    /// 房间类 - 代表一个游戏房间
    /// 类似 Colyseus 的 Room API
    /// </summary>
    /// <typeparam name="TState">房间状态类型</typeparam>
    public class Room<TState> where TState : class
    {
        // ============ 公开属性 ============
        
        /// <summary>房间ID</summary>
        public string Id { get; private set; }
        
        /// <summary>会话ID</summary>
        public string SessionId { get; private set; }
        
        /// <summary>房间名称（游戏类型）</summary>
        public string Name { get; private set; }
        
        /// <summary>当前房间状态</summary>
        public TState State { get; private set; }
        
        /// <summary>是否已加入房间</summary>
        public bool HasJoined { get; private set; }
        
        // ============ 事件 ============
        
        /// <summary>状态变化事件</summary>
        public event Action<TState> OnStateChange;
        
        /// <summary>加入房间事件</summary>
        public event Action OnJoin;
        
        /// <summary>离开房间事件</summary>
        public event Action<int> OnLeave;
        
        /// <summary>错误事件</summary>
        public event Action<int, string> OnError;
        
        /// <summary>二进制状态事件</summary>
        public event Action<BinaryStateData> OnBinaryState;
        
        // ============ 私有字段 ============
        
        private readonly RoomKitClient client;
        private readonly Dictionary<string, List<Action<object>>> messageHandlers;
        
        // ============ 构造函数 ============
        
        internal Room(RoomKitClient client, string roomId, string roomName, string sessionId)
        {
            this.client = client;
            this.Id = roomId;
            this.Name = roomName;
            this.SessionId = sessionId;
            this.messageHandlers = new Dictionary<string, List<Action<object>>>();
        }
        
        // ============ 公开方法 ============
        
        /// <summary>
        /// 监听自定义消息
        /// </summary>
        /// <typeparam name="TMessage">消息数据类型</typeparam>
        /// <param name="type">消息类型</param>
        /// <param name="callback">回调函数</param>
        /// <returns>取消监听的函数</returns>
        public Action OnMessage<TMessage>(string type, Action<TMessage> callback)
        {
            if (!messageHandlers.ContainsKey(type))
            {
                messageHandlers[type] = new List<Action<object>>();
            }
            
            // 包装回调以进行类型转换
            Action<object> wrappedCallback = (obj) =>
            {
                if (obj is TMessage typedMsg)
                {
                    callback(typedMsg);
                }
                else
                {
                    // 尝试转换
                    try
                    {
                        var converted = ConvertObject<TMessage>(obj);
                        callback(converted);
                    }
                    catch (Exception ex)
                    {
                        UnityEngine.Debug.LogError($"Failed to convert message: {ex.Message}");
                    }
                }
            };
            
            messageHandlers[type].Add(wrappedCallback);
            
            // 返回取消监听函数
            return () =>
            {
                if (messageHandlers.TryGetValue(type, out var handlers))
                {
                    handlers.Remove(wrappedCallback);
                }
            };
        }
        
        /// <summary>
        /// 发送消息到服务器
        /// </summary>
        /// <param name="type">消息类型</param>
        /// <param name="payload">消息内容</param>
        public void Send(string type, object payload = null)
        {
            client.SendRoomMessage(Id, type, payload);
        }
        
        /// <summary>
        /// 离开房间
        /// </summary>
        public async System.Threading.Tasks.Task LeaveAsync()
        {
            await client.LeaveRoomAsync(Id);
        }
        
        // ============ 内部方法 ============
        
        /// <summary>
        /// 设置房间状态（内部使用）
        /// </summary>
        internal void SetState(TState state)
        {
            State = state;
            OnStateChange?.Invoke(state);
        }
        
        /// <summary>
        /// 处理房间消息（内部使用）
        /// </summary>
        internal void HandleMessage(string msgType, object payload)
        {
            switch (msgType)
            {
                case MessageType.STATE_FULL:
                case MessageType.STATE_PATCH:
                    HandleStateMessage(payload);
                    break;
                    
                case MessageType.STATE_BINARY:
                    HandleBinaryState(payload);
                    break;
                    
                case MessageType.ROOM_MESSAGE:
                    HandleCustomMessage(payload);
                    break;
                    
                case MessageType.ROOM_CLOSING:
                    HandleRoomClosing(payload);
                    break;
                    
                case MessageType.ROOM_KICKED:
                    HandleRoomKicked(payload);
                    break;
                    
                default:
                    // 其他自定义消息
                    TriggerMessageHandlers(msgType, payload);
                    break;
            }
        }
        
        /// <summary>
        /// 标记为已加入（内部使用）
        /// </summary>
        internal void MarkAsJoined()
        {
            HasJoined = true;
            OnJoin?.Invoke();
        }
        
        /// <summary>
        /// 处理离开房间（内部使用）
        /// </summary>
        internal void HandleLeave(int code)
        {
            HasJoined = false;
            OnLeave?.Invoke(code);
        }
        
        // ============ 私有方法 ============
        
        private void HandleStateMessage(object payload)
        {
            try
            {
                var state = ConvertObject<TState>(payload);
                SetState(state);
            }
            catch (Exception ex)
            {
                UnityEngine.Debug.LogError($"Failed to parse state: {ex.Message}");
            }
        }
        
        private void HandleBinaryState(object payload)
        {
            // 假设 payload 是包含二进制数据的字典
            if (payload is Dictionary<string, object> dict)
            {
                var binaryData = new BinaryStateData
                {
                    Data = dict.ContainsKey("data") ? (byte[])dict["data"] : null,
                    Compressed = dict.ContainsKey("compressed") && (bool)dict["compressed"],
                    OriginalSize = dict.ContainsKey("originalSize") ? Convert.ToInt32(dict["originalSize"]) : 0
                };
                
                OnBinaryState?.Invoke(binaryData);
            }
        }
        
        private void HandleCustomMessage(object payload)
        {
            // ROOM_MESSAGE 包装了自定义消息
            // payload 格式: { type: string, data: object }
            if (payload is Dictionary<string, object> dict)
            {
                var type = dict.ContainsKey("type") ? dict["type"] as string : null;
                var data = dict.ContainsKey("data") ? dict["data"] : null;
                
                if (type != null)
                {
                    TriggerMessageHandlers(type, data);
                }
            }
        }
        
        private void HandleRoomClosing(object payload)
        {
            var info = ConvertObject<RoomClosingInfo>(payload);
            UnityEngine.Debug.Log($"Room closing: {info?.reason} - {info?.message}");
            HandleLeave(1000);
        }
        
        private void HandleRoomKicked(object payload)
        {
            var info = ConvertObject<RoomKickedInfo>(payload);
            UnityEngine.Debug.LogWarning($"Kicked from room: {info?.reason} - {info?.message}");
            HandleLeave(4000);
        }
        
        private void TriggerMessageHandlers(string type, object data)
        {
            if (messageHandlers.TryGetValue(type, out var handlers))
            {
                foreach (var handler in handlers.ToArray()) // ToArray 避免迭代时修改
                {
                    try
                    {
                        handler(data);
                    }
                    catch (Exception ex)
                    {
                        UnityEngine.Debug.LogError($"Error in message handler: {ex.Message}");
                    }
                }
            }
        }
        
        /// <summary>
        /// 转换对象类型（使用 JSON 序列化/反序列化）
        /// </summary>
        private T ConvertObject<T>(object obj)
        {
            if (obj is T typed)
            {
                return typed;
            }
            
            // 使用 Unity JsonUtility 或 Newtonsoft.Json
            var json = UnityEngine.JsonUtility.ToJson(obj);
            return UnityEngine.JsonUtility.FromJson<T>(json);
        }
    }
}

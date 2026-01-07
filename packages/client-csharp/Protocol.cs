using System;
using System.Collections.Generic;

namespace RoomKit
{
    /// <summary>
    /// WebSocket 消息格式
    /// </summary>
    [Serializable]
    public class WsMessage
    {
        /// <summary>消息类型（字符串）</summary>
        public string msgType;
        
        /// <summary>消息负载（JSON 对象）</summary>
        public object payload;
        
        /// <summary>请求ID（用于请求-响应匹配）</summary>
        public string reqId;
        
        /// <summary>目标房间ID（多房间模式）</summary>
        public string roomId;
        
        /// <summary>认证令牌</summary>
        public string token;
    }
    
    /// <summary>
    /// 客户端选项
    /// </summary>
    public class ClientOptions
    {
        /// <summary>自动重连</summary>
        public bool AutoReconnect = true;
        
        /// <summary>重连延迟（毫秒）</summary>
        public int ReconnectDelay = 1000;
        
        /// <summary>最大重连次数</summary>
        public int MaxReconnectAttempts = 10;
        
        /// <summary>请求超时（毫秒）</summary>
        public int RequestTimeout = 10000;
        
        /// <summary>心跳间隔（毫秒）</summary>
        public int HeartbeatInterval = 20000;
    }
    
    /// <summary>
    /// 连接状态
    /// </summary>
    public enum ConnectionState
    {
        Disconnected,
        Connecting,
        Connected,
        Authenticated
    }
    
    /// <summary>
    /// 房间选项
    /// </summary>
    public class RoomOptions
    {
        /// <summary>房间ID（可选，通常由服务器生成）</summary>
        public string RoomId;
        
        /// <summary>最大玩家数</summary>
        public int? MaxPlayers;
        
        /// <summary>房间元数据（自定义数据）</summary>
        public Dictionary<string, object> Metadata = new Dictionary<string, object>();
        
        /// <summary>
        /// 添加自定义选项
        /// </summary>
        public void Set(string key, object value)
        {
            Metadata[key] = value;
        }
        
        /// <summary>
        /// 获取自定义选项
        /// </summary>
        public T Get<T>(string key, T defaultValue = default)
        {
            if (Metadata.TryGetValue(key, out var value) && value is T typedValue)
            {
                return typedValue;
            }
            return defaultValue;
        }
    }
    
    /// <summary>
    /// 认证响应
    /// </summary>
    [Serializable]
    public class AuthResponse
    {
        public bool success;
        public string userId;
        public string sessionToken;
        public string error;
    }
    
    /// <summary>
    /// 创建房间响应
    /// </summary>
    [Serializable]
    public class CreateRoomResponse
    {
        public bool success;
        public string roomId;
        public RoomInfo roomInfo;
        public string error;
    }
    
    /// <summary>
    /// 加入房间响应
    /// </summary>
    [Serializable]
    public class JoinRoomResponse
    {
        public bool success;
        public string roomId;
        public string sessionId;
        public string error;
    }
    
    /// <summary>
    /// 加入或创建房间响应
    /// </summary>
    [Serializable]
    public class JoinOrCreateResponse
    {
        public bool success;
        public string roomId;
        public string sessionId;
        public bool created;
        public string error;
    }
    
    /// <summary>
    /// 房间信息
    /// </summary>
    [Serializable]
    public class RoomInfo
    {
        public string roomId;
        public string gameType;
        public int players;
        public long createdAt;
    }
    
    /// <summary>
    /// 可用房间信息
    /// </summary>
    [Serializable]
    public class AvailableRoom
    {
        public string roomId;
        public string name;
        public int clients;
        public int maxClients;
        public Dictionary<string, object> metadata;
    }
    
    /// <summary>
    /// 房间列表响应
    /// </summary>
    [Serializable]
    public class RoomListResponse
    {
        public AvailableRoom[] rooms;
    }
    
    /// <summary>
    /// 二进制状态数据
    /// </summary>
    public class BinaryStateData
    {
        /// <summary>二进制数据</summary>
        public byte[] Data;
        
        /// <summary>是否压缩</summary>
        public bool Compressed;
        
        /// <summary>原始大小</summary>
        public int OriginalSize;
    }
    
    /// <summary>
    /// 错误响应
    /// </summary>
    [Serializable]
    public class ErrorResponse
    {
        public int code;
        public string message;
        public object details;
    }
    
    /// <summary>
    /// 房间关闭信息
    /// </summary>
    [Serializable]
    public class RoomClosingInfo
    {
        public string reason;
        public string message;
    }
    
    /// <summary>
    /// 被踢出房间信息
    /// </summary>
    [Serializable]
    public class RoomKickedInfo
    {
        public string reason;
        public string message;
    }
    
    /// <summary>
    /// 服务器要求重连数据
    /// </summary>
    [Serializable]
    public class ServerReconnectData
    {
        /// <summary>重连原因（如 "hot_update"）</summary>
        public string reason;
        
        /// <summary>宽限期（毫秒）</summary>
        public int gracePeriod;
        
        /// <summary>附加消息</summary>
        public string message;
    }
}

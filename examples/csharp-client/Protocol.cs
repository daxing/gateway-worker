using System.Text.Json.Serialization;

namespace RoomKit
{
    /// <summary>
    /// WebSocket 消息格式
    /// </summary>
    public class WsMessage
    {
        [JsonPropertyName("msgType")]
        public string? MsgType { get; set; }
        
        [JsonPropertyName("payload")]
        public object? Payload { get; set; }
        
        [JsonPropertyName("reqId")]
        public string? ReqId { get; set; }
        
        [JsonPropertyName("roomId")]
        public string? RoomId { get; set; }
        
        [JsonPropertyName("token")]
        public string? Token { get; set; }
    }
    
    /// <summary>
    /// 认证响应
    /// </summary>
    public class AuthResponse
    {
        [JsonPropertyName("success")]
        public bool Success { get; set; }
        
        [JsonPropertyName("userId")]
        public string? UserId { get; set; }
        
        [JsonPropertyName("sessionToken")]
        public string? SessionToken { get; set; }
        
        [JsonPropertyName("error")]
        public string? Error { get; set; }
    }
    
    /// <summary>
    /// 房间响应
    /// </summary>
    public class RoomResponse
    {
        [JsonPropertyName("success")]
        public bool Success { get; set; }
        
        [JsonPropertyName("roomId")]
        public string? RoomId { get; set; }
        
        [JsonPropertyName("sessionId")]
        public string? SessionId { get; set; }
        
        [JsonPropertyName("error")]
        public string? Error { get; set; }
    }
}

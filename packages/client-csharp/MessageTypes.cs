namespace RoomKit
{
    /// <summary>
    /// 框架内置消息类型常量
    /// 所有系统消息都以 "gw:" 前缀开头
    /// </summary>
    public static class MessageType
    {
        // ============ 认证相关 ============
        
        /// <summary>认证请求</summary>
        public const string AUTH = "gw:auth";
        
        // ============ 房间管理 ============
        
        /// <summary>创建房间</summary>
        public const string ROOM_CREATE = "gw:room:create";
        
        /// <summary>加入房间</summary>
        public const string ROOM_JOIN = "gw:room:join";
        
        /// <summary>加入或创建房间</summary>
        public const string ROOM_JOIN_OR_CREATE = "gw:room:join_or_create";
        
        /// <summary>离开房间</summary>
        public const string ROOM_LEAVE = "gw:room:leave";
        
        /// <summary>获取房间列表</summary>
        public const string ROOM_LIST = "gw:room:list";
        
        /// <summary>房间消息（自定义游戏消息）</summary>
        public const string ROOM_MESSAGE = "gw:room:message";
        
        /// <summary>房间关闭通知</summary>
        public const string ROOM_CLOSING = "gw:room:closing";
        
        /// <summary>被踢出房间</summary>
        public const string ROOM_KICKED = "gw:room:kicked";
        
        // ============ 状态同步 ============
        
        /// <summary>完整状态同步（JSON）</summary>
        public const string STATE_FULL = "gw:state:full";
        
        /// <summary>增量状态更新（JSON）</summary>
        public const string STATE_PATCH = "gw:state:patch";
        
        /// <summary>二进制状态同步</summary>
        public const string STATE_BINARY = "gw:state:binary";
        
        // ============ 连接管理 ============
        
        /// <summary>心跳消息</summary>
        public const string HEARTBEAT = "gw:heartbeat";
        
        /// <summary>重连房间</summary>
        public const string RECONNECT_ROOM = "gw:reconnect:room";
        
        /// <summary>重连房间响应</summary>
        public const string RECONNECT_ROOM_RESPONSE = "gw:reconnect:room:response";
        
        /// <summary>服务器要求客户端重连（热更新）</summary>
        public const string SERVER_RECONNECT = "gw:server:reconnect";
        
        // ============ 房间迁移 ============
        
        /// <summary>房间正在迁移</summary>
        public const string ROOM_MIGRATING = "gw:room:migrating";
        
        /// <summary>房间迁移完成</summary>
        public const string ROOM_MIGRATION_COMPLETE = "gw:room:migration:complete";
        
        /// <summary>房间迁移失败</summary>
        public const string ROOM_MIGRATION_FAILED = "gw:room:migration:failed";
        
        // ============ 错误消息 ============
        
        /// <summary>错误消息</summary>
        public const string ERROR = "gw:error";
        
        /// <summary>
        /// 检查消息类型是否为系统消息
        /// </summary>
        public static bool IsSystemMessage(string msgType)
        {
            return msgType != null && msgType.StartsWith("gw:");
        }
        
        /// <summary>
        /// 检查消息类型是否为自定义游戏消息
        /// </summary>
        public static bool IsGameMessage(string msgType)
        {
            return msgType != null && !msgType.StartsWith("gw:");
        }
    }
}

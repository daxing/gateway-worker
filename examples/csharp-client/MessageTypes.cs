namespace RoomKit
{
    /// <summary>
    /// 框架内置消息类型常量 (.NET Standard)
    /// </summary>
    public static class MessageType
    {
        public const string AUTH = "gw:auth";
        public const string ROOM_CREATE = "gw:room:create";
        public const string ROOM_JOIN = "gw:room:join";
        public const string ROOM_JOIN_OR_CREATE = "gw:room:join_or_create";
        public const string ROOM_LEAVE = "gw:room:leave";
        public const string ROOM_LIST = "gw:room:list";
        public const string ROOM_MESSAGE = "gw:room:message";
        public const string ROOM_CLOSING = "gw:room:closing";
        public const string STATE_FULL = "gw:state:full";
        public const string STATE_PATCH = "gw:state:patch";
        public const string HEARTBEAT = "gw:heartbeat";
        public const string ERROR = "gw:error";
    }
}

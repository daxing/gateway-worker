/**
 * 聊天消息类型定义
 * 这些类型帮助 IDE 提供更好的智能提示
 */

// 聊天消息
export interface ChatMessage {
  userId: string;
  content: string;
  timestamp: number;
}

// 用户加入事件
export interface UserJoinedEvent {
  userId: string;
  totalUsers?: number;
}

// 用户离开事件
export interface UserLeftEvent {
  userId: string;
  reason?: string;
}

// 聊天历史
export interface ChatHistoryEvent {
  messages: ChatMessage[];
  users: string[];
}

// 聊天室状态（如果使用状态同步）
export interface ChatRoomState {
  messages: ChatMessage[];
  users: string[];
}

/**
 * 类型辅助工具
 * 
 * 这些工具函数可以帮助你更好地使用 TypeScript 进行类型推导
 */

/**
 * 定义房间消息处理器的类型映射
 * 
 * @example
 * ```typescript
 * // 定义消息类型映射
 * interface MyMessages {
 *   chat: { userId: string; content: string };
 *   move: { x: number; y: number };
 *   score: { score: number };
 * }
 *
 * // 定义处理器（会得到完整的类型检查）
 * const handlers = defineMessageHandlers<MyMessages>()({
 *   chat: (msg) => console.log(`${msg.userId}: ${msg.content}`),
 *   move: (msg) => console.log(`Move to ${msg.x}, ${msg.y}`),
 *   score: (msg) => console.log(`Score: ${msg.score}`),
 * });
 *
 * // 注册到 room
 * room.onMessage<MyMessages['chat']>('chat', handlers.chat);
 * room.onMessage<MyMessages['move']>('move', handlers.move);
 * ```
 */
export function defineMessageHandlers<TMessages extends Record<string, unknown>>() {
  return <
    THandlers extends {
      [K in keyof TMessages]?: (message: TMessages[K]) => void;
    }
  >(
    handlers: THandlers
  ): THandlers => handlers;
}

/**
 * 类型守卫：检查消息是否符合指定结构
 * 
 * @example
 * ```typescript
 * interface ChatMessage {
 *   userId: string;
 *   content: string;
 * }
 *
 * room.onMessage('chat', (msg) => {
 *   if (isMessageType<ChatMessage>(msg, ['userId', 'content'])) {
 *     // 现在 msg 被推断为 ChatMessage
 *     console.log(msg.userId, msg.content);
 *   }
 * });
 * ```
 */
export function isMessageType<T>(
  message: unknown,
  requiredKeys: (keyof T)[]
): message is T {
  if (typeof message !== 'object' || message === null) {
    return false;
  }
  
  return requiredKeys.every(key => key in message);
}

/**
 * 断言消息类型（抛出错误如果不匹配）
 * 
 * @example
 * ```typescript
 * interface PlayerAction {
 *   action: 'move' | 'attack';
 *   targetId: string;
 * }
 *
 * room.onMessage('action', (msg) => {
 *   const action = assertMessageType<PlayerAction>(msg, ['action', 'targetId']);
 *   // action 现在是 PlayerAction 类型
 *   console.log(action.action, action.targetId);
 * });
 * ```
 */
export function assertMessageType<T>(
  message: unknown,
  requiredKeys: (keyof T)[],
  errorMessage = 'Invalid message type'
): T {
  if (!isMessageType<T>(message, requiredKeys)) {
    throw new Error(errorMessage);
  }
  return message;
}

/**
 * 创建类型安全的消息发送器
 * 
 * @example
 * ```typescript
 * interface GameMessages {
 *   move: { x: number; y: number };
 *   chat: { content: string };
 * }
 *
 * const send = createTypedSender<GameMessages>(room);
 *
 * // 会得到类型检查和智能提示
 * send('move', { x: 10, y: 20 });
 * send('chat', { content: 'Hello!' });
 * ```
 */
export function createTypedSender<TMessages extends Record<string, unknown>>(
  room: { send: (type: string, message: unknown) => void }
) {
  return <K extends keyof TMessages>(type: K, message: TMessages[K]) => {
    room.send(type as string, message);
  };
}

# TypeScript 类型使用指南

## v1.1.2 类型系统改进

从 v1.1.2 开始，所有泛型默认类型从 `any` 改为 `unknown`，提供更好的类型安全。

## 基础用法

### 1. 定义状态类型

```typescript
import { Client } from '@roomkit/client';

// 定义你的游戏状态
interface PokerGameState {
  pot: number;
  players: Array<{
    id: string;
    chips: number;
    cards: string[];
    isFolded: boolean;
  }>;
  phase: 'waiting' | 'betting' | 'showdown' | 'finished';
  currentBet: number;
}

// 使用类型参数创建房间
const client = new Client('ws://localhost:27100/ws');
await client.auth('your-token');

const room = await client.joinOrCreate<PokerGameState>('poker', {
  maxPlayers: 6
});

// 现在所有操作都是类型安全的！
room.onStateChange((state) => {
  console.log(`Pot: ${state.pot}`);  // ✓ 类型检查通过
  console.log(`Phase: ${state.phase}`);  // ✓ 自动补全
  state.players.forEach(p => {
    console.log(`${p.id}: ${p.chips} chips`);  // ✓ 完整类型推断
  });
});
```

### 2. 类型安全的消息处理

```typescript
// 定义消息类型
interface ChatMessage {
  userId: string;
  content: string;
  timestamp: number;
}

interface PlayerAction {
  action: 'fold' | 'call' | 'raise' | 'check';
  amount?: number;
}

interface GameEvent {
  type: 'player_joined' | 'player_left' | 'round_started';
  playerId?: string;
}

// 使用类型参数
room.onMessage<ChatMessage>('chat', (message) => {
  console.log(`[${message.timestamp}] ${message.userId}: ${message.content}`);
  // ✓ message 是 ChatMessage 类型
  // ✓ 有完整的智能提示
});

room.onMessage<PlayerAction>('player_action', (action) => {
  if (action.action === 'raise' && action.amount) {
    console.log(`Raising by ${action.amount}`);
  }
  // ✓ action 是 PlayerAction 类型
});

room.onMessage<GameEvent>('game_event', (event) => {
  console.log(`Event: ${event.type}`);
  // ✓ event 是 GameEvent 类型
});
```

### 3. 使用类型辅助工具

#### 3.1 `defineMessageHandlers` - 批量定义处理器

```typescript
import { defineMessageHandlers } from '@roomkit/client';

// 定义所有消息类型的映射
interface GameMessages {
  chat: ChatMessage;
  action: PlayerAction;
  event: GameEvent;
  score: { playerId: string; score: number };
}

// 一次性定义所有处理器，获得完整的类型检查
const handlers = defineMessageHandlers<GameMessages>()({
  chat: (msg) => {
    console.log(`${msg.userId}: ${msg.content}`);
    // ✓ msg 自动推断为 ChatMessage
  },
  action: (action) => {
    console.log(`Action: ${action.action}`);
    // ✓ action 自动推断为 PlayerAction
  },
  event: (evt) => {
    console.log(`Event: ${evt.type}`);
    // ✓ evt 自动推断为 GameEvent
  },
  score: (data) => {
    console.log(`${data.playerId} scored ${data.score}`);
    // ✓ data 自动推断为 { playerId: string; score: number }
  },
});

// 注册处理器
room.onMessage<GameMessages['chat']>('chat', handlers.chat);
room.onMessage<GameMessages['action']>('action', handlers.action);
room.onMessage<GameMessages['event']>('event', handlers.event);
room.onMessage<GameMessages['score']>('score', handlers.score);
```

#### 3.2 `isMessageType` - 类型守卫

```typescript
import { isMessageType } from '@roomkit/client';

// 当你不确定消息结构时，使用类型守卫
room.onMessage('unknown_event', (message) => {
  // message 默认是 unknown，需要检查
  
  if (isMessageType<ChatMessage>(message, ['userId', 'content', 'timestamp'])) {
    // ✓ 类型守卫通过后，message 是 ChatMessage
    console.log(`Chat from ${message.userId}: ${message.content}`);
  } else if (isMessageType<PlayerAction>(message, ['action'])) {
    // ✓ message 是 PlayerAction
    console.log(`Action: ${message.action}`);
  } else {
    console.warn('Unknown message format:', message);
  }
});
```

#### 3.3 `assertMessageType` - 类型断言

```typescript
import { assertMessageType } from '@roomkit/client';

room.onMessage('action', (message) => {
  // 断言消息类型，如果不匹配会抛出错误
  const action = assertMessageType<PlayerAction>(
    message,
    ['action'],
    'Invalid player action format'
  );
  
  // ✓ action 现在是 PlayerAction 类型
  handlePlayerAction(action);
});
```

#### 3.4 `createTypedSender` - 类型安全的发送器

```typescript
import { createTypedSender } from '@roomkit/client';

// 定义发送消息的类型映射
interface OutgoingMessages {
  bet: { amount: number };
  fold: {};
  chat: { content: string };
  ready: { isReady: boolean };
}

// 创建类型安全的发送器
const send = createTypedSender<OutgoingMessages>(room);

// ✓ 完整的类型检查
send('bet', { amount: 100 });  // ✓ 正确
send('fold', {});              // ✓ 正确
send('chat', { content: 'Hello!' });  // ✓ 正确

// ✗ 类型错误会被捕获
// send('bet', { wrongKey: 123 });  // ✗ 编译错误
// send('unknownType', {});  // ✗ 编译错误
```

## 完整示例

```typescript
import { 
  Client, 
  defineMessageHandlers,
  createTypedSender,
  isMessageType 
} from '@roomkit/client';

// === 1. 定义类型 ===

interface GameState {
  gameId: string;
  players: Player[];
  pot: number;
  status: 'waiting' | 'playing' | 'finished';
}

interface Player {
  id: string;
  name: string;
  chips: number;
}

interface IncomingMessages {
  playerJoined: { playerId: string; playerName: string };
  playerLeft: { playerId: string };
  gameStarted: { gameId: string };
  bet: { playerId: string; amount: number };
}

interface OutgoingMessages {
  bet: { amount: number };
  fold: {};
  ready: { isReady: boolean };
}

// === 2. 连接和认证 ===

const client = new Client('ws://localhost:27100/ws');
await client.auth('user-token');

// === 3. 加入房间（类型安全）===

const room = await client.joinOrCreate<GameState>('poker', {
  maxPlayers: 6
});

// === 4. 监听状态变化（类型推断）===

room.onStateChange((state) => {
  console.log(`Game ${state.gameId} - Status: ${state.status}`);
  console.log(`Pot: ${state.pot}`);
  state.players.forEach(p => {
    console.log(`  ${p.name}: ${p.chips} chips`);
  });
});

// === 5. 定义消息处理器（批量类型检查）===

const handlers = defineMessageHandlers<IncomingMessages>()({
  playerJoined: (data) => {
    console.log(`${data.playerName} joined!`);
  },
  playerLeft: (data) => {
    console.log(`Player ${data.playerId} left`);
  },
  gameStarted: (data) => {
    console.log(`Game ${data.gameId} started!`);
  },
  bet: (data) => {
    console.log(`${data.playerId} bet ${data.amount}`);
  },
});

// 注册处理器
room.onMessage<IncomingMessages['playerJoined']>('playerJoined', handlers.playerJoined);
room.onMessage<IncomingMessages['playerLeft']>('playerLeft', handlers.playerLeft);
room.onMessage<IncomingMessages['gameStarted']>('gameStarted', handlers.gameStarted);
room.onMessage<IncomingMessages['bet']>('bet', handlers.bet);

// === 6. 创建类型安全的发送器 ===

const send = createTypedSender<OutgoingMessages>(room);

// 发送消息（完整类型检查）
send('bet', { amount: 100 });
send('fold', {});
send('ready', { isReady: true });

// === 7. 处理通用事件（使用类型守卫）===

room.onMessage('event', (message) => {
  if (isMessageType<IncomingMessages['bet']>(message, ['playerId', 'amount'])) {
    console.log(`Bet detected: ${message.playerId} bet ${message.amount}`);
  }
});
```

## 迁移指南（从 v1.1.1 到 v1.1.2）

### 不需要修改的代码

如果你已经在使用显式类型参数，无需任何修改：

```typescript
// ✅ 这些代码无需改动
const room = await client.joinOrCreate<MyState>('game');
room.onMessage<ChatMessage>('chat', handler);
const result = await room.request<ResponseType>('getData');
```

### 建议改进的代码

如果你之前没有指定类型，现在会看到 `unknown` 类型提示：

```typescript
// ⚠️ Before (v1.1.1): message 是 any，没有类型检查
room.onMessage('event', (message) => {
  console.log(message.foo);  // 不安全，但不报错
});

// ✅ After (v1.1.2): 添加类型获得类型安全
interface EventData {
  foo: string;
}

room.onMessage<EventData>('event', (message) => {
  console.log(message.foo);  // ✓ 类型安全
});
```

## 常见问题

### Q: 为什么要从 `any` 改为 `unknown`？

A: `any` 会绕过所有类型检查，可能导致运行时错误。`unknown` 强制你进行类型检查或断言，提供更好的类型安全。

### Q: 我不想每次都写类型参数，太麻烦了？

A: 可以使用类型辅助工具如 `defineMessageHandlers` 和 `createTypedSender`，一次定义，多次使用。

### Q: 如何处理动态的消息类型？

A: 使用 `isMessageType` 类型守卫或 `assertMessageType` 断言，根据运行时数据进行类型判断。

## 最佳实践

1. **集中定义类型**: 在一个文件中定义所有消息类型和状态类型
2. **使用类型辅助工具**: 利用 `defineMessageHandlers` 和 `createTypedSender` 减少重复代码
3. **避免类型断言**: 优先使用泛型参数，而非 `as` 断言
4. **文档化消息协议**: 为每个消息类型添加 JSDoc 注释
5. **共享类型定义**: 在客户端和服务端之间共享类型定义文件

## 参考

- [TypeScript Handbook - Generics](https://www.typescriptlang.org/docs/handbook/2/generics.html)
- [TypeScript Handbook - Type Guards](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)
- [@roomkit/client API 文档](https://www.npmjs.com/package/@roomkit/client)

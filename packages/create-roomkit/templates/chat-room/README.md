# RoomKit Chat Room

A real-time chat application built with RoomKit.

## Features

- Real-time messaging
- User presence (join/leave notifications)
- Typing indicators
- Username customization
- Chat history (last 50 messages)
- Support for up to 50 concurrent users per room

## Getting Started

### Prerequisites

- Node.js 18+
- Redis server

### Installation

```bash
npm install
```

### Configuration

Copy `.env.example` to `.env` and configure your Redis connection:

```bash
cp .env.example .env
```

### Development

Start both gateway and worker in development mode:

```bash
npm run dev
```

### Production

Build and start:

```bash
npm run build
npm run start:gateway  # Terminal 1
npm run start:worker   # Terminal 2
```

## Client Usage

```typescript
import { createClient } from '@roomkit/client';

const client = createClient('ws://localhost:27100');

// Authenticate
await client.auth({ userId: 'user-123' });

// Join chat room
const room = await client.joinOrCreate('chat', { 
  username: 'Alice' 
});

// Listen for chat history
room.onMessage('chat-history', (data) => {
  console.log('Chat history:', data.messages);
});

// Listen for new messages
room.onMessage('chat-message', (message) => {
  console.log(`${message.username}: ${message.content}`);
});

// Listen for user events
room.onMessage('user-joined', (data) => {
  console.log(`${data.user.username} joined`);
});

room.onMessage('user-left', (data) => {
  console.log(`${data.username} left`);
});

// Send a message
room.send('chat', { content: 'Hello everyone!' });

// Send typing indicator
room.send('typing', { isTyping: true });

// Update username
room.send('update-username', { username: 'Bob' });
```

## Message Types

### Client → Server

- `chat` - Send a chat message
  ```typescript
  { content: string }
  ```

- `typing` - Send typing indicator
  ```typescript
  { isTyping: boolean }
  ```

- `update-username` - Change username
  ```typescript
  { username: string }
  ```

### Server → Client

- `chat-history` - Chat history on join
  ```typescript
  { messages: ChatMessage[] }
  ```

- `chat-message` - New chat message
  ```typescript
  { id: string, from: string, username: string, content: string, timestamp: number }
  ```

- `user-joined` - User joined notification
  ```typescript
  { user: User, userCount: number }
  ```

- `user-left` - User left notification
  ```typescript
  { sessionId: string, username: string, userCount: number }
  ```

- `user-typing` - Typing indicator
  ```typescript
  { sessionId: string, username: string, isTyping: boolean }
  ```

- `username-changed` - Username change notification
  ```typescript
  { sessionId: string, oldUsername: string, newUsername: string }
  ```

## License

MIT

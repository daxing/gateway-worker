# RoomKit Basic Project

A basic RoomKit multiplayer project.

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

Or start them separately:

```bash
# Terminal 1 - Gateway
npm run dev:gateway

# Terminal 2 - Worker
npm run dev:worker
```

### Production

Build the project:

```bash
npm run build
```

Start the services:

```bash
# Terminal 1
npm run start:gateway

# Terminal 2
npm run start:worker
```

## Testing the Connection

You can test the connection using the client SDK:

```typescript
import { createClient } from '@roomkit/client';

const client = createClient('ws://localhost:27100');

await client.auth({ userId: 'user-123' });
const room = await client.joinOrCreate('my_room', { name: 'Player 1' });

room.onMessage('player-joined', (data) => {
  console.log('Player joined:', data);
});

room.send('chat', { message: 'Hello world!' });
```

## Project Structure

```
├── src/
│   ├── gateway.ts       # Gateway server entry
│   ├── worker.ts        # Worker server entry
│   └── rooms/
│       └── MyRoom.ts    # Your game room logic
├── package.json
└── tsconfig.json
```

## Learn More

- [RoomKit Documentation](https://github.com/daxing/gateway-worker)
- [API Reference](https://github.com/daxing/gateway-worker#readme)

## License

MIT

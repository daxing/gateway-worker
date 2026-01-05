# @roomkit/worker

Game logic Worker server for the RoomKit framework.

## Installation

```bash
npm install @roomkit/worker @roomkit/core @roomkit/state
```

## Features

- 🎮 **Room System** - Colyseus-style room lifecycle
- 🔄 **State Synchronization** - Automatic state sync with clients
- 🔧 **Circuit Breaker** - Fault tolerance and resilience
- 📊 **Metrics** - Built-in Prometheus metrics
- 🔌 **Horizontal Scaling** - Multiple worker instances supported
- 🚀 **Room Migration** - Move rooms between workers

## Quick Start

### Create a Game Room

```typescript
import { GameRoom } from '@roomkit/worker';

export class MyGameRoom extends GameRoom {
  maxClients = 4;

  onCreate(options: any) {
    console.log('Room created', options);
    this.setState({ players: [], status: 'waiting' });
  }

  onJoin(client: ClientProxy, options: any) {
    console.log('Player joined', client.userId);
    this.state.players.push({ id: client.userId });
    this.broadcastStateToAll();
  }

  onMessage(client: ClientProxy, type: number, message: any) {
    // Handle game logic
  }

  onLeave(client: ClientProxy) {
    console.log('Player left', client.userId);
  }
}
```

### Register Room

```typescript
import { RoomRegistry } from '@roomkit/worker';
import { MyGameRoom } from './my-game-room';

RoomRegistry.register('my_game', MyGameRoom);
```

### Environment Variables

```bash
# Server
ADMIN_PORT=28200

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# Worker
WORKER_ID=worker-1
```

### Run Worker

```bash
# Using the binary
npx @roomkit/worker

# Or using Node.js
node node_modules/@roomkit/worker/dist/main.js
```

## Room Lifecycle

```typescript
class GameRoom {
  onCreate(options) {
    // Room initialization
  }

  onJoin(client, options) {
    // Player joins
  }

  onMessage(client, type, message) {
    // Handle messages
  }

  onLeave(client) {
    // Player leaves
  }

  onDispose() {
    // Room cleanup
  }
}
```

## Admin API

The worker provides an admin API on port `ADMIN_PORT`:

- `GET /health` - Health check
- `GET /metrics` - Prometheus metrics
- `GET /admin/rooms` - List active rooms
- `GET /admin/stats` - Worker statistics

## License

MIT

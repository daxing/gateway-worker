# @roomkit/gateway

WebSocket Gateway server for the RoomKit framework.

## Installation

```bash
npm install @roomkit/gateway @roomkit/core
```

## Features

- 🌐 **WebSocket Server** - High-performance WebSocket connections
- 🔄 **Message Routing** - Route messages between clients and workers
- 📊 **Metrics** - Built-in Prometheus metrics
- 🔒 **Rate Limiting** - Protect against abuse
- 💪 **Session Management** - Persistent sessions with Redis
- 🔌 **Horizontal Scaling** - Multiple gateway instances supported

## Quick Start

### Environment Variables

```bash
# Server
PORT=27100
ADMIN_PORT=27200

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# Gateway
GATEWAY_ID=gateway-1
```

### Run Gateway

```bash
# Using the binary
npx @roomkit/gateway

# Or using Node.js
node node_modules/@roomkit/gateway/dist/main.js
```

### Docker

```bash
docker run -e REDIS_HOST=redis \
  -e GATEWAY_ID=gateway-1 \
  -p 27100:27100 \
  -p 27200:27200 \
  roomkit/gateway
```

## Configuration

Create a `.env` file:

```env
PORT=27100
ADMIN_PORT=27200
REDIS_HOST=localhost
REDIS_PORT=6379
GATEWAY_ID=gateway-1
```

## Admin API

The gateway provides an admin API on port `ADMIN_PORT`:

- `GET /health` - Health check
- `GET /metrics` - Prometheus metrics
- `GET /admin/connections` - List active connections
- `GET /admin/stats` - Gateway statistics

## Architecture

```
Client <--WebSocket--> Gateway <--Redis--> Worker
```

The Gateway:
1. Accepts WebSocket connections from clients
2. Manages sessions and authentication
3. Routes messages to appropriate workers via Redis
4. Broadcasts responses back to clients

## License

MIT

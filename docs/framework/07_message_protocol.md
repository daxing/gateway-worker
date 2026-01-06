# 消息协议

## 概述

框架使用基于WebSocket的消息协议，支持二进制和JSON两种格式。消息在Gateway和Worker之间通过Redis Pub/Sub传递。

## 消息类型

### 内置消息类型

```typescript
export const MessageType = {
  // 认证相关
  AUTH: 'gw:auth',
  AUTH_OK: 'gw:auth:ok',
  AUTH_FAIL: 'gw:auth:fail',
  
  // 房间管理
  ROOM_CREATE: 'gw:room:create',
  ROOM_JOIN: 'gw:room:join',
  ROOM_JOIN_OR_CREATE: 'gw:room:join_or_create',
  ROOM_LEAVE: 'gw:room:leave',
  ROOM_LIST: 'gw:room:list',
  
  // 响应
  ROOM_JOINED: 'gw:room:joined',
  ROOM_LEFT: 'gw:room:left',
  ROOM_NOT_FOUND: 'gw:room:not_found',
  
  // 状态同步
  STATE_SYNC: 'gw:state:sync',
  STATE_PATCH: 'gw:state:patch',
  
  // 心跳
  HEARTBEAT: 'gw:heartbeat',
  HEARTBEAT_ACK: 'gw:heartbeat:ack',
  
  // 错误
  ERROR: 'gw:error',
} as const;
```

### 自定义消息类型

```typescript
// 游戏自定义消息
'game:move'
'game:attack'
'game:chat'
```

## 客户端 ↔ Gateway

### 消息格式

```typescript
interface ClientMessage {
  msgType: string;      // 消息类型
  payload?: any;        // 消息载荷
  token?: string;       // 请求ID（用于匹配响应）
}
```

### 认证消息

#### 请求
```json
{
  "msgType": "gw:auth",
  "token": "req-abc123",
  "payload": {
    "token": "player_jwt_token"
  }
}
```

#### 响应（成功）
```json
{
  "msgType": "gw:auth:ok",
  "token": "req-abc123",
  "payload": {
    "userId": "player_123",
    "sessionToken": "session-abc123xyz",  
    "serverTime": 1735460400000
  }
}
```

**说明**：`sessionToken` 用于断线重连，客户端需保存此令牌。

#### 响应（失败）
```json
{
  "msgType": "gw:auth:fail",
  "token": "req-abc123",
  "payload": {
    "error": "INVALID_TOKEN",
    "message": "Token expired",
    "serverTime": 1735460400000
  }
}
```

### 重连消息

#### 客户端请求重连
```json
{
  "msgType": "gw:reconnect",
  "token": "req-reconnect-1",
  "payload": {
    "sessionToken": "session-abc123xyz"
  }
}
```

#### 重连成功
```json
{
  "msgType": "gw:reconnect:ok",
  "token": "req-reconnect-1",
  "payload": {
    "userId": "player_123",
    "rooms": [
      {"roomId": "room-1", "gameType": "poker"},
      {"roomId": "room-2", "gameType": "blackjack"}
    ],
    "serverTime": 1735460400000
  }
}
```

#### 重连失败
```json
{
  "msgType": "gw:reconnect:fail",
  "token": "req-reconnect-1",
  "payload": {
    "error": "SESSION_EXPIRED",
    "message": "Session expired or invalid",
    "serverTime": 1735460400000
  }
}
```

**重连流程说明**：
1. 客户端检测到断线，使用保存的 `sessionToken` 发起重连
2. Gateway验证sessionToken，恢复连接映射关系
3. Gateway向Worker发送 `reconnect-room` 消息更新成员信息
4. 返回用户所在的所有房间列表
5. 客户端无需重新加入房间，状态无缝恢复

### 房间管理消息

#### 创建/加入房间
```json
{
  "msgType": "gw:room:join_or_create",
  "token": "req-def456",
  "payload": {
    "gameType": "poker",
    "options": {
      "name": "Player1",
      "roomName": "My Room"
    }
  }
}
```

#### 加入成功
```json
{
  "msgType": "gw:room:joined",
  "token": "req-def456",
  "payload": {
    "roomId": "room-xyz789",
    "state": {
      "counter": 0,
      "players": ["player_123"]
    }
  }
}
```

#### 离开房间
```json
{
  "msgType": "gw:room:leave",
  "payload": {
    "roomId": "room-xyz789"
  }
}
```

### 状态同步消息

#### 全量同步
```json
{
  "msgType": "gw:state:sync",
  "payload": {
    "roomId": "room-xyz789",
    "state": {
      "counter": 5,
      "players": [...]
    },
    "version": 123
  }
}
```

#### 增量同步（Patch）
```json
{
  "msgType": "gw:state:patch",
  "payload": {
    "roomId": "room-xyz789",
    "patches": [
      {"op": "replace", "path": "/counter", "value": 6},
      {"op": "add", "path": "/players/-", "value": {"userId": "p2"}}
    ],
    "version": 124
  }
}
```

### 游戏消息

#### 客户端发送
```json
{
  "msgType": "game:move",
  "payload": {
    "x": 10,
    "y": 20
  }
}
```

#### 服务器广播
```json
{
  "msgType": "game:player_moved",
  "payload": {
    "userId": "player_123",
    "x": 10,
    "y": 20
  }
}
```

## Gateway ↔ Worker

### RPC消息格式

```typescript
interface GatewayToWorkerMessage {
  type: 'auth' | 'room_join' | 'room_leave' | 'room_message' | 'reconnect-room' | 'kick-connection';
  requestId: string;
  gatewayId: string;
  connectionId: string;
  userId?: string;      // 认证后存在
  msgType: string;
  payload: any;
  timestamp: number;
  
  // reconnect-room 特有字段
  roomId?: string;
  sendState?: boolean;  // 是否需要同步状态，默认false
}

interface WorkerToGatewayMessage {
  type: 'response' | 'broadcast' | 'unicast';
  requestId?: string;   // response时存在
  gatewayId: string;
  connectionId?: string;
  connectionIds?: string[];  // broadcast时存在
  msgType: string;
  payload: any;
  success?: boolean;    // response时存在
  error?: string;       // response时存在
}
```

### 认证RPC

#### Gateway → Worker
```json
{
  "type": "auth",
  "requestId": "rpc-abc123",
  "gatewayId": "gateway-fb9bbd9f",
  "connectionId": "conn-xyz",
  "msgType": "gw:auth",
  "payload": {
    "token": "player_jwt_token"
  },
  "timestamp": 1735460400000
}
```

#### Worker → Gateway
```json
{
  "type": "response",
  "requestId": "rpc-abc123",
  "gatewayId": "gateway-fb9bbd9f",
  "connectionId": "conn-xyz",
  "msgType": "gw:auth:ok",
  "payload": {
    "userId": "player_123"
  },
  "success": true,
  "timestamp": 1735460401000
}
```

### 重连房间RPC（Gateway → Worker）

用于Gateway重启或客户端重连时，更新Worker侧的连接映射关系。

```json
{
  "type": "reconnect-room",
  "requestId": "rpc-reconnect-1",
  "gatewayId": "gateway-fb9bbd9f",
  "connectionId": "conn-new-xyz",
  "userId": "player_123",
  "roomId": "room-xyz789",
  "sendState": false,
  "timestamp": 1735460400000
}
```

**字段说明**：
- `sendState`: 是否需要同步房间状态，默认 `false`
  - `false`: 仅更新Redis中的member连接信息（默认行为）
  - `true`: 同时向客户端发送当前房间状态（特殊场景）

**Worker处理**：
```typescript
async handleReconnectRoom(message) {
  // 更新Redis中的member信息
  await redis.hset(`gw:room:${message.roomId}:members`, message.userId, {
    userId: message.userId,
    gatewayId: message.gatewayId,
    connectionId: message.connectionId
  });
  
  // 默认不同步状态（客户端和Worker都已有状态）
  if (message.sendState) {
    const room = this.rooms.get(message.roomId);
    if (room) {
      room.sendState(message.userId);
    }
  }
}
```

### 踢出连接RPC（Gateway → Worker）

用于通知Worker某个连接已断开。

```json
{
  "type": "kick-connection",
  "requestId": "rpc-kick-1",
  "gatewayId": "gateway-fb9bbd9f",
  "connectionId": "conn-old-xyz",
  "userId": "player_123",
  "timestamp": 1735460400000
}
```

### 房间消息RPC

#### Gateway → Worker
```json
{
  "type": "room_message",
  "requestId": "rpc-def456",
  "gatewayId": "gateway-fb9bbd9f",
  "connectionId": "conn-xyz",
  "userId": "player_123",
  "msgType": "game:move",
  "payload": {
    "x": 10,
    "y": 20
  },
  "timestamp": 1735460400000
}
```

#### Worker → Gateway (Unicast)
```json
{
  "type": "unicast",
  "gatewayId": "gateway-fb9bbd9f",
  "connectionId": "conn-xyz",
  "msgType": "game:move_ok",
  "payload": {
    "success": true
  }
}
```

#### Worker → Gateway (Broadcast)
```json
{
  "type": "broadcast",
  "gatewayId": "gateway-fb9bbd9f",
  "connectionIds": ["conn-xyz", "conn-abc"],
  "msgType": "game:player_moved",
  "payload": {
    "userId": "player_123",
    "x": 10,
    "y": 20
  }
}
```

## 错误处理

### 错误码

```typescript
export const ErrorCode = {
  // 认证错误
  NOT_AUTHENTICATED: 'NOT_AUTHENTICATED',
  INVALID_TOKEN: 'INVALID_TOKEN',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  
  // 房间错误
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND',
  ROOM_FULL: 'ROOM_FULL',
  ALREADY_IN_ROOM: 'ALREADY_IN_ROOM',
  
  // Worker错误
  NO_WORKER_AVAILABLE: 'NO_WORKER_AVAILABLE',
  WORKER_TIMEOUT: 'WORKER_TIMEOUT',
  
  // 通用错误
  INVALID_MESSAGE_FORMAT: 'INVALID_MESSAGE_FORMAT',
  INVALID_PAYLOAD: 'INVALID_PAYLOAD',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  REQUEST_TIMEOUT: 'REQUEST_TIMEOUT',
} as const;
```

### 错误响应格式

```json
{
  "msgType": "gw:error",
  "token": "req-abc123",
  "payload": {
    "code": "ROOM_NOT_FOUND",
    "message": "Room xyz789 does not exist",
    "details": {
      "roomId": "room-xyz789"
    }
  }
}
```

## 消息序列化

### JSON模式（默认）

```typescript
// 发送
socket.send(JSON.stringify(message));

// 接收
const message = JSON.parse(data);
```

### 二进制模式（可选）

```typescript
import msgpack from 'msgpack-lite';

// 发送
socket.send(msgpack.encode(message));

// 接收
const message = msgpack.decode(new Uint8Array(data));
```

## 消息验证

### Schema定义

```typescript
import { z } from 'zod';

export const AuthRequestSchema = z.object({
  token: z.string().min(1),
});

export const JoinRoomRequestSchema = z.object({
  gameType: z.string().min(1),
  options: z.record(z.any()).optional(),
});
```

### 验证流程

```typescript
const parseResult = AuthRequestSchema.safeParse(payload);
if (!parseResult.success) {
  return sendError('INVALID_PAYLOAD', parseResult.error.message);
}
```

## 性能优化

### 消息压缩

对大消息进行压缩：

```typescript
import { gzip } from 'zlib';
import { promisify } from 'util';

const gzipAsync = promisify(gzip);

if (message.length > 1024) {
  const compressed = await gzipAsync(Buffer.from(message));
  socket.send(compressed);
}
```

### 消息批处理

合并多个小消息：

```typescript
const batch = {
  msgType: 'gw:batch',
  payload: {
    messages: [
      { msgType: 'game:event1', payload: {...} },
      { msgType: 'game:event2', payload: {...} },
    ]
  }
};
```

## SDK示例

### 客户端

```typescript
import { Client } from '@roomkit/client';

const client = new Client('ws://localhost:27100');

// 认证
await client.auth('player_token');

// 加入房间
const room = await client.joinOrCreate('poker', {
  name: 'Player1'
});

// 监听消息
room.onMessage('game:player_moved', (payload) => {
  console.log('Player moved:', payload);
});

// 发送消息
room.send('game:move', { x: 10, y: 20 });
```

### 服务器（Worker）

```typescript
export class PokerRoom extends GameRoom<PokerState> {
  onCreate(options: any) {
    // 初始化状态
    this.state = new PokerState();
  }
  
  onJoin(userId: string, options: any) {
    // 玩家加入
    this.state.players.push({ userId, ...options });
  }
  
  onMessage(userId: string, msgType: string, payload: any) {
    if (msgType === 'game:move') {
      // 处理移动
      this.handleMove(userId, payload);
      
      // 广播给所有玩家
      this.broadcast('game:player_moved', {
        userId,
        ...payload
      });
    }
  }
}
```

## 下一步

- [部署配置](./08_deployment.md)
- [开发指南](./09_development.md)

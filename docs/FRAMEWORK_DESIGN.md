# Gateway-Worker 分布式游戏服务器框架

> 版本：v2.0.0  
> 更新日期：2025年12月22日

本框架是一个专为高并发、高可用性设计的分布式游戏服务器解决方案，采用 TypeScript 开发，基于 WebSocket + Redis 实现高效、安全、稳定的消息转发机制。支持多Gateway实例负载均衡和横向扩展。

## ✨ 新特性 (v2.0.0)

- 🚀 **多Gateway支持**：支持多个Gateway实例同时运行，实现真正的负载均衡
- ⚡ **优化的启动脚本**：改进的多服务启动脚本，支持端口冲突检测和健康检查
- 🔧 **环境变量统一**：修复了环境变量命名不一致问题，提升配置体验
- 📊 **负载测试工具**：提供完整的多Gateway负载测试解决方案
- 🐛 **Bug修复**：修复WebSocket服务器创建和连接管理问题

## 设计理念

- **Gateway专注连接管理**：维持客户端WebSocket连接，负责消息路由和转发，不处理业务逻辑
- **Worker专注业务逻辑**：房间管理、游戏逻辑、状态同步  
- **清晰的职责分离**：Gateway不负责鉴权，专注高效的消息桥接
- **双通道RPC机制**：通过`gf:rpc:worker:{workerId}`和`gf:rpc:gateway:{gatewayId}`完成请求响应
- **强大的运维能力**：支持节点管理、房间迁移、统计监控
- **水平扩展能力**：支持多Gateway实例负载均衡

---

## 目录

- [1. 快速开始](#1-快速开始)
- [2. 系统架构](#2-系统架构)
- [3. 核心通信机制](#3-核心通信机制)
- [4. Gateway层设计](#4-gateway层设计)
- [5. Worker层设计](#5-worker层设计)
- [6. 消息协议](#6-消息协议)
- [7. 房间生命周期](#7-房间生命周期)
- [8. 管理与运维](#8-管理与运维)
- [9. 多Gateway部署](#9-多gateway部署)
- [10. 测试与部署](#10-测试与部署)

---

## 1. 快速开始

### 1.1 环境要求

- Node.js >= 18.0.0
- pnpm >= 8.0.0
- Redis 7+
- Docker & Docker Compose (可选)

### 1.2 安装与启动

```bash
# 安装依赖
pnpm install

# 启动 Redis
docker run -d --name gameframe-redis -p 6379:6379 redis:7-alpine

# 单服务启动
pnpm dev

# 多Gateway启动 (推荐)
cd examples/blackjack
./start-simple-multi.sh
```

### 1.3 端口列表

| 服务 | 端口 | 说明 |
|------|------|------|
| Redis | 6379 | 数据存储与消息队列 |
| Gateway-1 WebSocket | 27100 | 主WebSocket连接网关 |
| Gateway-1 Admin API | 27200 | Gateway-1 管理接口 |
| Worker Admin API | 28200 | Worker 管理接口 |
| Gateway-2 WebSocket | 27101 | 备用WebSocket连接网关 |
| Gateway-2 Admin API | 27201 | Gateway-2 管理接口 |

### 1.4 快速测试

```bash
# 负载测试多Gateway
cd examples/blackjack
npx ts-node multi-gateway-test.ts

# 单客户端测试
npx ts-node test-client.ts

# 压力测试
npx ts-node stress-test.ts
```

---

## 2. 系统架构

### 2.1 整体架构

```mermaid
flowchart TB
    subgraph Clients["客户端层"]
        C1[Client A]
        C2[Client B]
        C3[Client C]
        C4[Client D]
    end

    subgraph Gateway["Gateway层 - 连接代理"]
        G1["Gateway-1"]
        G2["Gateway-2"]
        G3["Gateway-3"]
    end

    subgraph Redis["Redis层"]
        R[("Worker注册 | 房间映射 | Pub/Sub通道")]
    end

    subgraph Worker["Worker层 - 业务逻辑"]
        W1["Worker-1<br/>斗地主"]
        W2["Worker-2<br/>象棋"]
        W3["Worker-3<br/>麻将"]
    end

    C1 & C2 <-->|WebSocket| G1
    C3 <-->|WebSocket| G2
    C4 <-->|WebSocket| G3
    
    G1 & G2 & G3 <-->|"gf:rpc:worker:{wid}<br/>gf:rpc:gateway:{gid}<br/>gf:broadcast"| R
    
    R <--> W1 & W2 & W3
```

### 2.2 核心组件职责

| 组件 | 核心职责 | 不负责 |
|------|----------|--------|
| **Gateway** | 维持WebSocket连接、消息路由转发、连接状态管理 | 用户鉴权、业务逻辑、数据持久化 |
| **Worker** | 房间生命周期管理、游戏逻辑处理、状态同步 | 连接管理、消息路由 |
| **Redis** | Worker服务发现、房间路由、消息队列、会话存储 | 业务数据持久化 |

### 2.3 Redis数据结构

**状态存储：**
| Key模式 | 类型 | 说明 |
|---------|------|------|
| `gf:session:{userId}` | Hash | 用户会话(gatewayId, connectionId) |
| `gf:user:{userId}:room` | String | 用户当前房间 |
| `gf:worker:{workerId}` | Hash | Worker注册信息 |
| `gf:room:{roomId}:worker` | String | 房间→Worker映射 |
| `gf:room:{roomId}:members` | Hash | 房间成员列表 |

**通信频道：**
| Channel模式 | 说明 |
|-------------|------|
| `gf:rpc:worker:{workerId}` | **Gateway→Worker 请求通道** |
| `gf:rpc:gateway:{gatewayId}` | **Worker→Gateway 单播响应通道** |
| `gf:broadcast` | **房间广播通道（所有Gateway订阅）** |
| `gf:admin:worker:{workerId}` | Admin→Worker管理命令 |

---

## 3. 核心通信机制

### 3.1 双通道RPC设计

本框架的核心是通过Redis Pub/Sub通道实现Gateway和Worker之间的通信：

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant R as Redis
    participant W as Worker

    Note over G,R: 请求通道
    G->>R: PUBLISH gf:rpc:worker:{workerId}
    R->>W: 订阅接收

    Note over W,R: 单播响应
    W->>R: PUBLISH gf:rpc:gateway:{gatewayId}
    R->>G: 订阅接收
    G->>C: WebSocket响应

    Note over W,R: 广播消息
    W->>R: PUBLISH gf:broadcast
    R->>G: 所有Gateway订阅
    G->>C: 转发给本地用户
```

**三种通道的职责：**
| 通道 | 方向 | 用途 |
|------|------|------|
| `gf:rpc:worker:{workerId}` | Gateway → Worker | 发送请求到指定Worker |
| `gf:rpc:gateway:{gatewayId}` | Worker → Gateway | 单播响应到指定Gateway |
| `gf:broadcast` | Worker → 所有Gateway | 房间广播，各Gateway处理本地用户 |

### 3.2 消息流程详解

**完整的请求-响应流程：**

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant R as Redis
    participant W as Worker
    participant Room as GameRoom
    
    C->>G: 1. WebSocket消息(msgId=3001, 下棋操作)
    G->>G: 2. 解析消息，查找用户所在房间
    G->>R: 3. 查询房间对应Worker
    G->>R: 4. PUBLISH gf:rpc:worker:{workerId}
    R->>W: 5. 订阅消息传递
    W->>Room: 6. room.onMessage(client, msgId, payload)
    Room->>Room: 7. 处理游戏逻辑
    Room->>W: 8. client.send(msgId+1, response)
    W->>R: 9. PUBLISH gf:rpc:gateway:{gatewayId}
    R->>G: 10. 订阅消息传递
    G->>C: 11. WebSocket响应(msgId=3002)
```

### 3.3 通道消息格式

**Gateway → Worker (gf:rpc:worker:{workerId})：**
```typescript
interface GatewayToWorkerMessage {
  type: 'client-message'       // 消息类型
  gatewayId: string            // 来源Gateway
  connectionId: string         // 连接ID
  userId: string               // 用户ID
  roomId: string               // 房间ID
  msgId: number                // 消息类型ID
  payload: any                 // 业务数据
  timestamp: number            // 时间戳
}
```

**Worker → Gateway (gf:rpc:gateway:{gatewayId})：**
```typescript
interface WorkerToGatewayMessage {
  type: 'client-response' | 'room-broadcast' | 'state-notification'
  workerId: string             // 来源Worker
  connectionId?: string        // 目标连接(单播)
  roomId?: string              // 目标房间(广播)
  msgId: number                // 响应消息ID
  payload: any                 // 响应数据
  timestamp: number
}
```

### 3.4 核心实现伪代码

**Gateway端 - 消息转发：**
```
当收到客户端WebSocket消息(connection, msgId, payload):
    // 查找用户所在房间对应的Worker
    workerId = Redis.GET("gf:room:{connection.roomId}:worker")
    
    // 构造转发消息
    message = {
        type: 'client-message',
        gatewayId: this.id,
        connectionId: connection.id,
        userId: connection.userId,
        roomId: connection.roomId,
        msgId: msgId,
        payload: payload,
        timestamp: now()
    }
    
    // 发布到Worker通道
    Redis.PUBLISH("gf:rpc:worker:{workerId}", JSON.stringify(message))
```

**Gateway端 - 接收响应：**
```
初始化时:
    // 订阅本Gateway的响应通道（单播）
    Redis.SUBSCRIBE("gf:rpc:gateway:{this.id}", onDirectMessage)
    
    // 订阅全局广播通道（所有Gateway都订阅）
    Redis.SUBSCRIBE("gf:broadcast", onBroadcastMessage)

当收到直接消息(message):  // gf:rpc:gateway:{gatewayId}
    switch message.type:
        case 'client-response':
            // 单播响应给指定客户端
            connection = connections.get(message.connectionId)
            connection.send(message.msgId, message.payload)
                    
        case 'state-notification':
            // 处理状态变更通知(用户加入/离开等)
            updateLocalState(message)

当收到广播消息(message):  // gf:broadcast
    // 所有Gateway都会收到，只处理本Gateway上的用户
    members = Redis.HGETALL("gf:room:{message.roomId}:members")
    for each member in members:
        if member.gatewayId == this.id:
            // 检查是否需要排除发送者
            if message.excludeUserId and member.userId == message.excludeUserId:
                continue
            connection = connections.get(member.connectionId)
            connection.send(message.msgId, message.payload)
```

**Worker端 - 消息处理：**
```
初始化时:
    // 订阅本Worker的请求通道
    Redis.SUBSCRIBE("gf:rpc:worker:{this.id}", onMessage)

当收到Gateway请求(message):
    // 获取或创建Client代理
    client = getOrCreateClientProxy(message)
    
    // 获取房间实例
    room = rooms.get(message.roomId)
    if not room:
        client.sendError(message.msgId, 'ROOM_NOT_FOUND')
        return
    
    // 调用房间消息处理
    room.onMessage(client, message.msgId, message.payload)
```

**Worker端 - Client代理：**
```
class ClientProxy:
    userId, connectionId, gatewayId, roomId, workerId
    
    // 发送响应给客户端
    send(msgId, payload):
        message = {
            type: 'client-response',
            workerId: this.workerId,
            connectionId: this.connectionId,
            msgId: msgId,
            payload: payload,
            timestamp: now()
        }
        Redis.PUBLISH("gf:rpc:gateway:{this.gatewayId}", JSON.stringify(message))
    
    // 广播给房间其他玩家
    broadcast(msgId, payload, excludeSelf = true):
        message = {
            type: 'room-broadcast',
            workerId: this.workerId,
            roomId: this.roomId,
            excludeUserId: excludeSelf ? this.userId : null,
            msgId: msgId,
            payload: payload,
            timestamp: now()
        }
        Redis.PUBLISH("gf:broadcast", JSON.stringify(message))
```

---

## 4. Gateway层设计

### 4.1 核心职责

Gateway作为连接代理层，专注于：
- **连接管理**：维护WebSocket连接池
- **消息路由**：根据roomId将消息转发到对应Worker
- **状态同步**：接收Worker通知，更新本地连接状态

### 4.2 连接状态机

```mermaid
stateDiagram-v2
    [*] --> Connected: WebSocket连接建立
    Connected --> Authenticating: 发送AUTH_REQ
    Authenticating --> Identified: Worker鉴权成功
    Authenticating --> Connected: 鉴权失败(可重试)
    Identified --> InRoom: 加入房间成功
    InRoom --> Identified: 离开房间
    Identified --> Disconnected: 断开连接
    InRoom --> Disconnected: 断开连接
    Connected --> Disconnected: 超时/错误
    Disconnected --> [*]
```

**连接结构：**
```typescript
interface Connection {
  id: string              // 连接唯一ID（Gateway生成）
  userId?: string         // 用户ID（Worker鉴权后返回）
  currentRoom?: string    // 当前房间ID
  status: 'connected' | 'authenticating' | 'identified' | 'in-room' | 'disconnected'
  lastActivity: number
}
```

### 4.3 用户鉴权流程

Gateway不负责鉴权逻辑，鉴权由Worker处理。用户连接后发送鉴权请求，Gateway转发到Worker，Worker验证后返回用户信息：

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant R as Redis
    participant W as Worker
    
    C->>G: WebSocket连接
    G->>G: 创建Connection(status=connected)
    G-->>C: 连接成功
    
    C->>G: AUTH_REQ { token: "xxx" }
    G->>G: connection.status = 'authenticating'
    G->>R: PUBLISH gf:rpc:worker:{wid}
    R->>W: AUTH_REQ转发
    
    W->>W: 验证token，解析用户信息
    W->>R: PUBLISH gf:rpc:gateway:{gid}
    R->>G: AUTH_RES { success, userId, ... }
    
    G->>R: 原子写入session(踢旧连接)
    G->>G: connection.userId = userId
    G-->>C: AUTH_RES { success: true }
```

**Gateway处理鉴权请求：**
```
handleAuthRequest(connection, payload):
    if connection.status != 'connected':
        connection.send(AUTH_RES, { success: false, error: 'INVALID_STATE' })
        return
    
    connection.status = 'authenticating'
    
    // 选择一个Worker处理鉴权
    workerId = selectAuthWorker()
    
    // 转发鉴权请求到Worker
    Redis.PUBLISH("gf:rpc:worker:{workerId}", {
        type: 'auth',
        requestId: generateRequestId(),
        gatewayId: this.id,
        connectionId: connection.id,
        payload: {
            token: payload.token,
            deviceId: payload.deviceId,
            clientInfo: payload.clientInfo
        }
    })
```

**Gateway处理鉴权响应（含重复登录处理）：**
```
handleAuthResponse(message):
    connection = connections.get(message.connectionId)
    if not connection:
        return
    
    if not message.success:
        connection.status = 'connected'  // 重置状态，允许重试
        connection.send(AUTH_RES, { success: false, error: message.error })
        return
    
    userId = message.userId
    sessionKey = "gf:session:{userId}"
    
    // ⚡ 原子操作：读取旧session + 写入新session
    // 使用Lua脚本保证原子性，解决并发竞态问题
    oldSession = Redis.eval('''
        local old_gateway = redis.call("HGET", KEYS[1], "gatewayId")
        local old_conn = redis.call("HGET", KEYS[1], "connectionId")
        redis.call("HMSET", KEYS[1], 
            "gatewayId", ARGV[1],
            "connectionId", ARGV[2],
            "connectedAt", ARGV[3])
        redis.call("EXPIRE", KEYS[1], 86400)
        if old_gateway then
            return {old_gateway, old_conn}
        end
        return nil
    ''', [sessionKey], [this.id, connection.id, now()])
    
    // 如果有旧session，异步踢掉（不阻塞当前流程）
    if oldSession:
        [oldGatewayId, oldConnectionId] = oldSession
        if oldGatewayId == this.id:
            // 旧连接在本Gateway，直接踢
            kickLocalConnection(oldConnectionId, 'duplicate-login')
        else:
            // 旧连接在其他Gateway，发消息踢
            Redis.PUBLISH("gf:rpc:gateway:{oldGatewayId}", {
                type: 'kick-connection',
                connectionId: oldConnectionId,
                reason: 'duplicate-login'
            })
    
    // 更新连接状态并响应客户端
    connection.userId = userId
    connection.status = 'identified'
    connection.send(AUTH_RES, { 
        success: true, 
        userId: userId,
        serverTime: now() 
    })
```

**Worker鉴权处理：**
```
// Worker收到鉴权请求，只负责验证token，不关心连接去重
handleAuthRequest(message):
    token = message.payload.token
    
    // 验证token（调用业务鉴权服务或本地验证）
    authResult = authService.verifyToken(token)
    
    // 返回结果给Gateway
    Redis.PUBLISH("gf:rpc:gateway:{message.gatewayId}", {
        type: 'auth-response',
        requestId: message.requestId,
        connectionId: message.connectionId,
        success: authResult.valid,
        userId: authResult.userId,        // 鉴权成功时返回
        userData: authResult.userData,    // 可选的用户附加信息
        error: authResult.error           // 鉴权失败时返回
    })
```

### 4.4 重复登录处理

**设计原则：**
- **Gateway层负责连接去重**，Worker无感知
- **最后连接胜出**：新连接覆盖旧连接，旧连接被踢下线
- **原子操作**：使用Redis Lua脚本避免竞态条件

**并发场景处理：**
```
场景：用户A同时在Gateway-1和Gateway-2发起鉴权

时间线：
T1: Gateway-1收到AUTH_RES，执行Lua脚本写入session
T2: Gateway-2收到AUTH_RES，执行Lua脚本写入session（覆盖）
T3: Gateway-2的Lua返回旧session信息(Gateway-1的连接)
T4: Gateway-2发消息让Gateway-1踢掉旧连接

结果：Gateway-2的连接成功，Gateway-1的连接被踢
Worker全程不感知，只是正常处理了两次鉴权请求
```

**踢人处理：**
```
// Gateway收到踢人消息
handleKickConnection(message):
    connection = connections.get(message.connectionId)
    if connection:
        // 通知客户端被踢原因
        connection.send(KICK_NOTIFY, { reason: message.reason })
        // 关闭连接
        connection.close()
        // 清理本地状态
        connections.delete(message.connectionId)
```

> **设计说明**：
> - Gateway完全不理解token的格式和验证逻辑，只负责转发
> - Worker只负责验证token，不关心用户有几个连接
> - 连接去重完全在Gateway层通过Redis原子操作完成
> - 踢人是异步的，不阻塞新连接的建立

### 4.5 消息路由逻辑

```
当收到客户端消息(connection, msgId, payload):
    
    // 鉴权消息: 转发到Worker处理
    if msgId == AUTH_REQ (1001):
        handleAuthRequest(connection, payload)  // 转发到Worker鉴权
        return
    
    // 心跳消息: Gateway直接处理
    if msgId == HEARTBEAT (1003):
        connection.send(HEARTBEAT_ACK, { timestamp: payload.timestamp, serverTime: now() })
        return
    
    // 未鉴权的连接，拒绝其他消息
    if connection.status != 'identified' and connection.status != 'in-room':
        sendError(connection, 'NOT_AUTHENTICATED')
        return
    
    // 房间管理消息(2000-2999): Gateway处理后转发
    if msgId in [2001, 2003, 2005, ...]:
        handleRoomManagement(connection, msgId, payload)
        return
    
    // 游戏逻辑消息(3000+): 直接转发到Worker
    if connection.currentRoom:
        forwardToWorker(connection, msgId, payload)
    else:
        sendError(connection, 'NOT_IN_ROOM')
```

### 4.6 房间路由

**创建房间流程：**
```
handleCreateRoom(connection, gameType, config):
    // 1. 选择合适的Worker（负载均衡）
    workerId = selectWorker(gameType)
    
    // 2. 生成房间ID
    roomId = generateRoomId()
    
    // 3. 注册房间映射
    Redis.SET("gf:room:{roomId}:worker", workerId)
    
    // 4. 转发创建请求到Worker
    forwardToWorker(workerId, CREATE_ROOM, { roomId, gameType, config })
```

**加入房间流程：**
```
handleJoinRoom(connection, roomId):
    // 1. 查询房间所在Worker
    workerId = Redis.GET("gf:room:{roomId}:worker")
    if not workerId:
        sendError(connection, 'ROOM_NOT_FOUND')
        return
    
    // 2. 转发加入请求
    forwardToWorker(workerId, JOIN_ROOM, { 
        roomId, 
        userId: connection.userId,
        gatewayId: this.id,
        connectionId: connection.id
    })
```

---

## 5. Worker层设计

### 5.1 核心职责

Worker专注于游戏业务逻辑：
- **房间管理**：创建、销毁房间实例
- **游戏逻辑**：处理玩家操作，维护游戏状态
- **状态同步**：广播状态变化，通知Gateway

### 5.2 房间生命周期

参考Colyseus设计，提供完整的生命周期钩子：

```typescript
abstract class GameRoom {
  // 生命周期钩子
  onAuth(client, options): Promise<boolean>   // 验证玩家
  onCreate(options): Promise<void>            // 房间创建
  onJoin(client, options): Promise<void>      // 玩家加入
  onLeave(client, reason): Promise<void>      // 玩家离开
  onMessage(client, msgId, payload): void     // 消息处理
  onDispose(): Promise<void>                  // 房间销毁
}
```

**状态流转：**
```
CREATING ──► WAITING ──► ACTIVE ──► ENDING ──► DISPOSED
                │           │
                │           ▼
                │        PAUSED (玩家不足)
                │           │
                └───────────┘
```

### 5.3 消息处理示例

```
class ChessRoom extends GameRoom:
    
    onMessage(client, msgId, payload):
        switch msgId:
            case 3001:  // 下棋
                handleMove(client, payload)
            case 3003:  // 聊天
                handleChat(client, payload)
            case 3005:  // 认输
                handleSurrender(client, payload)
    
    handleMove(client, payload):
        { from, to } = payload
        
        // 验证操作合法性
        if currentPlayer != client.userId:
            client.sendError(3001, 'NOT_YOUR_TURN')
            return
            
        if not isValidMove(from, to):
            client.sendError(3001, 'INVALID_MOVE')
            return
        
        // 执行操作
        makeMove(from, to)
        
        // 响应操作者
        client.sendSuccess(3001, { move: {from, to}, gameState })
        
        // 广播给其他玩家
        client.broadcast(3002, { 
            playerId: client.userId, 
            move: {from, to}, 
            gameState 
        })
        
        // 检查游戏结束
        if isGameOver():
            broadcast(3010, { winner: getWinner() })
```

### 5.4 状态通知机制

Worker需要主动通知Gateway关键状态变化：

```
// 玩家加入房间后通知Gateway
notifyPlayerJoined(userId, roomId):
    gatewayId = Redis.HGET("gf:session:{userId}", "gatewayId")
    
    notification = {
        type: 'user-joined-room',
        workerId: this.id,
        userId: userId,
        roomId: roomId,
        timestamp: now()
    }
    
    Redis.PUBLISH("gf:rpc:gateway:{gatewayId}", notification)

// 玩家离开房间后通知Gateway
notifyPlayerLeft(userId, roomId, reason):
    gatewayId = Redis.HGET("gf:session:{userId}", "gatewayId")
    
    notification = {
        type: 'user-left-room',
        workerId: this.id,
        userId: userId,
        roomId: roomId,
        reason: reason,  // 'voluntary' | 'disconnected' | 'kicked'
        timestamp: now()
    }
    
    Redis.PUBLISH("gf:rpc:gateway:{gatewayId}", notification)
    
    // 清理Redis状态
    Redis.Pipeline:
        DEL "gf:user:{userId}:room"
        HDEL "gf:room:{roomId}:members" userId
    .exec()
```

---

## 6. 消息协议

### 6.1 消息格式

**二进制消息头（16字节）：**
```
┌─────────────┬─────────────┬─────────────┬─────────────┐
│ Magic(4B)   │ Version(2B) │ MsgType(2B) │ Flags(4B)   │
├─────────────┴─────────────┴─────────────┴─────────────┤
│                     Length(4B)                        │
├───────────────────────────────────────────────────────┤
│                     Payload...                        │
└───────────────────────────────────────────────────────┘
```

### 6.2 消息类型分类

| 类别 | ID范围 | 说明 | 处理方 |
|------|--------|------|--------|
| SYSTEM | 1000-1999 | 鉴权、心跳 | 鉴权→Worker，心跳→Gateway |
| ROOM_MGMT | 2000-2999 | 创建/加入/离开房间 | Gateway + Worker |
| GAME_LOGIC | 3000-3999 | 游戏操作 | Worker |
| STATE_SYNC | 4000-4999 | 状态同步广播 | Worker |
| ADMIN | 9000-9999 | 管理命令 | Admin |

### 6.3 核心消息定义

**系统消息：**
```
1001 AUTH_REQ        { token, deviceId, platform, clientInfo? }
1002 AUTH_RES        { success, userId?, error?, serverTime }
1003 HEARTBEAT       { timestamp }
1004 HEARTBEAT_ACK   { timestamp, serverTime }
1005 KICK_NOTIFY     { reason }  // 被踢下线通知（如重复登录）
```

**房间管理：**
```
2001 CREATE_ROOM_REQ   { roomId?, gameType, maxPlayers, config }
2002 CREATE_ROOM_RES   { success, roomId, workerId }
2003 JOIN_ROOM_REQ     { roomId, password? }
2004 JOIN_ROOM_RES     { success, roomInfo, players }
2005 LEAVE_ROOM_REQ    { roomId }
2006 LEAVE_ROOM_RES    { success }
2009 JOIN_OR_CREATE_REQ { roomId, gameType, maxPlayers, config, waitTimeout? }
2010 JOIN_OR_CREATE_RES { success, created, roomInfo, players, error? }
```

> **joinOrCreate 说明**：
> - `roomId`: 必须指定房间ID，用于识别同一房间
> - `created`: true 表示新创建，false 表示加入已有房间
> - `waitTimeout`: 等待超时时间（毫秒），默认5000ms
> - 并发请求时：第一个请求创建房间，其他请求等待创建完成后自动加入

**游戏逻辑（示例）：**
```
3001 PLAYER_ACTION     { actionType, actionData }
3002 ACTION_RESULT     { success, newState }
3003 CHAT_MESSAGE      { message }
3004 CHAT_BROADCAST    { userId, message, timestamp }
```

**状态同步：**
```
4001 STATE_FULL        { roomId, state, version }
4002 STATE_DELTA       { roomId, changes, version }
4003 PLAYER_JOINED     { userId, playerInfo }
4004 PLAYER_LEFT       { userId, reason }
```

---

## 7. 房间生命周期

### 7.1 完整生命周期

```mermaid
stateDiagram-v2
    [*] --> CREATING: Worker接收创建请求
    CREATING --> WAITING: onCreate()成功
    
    WAITING --> ACTIVE: 达到最小玩家数
    WAITING --> DISPOSED: 超时无人加入
    
    ACTIVE --> ACTIVE: onJoin() / onLeave()
    ACTIVE --> PAUSED: 玩家不足
    ACTIVE --> ENDING: 游戏结束
    
    PAUSED --> ACTIVE: 玩家重新加入
    PAUSED --> DISPOSED: 超时
    
    ENDING --> DISPOSED: onDispose()
    
    DISPOSED --> [*]
```

**生命周期钩子调用时机：**

| 钩子 | 触发时机 | 主要职责 |
|------|----------|----------|
| `onCreate` | 房间创建时 | 初始化配置和游戏状态 |
| `onAuth` | 玩家请求加入前 | 验证玩家资格 |
| `onJoin` | 玩家加入成功后 | 添加玩家、广播通知 |
| `onLeave` | 玩家离开时 | 清理状态、通知Gateway |
| `onMessage` | 收到游戏消息时 | 处理游戏逻辑 |
| `onDispose` | 房间销毁前 | 清理资源、移除Redis数据 |

### 7.2 生命周期钩子实现

```
class GameRoom:
    autoDispose = true  // 默认开启自动销毁
    
    onCreate(options):
        this.maxPlayers = options.maxPlayers
        this.gameType = options.gameType
        this.state = WAITING
        initializeGameState()
    
    onAuth(client, options):
        if this.state == DISPOSED: return false
        if this.players.size >= this.maxPlayers: return false
        if this.isPrivate and options.password != this.password: return false
        return true
    
    onJoin(client, options):
        // 添加玩家
        player = createPlayer(client)
        this.players.set(client.userId, player)
        
        // 通知Gateway（单播到用户所在Gateway）
        notifyGateway('user-joined-room', { userId, roomId, playerInfo })
        
        // 广播给其他玩家
        broadcast('PLAYER_JOINED', { playerInfo }, excludeUserId: client.userId)
        
        // 发送当前状态给新玩家
        client.send('STATE_FULL', { state: getGameState() })
        
        // 检查是否可以开始游戏
        if this.players.size >= this.minPlayers:
            this.state = ACTIVE
            onGameStart()
    
    onLeave(client, reason):
        // 清理玩家
        this.players.delete(client.userId)
        
        // 通知Gateway（单播到用户所在Gateway）
        notifyGateway('user-left-room', { userId, roomId, reason })
        
        // 清理Redis状态
        cleanupUserState(client.userId, this.roomId)
        
        // 广播给其他玩家
        broadcast('PLAYER_LEFT', { userId, reason })
        
        // 检查房间状态
        if this.players.size == 0 and this.autoDispose:
            dispose()  // 自动销毁空房间
        else if this.players.size < this.minPlayers:
            this.state = PAUSED
    
    onDispose():
        this.state = DISPOSED
        
        // 如果还有玩家（强制关闭场景），通知他们
        if this.players.size > 0:
            affectedUsers = Array.from(this.players.keys())
            
            // 广播房间关闭（通过gf:broadcast通知所有Gateway）
            broadcast('ROOM_CLOSING', { reason: 'disposed' })
            
            // 通知所有相关Gateway清理状态
            for userId in affectedUsers:
                notifyGateway('user-left-room', { 
                    userId, 
                    roomId, 
                    reason: 'room-disposed' 
                })
        
        // 清理Redis房间数据
        Redis.Pipeline:
            DEL "gf:room:{roomId}:worker"
            DEL "gf:room:{roomId}:members"
            DEL "gf:room:{roomId}:state"
            SREM "gf:rooms:all" roomId
            SREM "gf:rooms:{gameType}" roomId
        .exec()
```

**状态一致性保证：**

无论是用户主动离开、断线、被踢还是房间销毁，都需要保证Gateway和Redis的状态一致：

```
// Worker端统一的状态清理流程
cleanupUserState(userId, roomId):
    // 1. 通知Gateway更新连接状态
    notifyGateway('user-left-room', { userId, roomId, reason })
    
    // 2. 原子清理Redis
    Redis.Pipeline:
        DEL "gf:user:{userId}:room"
        HDEL "gf:room:{roomId}:members" userId
    .exec()

// Gateway端处理状态通知
当收到 'user-left-room' 通知(message):
    connection = getConnectionByUserId(message.userId)
    if connection:
        connection.currentRoom = null
        connection.status = 'authenticated'
        
        // 更新Redis连接状态
        Redis.HSET("gf:connection:{connId}", { roomId: '', status: 'authenticated' })
        
        // 如果是房间销毁导致的，通知客户端
        if message.reason == 'room-disposed':
            connection.send('ROOM_CLOSED', { roomId, reason: 'disposed' })
```

---

## 8. 多Gateway部署

### 8.1 多Gateway架构优势

- **负载均衡**：多个Gateway实例分担客户端连接负载
- **高可用性**：单个Gateway故障不影响其他实例
- **水平扩展**：根据流量增长动态添加Gateway实例
- **地理分布**：不同地区部署Gateway降低延迟

### 8.2 启动多Gateway

使用提供的启动脚本快速部署多Gateway集群：

```bash
cd examples/blackjack
./start-simple-multi.sh
```

该脚本会自动启动：
- Gateway-1：WebSocket端口27100，Admin API端口27200
- Gateway-2：WebSocket端口27101，Admin API端口27201  
- Worker：Admin API端口28200

### 8.3 负载均衡配置

**方法1：客户端随机连接**
```javascript
const gateways = [
  'ws://localhost:27100',
  'ws://localhost:27101'
];

const url = gateways[Math.floor(Math.random() * gateways.length)];
const ws = new WebSocket(url);
```

**方法2：Nginx负载均衡**
```nginx
upstream gateway_cluster {
    server localhost:27100;
    server localhost:27101;
}

server {
    listen 80;
    location /ws {
        proxy_pass http://gateway_cluster;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

### 8.4 健康检查

监控各Gateway实例健康状态：

```bash
# 检查Gateway-1
curl http://localhost:27200/admin/health

# 检查Gateway-2  
curl http://localhost:27201/admin/health

# 检查Worker
curl http://localhost:28200/admin/health
```

### 8.5 性能测试

运行负载测试验证多Gateway性能：

```bash
cd examples/blackjack
npx ts-node multi-gateway-test.ts
```

测试配置：
- 总连接数：100（每个Gateway 50个）
- 每客户端消息数：3条
- 验证负载均衡分布

### 8.6 监控指标

关键指标监控：

```bash
# Gateway连接数分布
curl http://localhost:27200/admin/status | jq '.connections.count'
curl http://localhost:27201/admin/status | jq '.connections.count'

# 总体负载均衡比例
curl -s http://localhost:27200/admin/metrics | jq '.connections_total'
curl -s http://localhost:27201/admin/metrics | jq '.connections_total'
```

### 8.7 故障切换

Gateway实例故障时的处理：

1. **检测故障**：健康检查失败
2. **停止路由**：从负载均衡器移除故障实例
3. **客户端重连**：断开的客户端重连到健康实例
4. **恢复服务**：修复故障实例后重新加入集群

---

## 9. 管理与运维

### 9.1 节点管理

**Worker排空下线：**
```
drainWorker(workerId):
    // 1. 标记为排空状态（不接受新房间）
    Redis.HSET("gf:worker:{workerId}", "status", "draining")
    
    // 2. 获取当前房间列表
    rooms = getWorkerRooms(workerId)
    
    // 3. 迁移房间到其他Worker
    for room in rooms:
        targetWorker = selectHealthyWorker(room.gameType)
        migrateRoom(room.roomId, workerId, targetWorker)
    
    // 4. 确认迁移完成后下线
    waitUntil rooms.isEmpty()
    Redis.HSET("gf:worker:{workerId}", "status", "offline")
```

**房间迁移：**
```
migrateRoom(roomId, sourceWorker, targetWorker):
    // 1. 在源Worker创建快照
    snapshot = sendAdminCommand(sourceWorker, 'CREATE_SNAPSHOT', roomId)
    
    // 2. 在目标Worker恢复
    sendAdminCommand(targetWorker, 'RESTORE_SNAPSHOT', snapshot)
    
    // 3. 更新路由
    Redis.SET("gf:room:{roomId}:worker", targetWorker)
    
    // 4. 通知客户端（可选，透明迁移）
    notifyRoomMigration(roomId, targetWorker)
    
    // 5. 清理源Worker
    sendAdminCommand(sourceWorker, 'DESTROY_ROOM', roomId)
```

### 8.2 Admin API

框架提供了完整的 HTTP Admin API 用于管理和监控。

**Gateway Admin API (端口 18081):**

| 接口 | 方法 | 说明 |
|------|------|------|
| `/admin/health` | GET | 健康检查 |
| `/admin/status` | GET | 系统状态（连接数、内存、运行时间等） |
| `/admin/connections` | GET | 所有连接列表 |
| `/admin/connections/:id` | GET | 连接详情 |
| `/admin/connections/:id/disconnect` | POST | 强制断开连接 |
| `/admin/ratelimit/stats` | GET | 限流统计 |
| `/admin/redis/status` | GET | Redis 连接状态 |
| `/admin/users` | GET | 用户列表 |
| `/admin/users/:id` | GET | 用户详情 |
| `/admin/users/:id/kick` | POST | 踢出用户 |
| `/admin/broadcast` | POST | 广播消息 |
| `/admin/metrics` | GET | 指标数据 |

**示例：获取 Gateway 状态**
```bash
curl http://localhost:27200/admin/status
```

**Worker Admin API (端口 28200):**

| 接口 | 方法 | 说明 |
|------|------|------|
| `/admin/health` | GET | 健康检查 |
| `/admin/status` | GET | 系统状态（房间数、熔断器状态等） |
| `/admin/rooms` | GET | 房间列表 |
| `/admin/rooms/:id` | GET | 房间详情 |
| `/admin/rooms/:id/close` | POST | 关闭房间 |
| `/admin/rooms/:id/kick/:userId` | POST | 踢出玩家 |
| `/admin/rooms/:id/snapshot` | POST | 创建房间快照（用于迁移） |
| `/admin/rooms/restore` | POST | 从快照恢复房间 |
| `/admin/rooms/:id/cleanup` | POST | 清理迁移后的源房间 |
| `/admin/circuit-breaker` | GET | 熔断器状态 |
| `/admin/circuit-breaker/reset` | POST | 重置熔断器 |
| `/admin/circuit-breaker/trip` | POST | 手动触发熔断 |
| `/admin/redis/status` | GET | Redis 连接状态 |
| `/admin/game-types` | GET | 已注册游戏类型 |
| `/admin/metrics` | GET | 指标数据 |
| `/admin/drain` | POST | 优雅下线（不再接受新房间） |
| `/admin/resume` | POST | 恢复服务 |
| `/admin/migrate` | POST | 发起房间迁移 |
| `/admin/migrate/:id/status` | GET | 获取迁移状态 |
| `/admin/migrate/active` | GET | 获取所有活跃迁移 |

**示例：优雅下线 Worker**
```bash
# 1. 标记为 draining 状态
curl -X POST http://localhost:28200/admin/drain

# 2. 等待房间清空
curl http://localhost:28200/admin/status | jq '.rooms.count'

# 3. 确认房间为0后停止服务
```

**示例：迁移房间**
```bash
# 1. 创建房间快照
curl -X POST http://localhost:28200/admin/rooms/room-123/snapshot

# 2. 将快照发送到目标 Worker 恢复
curl -X POST http://localhost:28201/admin/rooms/restore \
  -H "Content-Type: application/json" \
  -d '{"snapshot": {...}}'

# 3. 清理源 Worker 上的房间
curl -X POST http://localhost:28200/admin/rooms/room-123/cleanup
```

### 8.3 熔断与限流

高并发场景下需要在Gateway和Worker层实现保护机制：

**Gateway层限流：**
```
class GatewayRateLimiter:
    // 连接限流
    maxConnections = 10000              // 最大连接数
    connectionRateLimit = 100/s         // 连接建立速率
    
    // 消息限流（per connection）
    messageRateLimit = 50/s             // 每连接每秒消息数
    messageBurstLimit = 100             // 突发消息上限
    
    // 全局消息限流
    globalMessageRateLimit = 50000/s    // 全局消息速率
    
    onNewConnection(socket):
        if currentConnections >= maxConnections:
            socket.close(4029, 'SERVER_FULL')
            return
        
        if connectionRate > connectionRateLimit:
            socket.close(4029, 'RATE_LIMITED')
            return
        
        accept(socket)
    
    onMessage(connection, message):
        // 检查单连接速率
        if connection.messageRate > messageRateLimit:
            connection.send('RATE_LIMITED', { retryAfter: 1000 })
            return DROP
        
        // 检查全局速率
        if globalMessageRate > globalMessageRateLimit:
            connection.send('SERVER_BUSY', { retryAfter: 500 })
            return DROP
        
        return FORWARD
```

**Worker层熔断：**
```
class WorkerCircuitBreaker:
    // 熔断状态
    state = CLOSED  // CLOSED | OPEN | HALF_OPEN
    
    // 熔断阈值
    failureThreshold = 10       // 连续失败次数触发熔断
    successThreshold = 5        // 半开状态成功次数恢复
    openTimeout = 30000         // 熔断持续时间(ms)
    
    // 过载保护
    maxPendingMessages = 1000   // 最大待处理消息数
    maxRoomsPerWorker = 500     // 最大房间数
    
    onMessage(message):
        // 检查熔断状态
        if state == OPEN:
            if now() - lastOpenTime > openTimeout:
                state = HALF_OPEN
            else:
                return reject('CIRCUIT_OPEN')
        
        // 检查过载
        if pendingMessages.size > maxPendingMessages:
            metrics.increment('overload_reject')
            return reject('WORKER_OVERLOADED')
        
        try:
            result = processMessage(message)
            onSuccess()
            return result
        catch error:
            onFailure(error)
            throw error
    
    onSuccess():
        consecutiveFailures = 0
        if state == HALF_OPEN:
            successCount++
            if successCount >= successThreshold:
                state = CLOSED
    
    onFailure(error):
        consecutiveFailures++
        if consecutiveFailures >= failureThreshold:
            state = OPEN
            lastOpenTime = now()
            // 通知Admin系统
            notifyAdmin('CIRCUIT_OPEN', { workerId, error })
```

**背压机制：**
```
// Worker向Gateway反馈负载状态
class BackpressureManager:
    
    checkLoad():
        load = calculateLoad()  // CPU、内存、队列深度
        
        if load > 0.9:
            // 高负载：通知Gateway减少流量
            broadcastLoadStatus('HIGH', { 
                workerId, 
                acceptNewRooms: false,
                throttleRate: 0.5 
            })
        else if load > 0.7:
            // 中等负载：警告
            broadcastLoadStatus('MEDIUM', { workerId })
        else:
            broadcastLoadStatus('NORMAL', { workerId })
    
    // Gateway收到负载状态后调整路由
    // 避免向高负载Worker分配新房间
```

**优雅降级策略：**
```
降级级别:
    L0 正常:     全部功能可用
    L1 轻度降级: 关闭非核心功能（如聊天、表情）
    L2 中度降级: 限制新房间创建，只允许加入现有房间
    L3 重度降级: 只处理心跳，拒绝新业务请求
    L4 熔断:     拒绝所有请求，返回服务不可用

触发条件:
    - CPU > 80% → L1
    - CPU > 90% 或 消息队列 > 500 → L2
    - 连续错误 > 10 次 → L3
    - 依赖服务(Redis)不可用 → L4
```

### 8.3 监控指标

**Prometheus 端点：**

Gateway 和 Worker 都提供了 `/metrics` 端点，返回 Prometheus 格式的指标数据。

```bash
# 获取 Gateway 指标
curl http://localhost:27200/metrics

# 获取 Worker 指标
curl http://localhost:28200/metrics
```

**Gateway 指标：**
```
# 连接指标
gateway_connections_total{status="connected|disconnected|auth_success|auth_failed"}
gateway_connections_current
gateway_connections_authenticated
gateway_connection_duration_seconds_bucket

# 消息指标
gateway_messages_received_total{msg_type}
gateway_messages_sent_total{msg_type}
gateway_message_processing_seconds_bucket

# 速率限制指标
gateway_rate_limit_rejections_total{type="global|per_connection"}

# 错误指标
gateway_ws_errors_total{error_type}

# 系统指标
gateway_uptime_seconds
gateway_memory_usage_bytes{type="heap_used|heap_total|rss|external"}
```

**Worker 指标：**
```
# 房间指标
worker_rooms_total{game_type,status="created|disposed|migrated"}
worker_rooms_current
worker_rooms_active
worker_rooms_by_type{game_type}
worker_room_lifetime_seconds_bucket

# 玩家指标
worker_players_total{action="joined|left"}
worker_players_current
worker_players_per_room_bucket
worker_player_session_duration_seconds_bucket

# 消息处理指标
worker_messages_processed_total{msg_type,status}
worker_message_processing_seconds_bucket
worker_message_errors_total{msg_type,error_type}

# 熔断器指标
worker_circuit_breaker_state (0=closed, 1=half-open, 2=open)
worker_circuit_breaker_trips_total{reason}
worker_circuit_breaker_resets_total{type}
worker_pending_requests

# 迁移指标
worker_migrations_total{direction="incoming|outgoing"}
worker_migrations_successful_total{direction}
worker_migrations_failed_total{direction,reason}
worker_migration_duration_seconds_bucket

# 系统指标
worker_uptime_seconds
worker_memory_usage_bytes{type}
worker_cpu_usage_percent
```

**Prometheus 配置示例：**
```yaml
# prometheus.yml
scrape_configs:
  - job_name: 'gateway'
    static_configs:
      - targets: ['gateway:18081']
    metrics_path: /metrics
    scrape_interval: 15s

  - job_name: 'worker'
    static_configs:
      - targets: ['worker:18082']
    metrics_path: /metrics
    scrape_interval: 15s
```

### 8.4 告警规则

```
告警规则示例:
    - 连接数 > 90%容量 → Warning
    - 响应时间P99 > 100ms → Warning
    - Worker离线 → Critical
    - Redis连接失败 → Critical
    - 内存使用 > 80% → Warning
```

---

## 10. 测试与部署

### 9.1 测试策略

| 测试类型 | 工具 | 覆盖范围 |
|---------|------|----------|
| 单元测试 | Jest | 房间逻辑、消息处理 |
| 集成测试 | TestContainers | Gateway-Worker通信 |
| 负载测试 | Artillery | 并发连接、消息吞吐 |
| 混沌测试 | 自定义 | 节点故障、网络分区 |

### 9.2 部署架构

```
                    ┌─────────────┐
                    │ Load Balancer│
                    └──────┬──────┘
                           │
         ┌─────────────────┼─────────────────┐
         ▼                 ▼                 ▼
    ┌─────────┐       ┌─────────┐       ┌─────────┐
    │Gateway-1│       │Gateway-2│       │Gateway-3│
    └────┬────┘       └────┬────┘       └────┬────┘
         │                 │                 │
         └─────────────────┼─────────────────┘
                           │
                    ┌──────┴──────┐
                    │ Redis Cluster│
                    └──────┬──────┘
                           │
         ┌─────────────────┼─────────────────┐
         ▼                 ▼                 ▼
    ┌─────────┐       ┌─────────┐       ┌─────────┐
    │Worker-1 │       │Worker-2 │       │Worker-3 │
    └─────────┘       └─────────┘       └─────────┘
```

### 9.3 扩容策略

```
Gateway扩容:
    - 无状态，直接添加实例
    - 负载均衡器自动分发新连接

Worker扩容:
    - 新Worker注册到Redis
    - 新房间自动分配到新Worker
    - 可选：迁移部分房间实现负载均衡
```

---

## 总结

### 核心设计要点

1. **双通道RPC机制**
   - `gf:rpc:worker:{workerId}`: Gateway→Worker请求
   - `gf:rpc:gateway:{gatewayId}`: Worker→Gateway响应
   - 通过Redis Pub/Sub实现高效可靠的消息传递

2. **清晰的职责分离**
   - Gateway: 连接管理 + 消息路由
   - Worker: 业务逻辑 + 状态管理
   - Redis: 服务发现 + 消息队列

3. **完整的状态同步**
   - Worker主动通知Gateway状态变化
   - Redis原子操作保证数据一致性
   - 双向通信确保状态同步

4. **Colyseus风格的房间生命周期**
   - onCreate/onJoin/onLeave/onDispose
   - 清晰的状态机管理
   - 完善的清理机制

### 消息流总览

```
Client ──WebSocket──► Gateway ──gf:rpc:worker:{wid}──► Worker
                                                         │
                                                    处理业务逻辑
                                                         │
Client ◄──WebSocket── Gateway ◄──gf:rpc:gateway:{gid}── Worker
```

这个设计确保了在高并发环境下的状态一致性，同时提供了完整的运维能力和扩展性。

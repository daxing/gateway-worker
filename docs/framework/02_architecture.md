# 架构设计

## 分层架构

### 1. 客户端层（Client Layer）

#### SDK (@roomkit/client)
```typescript
import { Client } from '@roomkit/client';

const client = new Client('ws://localhost:27100');
await client.auth('player_token');

const room = await client.joinOrCreate('game_type', {
  name: 'Player1'
});

room.onStateChange((state) => {
  console.log('State updated:', state);
});

room.send('player_action', { type: 'move', x: 10, y: 20 });
```

**职责**：
- 连接管理
- 自动重连
- 消息序列化
- 状态同步

### 2. 网关层（Gateway Layer）

#### 核心服务

**ConnectionService**
- 管理WebSocket连接池
- 连接状态跟踪
- 连接生命周期管理

**MessageRouterService**
- 消息类型识别
- 路由到对应Worker
- Worker负载均衡
- **健康检查**：过滤draining和超时的Worker

**RedisService**
- 节点注册与心跳
- Pub/Sub消息收发
- 节点健康检查

**GracefulShutdownService** ⭐ *新增*
- 标记节点为draining
- 拒绝新连接
- 等待现有连接完成
- 清理资源

#### 工作流程

1. **连接建立**
```
Client → WebSocket → Gateway → ConnectionService
                              ↓
                          Connection Object
                              ↓
                      (status: 'connected')
```

2. **认证流程**
```
Client → MSG_AUTH → Gateway → 选择Worker
                              ↓
                          Redis Pub/Sub
                              ↓
                    Worker → 验证Token
                              ↓
                    AUTH_OK/AUTH_FAIL → Gateway → Client
```

3. **Worker选择算法**
```typescript
async selectWorker(gameType: string): Promise<string | null> {
  // 1. 获取支持该游戏类型的Worker
  let workers = await redis.smembers(`gw:workers:${gameType}`);
  
  // 2. 过滤健康的Worker
  workers = await this.filterHealthyWorkers(workers);
  
  // 条件：
  // - status === 'active' (非draining)
  // - lastHeartbeat < 30秒
  // - TTL未过期
  
  // 3. 随机选择（TODO: 负载均衡）
  return workers[Math.floor(Math.random() * workers.length)];
}
```

### 3. 工作层（Worker Layer）

#### 核心服务

**RoomManagerService**
- 房间实例管理
- 房间创建/销毁
- 房间路由表维护

**MessageHandlerService**
- 处理来自Gateway的消息
- 分发到对应房间
- 返回响应

**RedisService**
- 节点注册与心跳
- 订阅RPC通道
- 状态持久化

**GracefulShutdownService** ⭐ *新增*
- 标记节点为draining
- 拒绝新房间创建
- 等待现有房间结束
- 保存房间快照
- 清理资源

**RoomPersistenceService** ⭐ *计划中*
- 定期保存房间快照
- 记录增量事件
- 恢复房间状态

#### 房间生命周期

```
创建 → 初始化 → 运行中 → 销毁
  ↓       ↓        ↓       ↓
onCreate onJoin  onMessage onDispose
  ↓       ↓        ↓       ↓
初始状态 玩家加入 处理消息 清理资源
```

### 4. 存储层（Storage Layer）

#### Redis数据结构

详见 [Redis数据结构](./06_redis_data_structure.md)

## 通信协议

### 消息格式

#### 客户端 → Gateway
```typescript
{
  msgType: 'gw:auth' | 'gw:room:join' | 'custom:type',
  payload: any,
  token?: string  // 请求ID，用于匹配响应
}
```

#### Gateway → Worker (RPC)
```typescript
{
  type: 'auth' | 'room_join' | 'room_message',
  requestId: string,
  gatewayId: string,
  connectionId: string,
  msgType: string,
  payload: any,
  timestamp: number
}
```

#### Worker → Gateway (Response)
```typescript
{
  type: 'response',
  requestId: string,
  gatewayId: string,
  connectionId: string,
  success: boolean,
  data?: any,
  error?: string
}
```

### Redis通道

```
gw:rpc:worker:{workerId}     - Worker的RPC通道
gw:rpc:gateway:{gatewayId}   - Gateway的RPC通道
gw:broadcast                 - 广播通道
```

## 扩展性设计

### 水平扩展

**Gateway扩展**
```bash
# 启动多个Gateway实例
GW_GATEWAY_PORT=27100 node gateway/dist/main.js
GW_GATEWAY_PORT=27101 node gateway/dist/main.js
GW_GATEWAY_PORT=27102 node gateway/dist/main.js
```

**Worker扩展**
```bash
# 启动多个Worker实例
GW_WORKER_ID=worker-1 node worker/dist/main.js
GW_WORKER_ID=worker-2 node worker/dist/main.js
GW_WORKER_ID=worker-3 node worker/dist/main.js
```

### 负载均衡

**Gateway层**
- 使用Nginx/HAProxy进行TCP负载均衡
- 支持WebSocket粘性会话

**Worker层**
- 基于房间的天然分片
- 未来：基于负载的智能调度

## 会话与重连机制

### 会话管理

**SessionService** 负责管理用户会话：

```typescript
interface UserSession {
  userId: string;
  sessionToken: string;              // 重连令牌
  gatewayId: string;                 // 当前连接的Gateway
  connectionId: string;              // 连接ID
  rooms: Array<{                     // 用户当前所在的房间列表
    roomId: string;
    gameType: string;                // 存储游戏类型避免查询roomState
  }>;
  createdAt: number;
  lastActiveAt: number;
}
```

**存储方式**：
- Redis Hash 存储，TTL 5分钟
- 双key结构：`gw:session:{userId}` 和 `gw:session:token:{sessionToken}`
- 每次活动自动续期

**会话创建**：
```typescript
// 认证成功后自动创建
const sessionToken = await sessionService.createOrUpdateSession(userId, gatewayId, connectionId);
// 返回给客户端
```

### 重连机制

**设计原则**：
- 客户端无需区分重连类型（自身断线 vs Gateway重启）
- 服务端统一处理所有重连场景
- 重连时不同步状态（客户端和Worker已有状态）
- 仅更新连接映射关系

**重连流程**：

1. **客户端发起重连**
```typescript
// 客户端只需提供sessionToken
client.send({
  msgType: 'gw:reconnect',
  payload: {
    sessionToken: 'saved_token_from_auth'
  }
});
```

2. **Gateway处理重连**
```typescript
async handleReconnect(connectionId: string, payload: ReconnectRequest) {
  // 1. 验证sessionToken
  const session = await sessionService.getSessionByToken(payload.sessionToken);
  if (!session) {
    return { success: false, error: 'SESSION_EXPIRED' };
  }
  
  // 2. 更新session信息
  await sessionService.updateConnectionInfo(session.userId, gatewayId, connectionId);
  
  // 3. 恢复连接映射
  await connectionService.updateUserId(connectionId, session.userId);
  
  // 4. 向Worker发送reconnect-room消息（更新Redis member信息）
  for (const room of session.rooms) {
    await redisService.publish(`gw:rpc:worker:${room.workerId}`, {
      type: 'reconnect-room',
      roomId: room.roomId,
      userId: session.userId,
      gatewayId,
      connectionId,
      sendState: false  // 不同步状态
    });
  }
  
  // 5. 返回房间列表
  return { success: true, rooms: session.rooms };
}
```

3. **Worker处理重连**
```typescript
async handleReconnectRoom(message: ReconnectRoomMessage) {
  // 只更新Redis中的member信息
  await redis.hset(`gw:room:${message.roomId}:members`, message.userId, JSON.stringify({
    userId: message.userId,
    gatewayId: message.gatewayId,
    connectionId: message.connectionId
  }));
  
  // 默认不同步状态（除非明确要求）
  if (message.sendState) {
    const room = this.rooms.get(message.roomId);
    if (room) {
      // 发送当前状态
      room.sendState(message.userId);
    }
  }
}
```

**关键特性**：
- ✅ 客户端简单：只需保存并使用 sessionToken
- ✅ 服务端统一：不区分重连类型，一致处理
- ✅ 性能优化：session存储gameType，避免查询大型roomState
- ✅ 状态管理：默认不同步（客户端和Worker都有状态）
- ✅ 自动续期：重连时自动延长session TTL

**适用场景**：
- 客户端网络抖动断线重连
- Gateway重启后恢复连接
- 负载均衡导致的连接切换

## 故障处理

### Gateway故障
```
Gateway挂掉 → WebSocket断开 → 客户端检测断线
                              ↓
                    自动重连（使用sessionToken）
                              ↓
                    连接到其他Gateway（负载均衡）
                              ↓
                    验证sessionToken并恢复映射
                              ↓
                    继续游戏（无需重新加入房间）
```

### Worker故障
```
Worker挂掉 → 心跳停止 → Redis TTL过期 → 自动注销
                                      ↓
                              房间状态丢失（目前）
                                      ↓
                          房间快照恢复（Phase 2）
```

## 性能指标

### 目标性能

- **连接数**：单Gateway 10,000+ 连接
- **延迟**：P99 < 50ms
- **吞吐量**：单Worker 1,000+ msg/s
- **房间数**：单Worker 100+ 房间

### 监控指标

- 节点健康状态
- 连接数统计
- 房间数统计
- 消息延迟
- 错误率

## 下一步

- [节点生命周期管理](./03_node_lifecycle.md)
- [消息协议详解](./07_message_protocol.md)

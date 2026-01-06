# Redis数据结构

## 概述

Redis作为框架的核心存储和通信层，承担以下职责：
- 节点注册与发现
- 会话管理
- 房间路由
- 状态持久化
- Pub/Sub消息通道

## 命名规范

```
gw:                              # 命名空间前缀
  ├─ gateway:{id}                # Gateway节点信息
  ├─ gateways:all                # Gateway节点集合
  ├─ worker:{id}                 # Worker节点信息
  ├─ workers:all                 # Worker节点集合
  ├─ workers:{gameType}          # 特定游戏类型的Worker集合
  ├─ session:{userId}            # 用户会话
  ├─ room:{roomId}               # 房间信息
  ├─ room:{roomId}:snapshot      # 房间状态快照
  ├─ room:{roomId}:events        # 房间增量事件
  └─ rpc:worker:{id}             # Worker RPC通道
      rpc:gateway:{id}           # Gateway RPC通道
      broadcast                  # 广播通道
```

## 节点注册

### Gateway节点

```redis
# Key格式
gw:gateway:{gatewayId}

# 类型
Hash

# TTL
30秒 (active状态)
120秒 (draining状态)

# 字段
HGETALL gw:gateway:gateway-fb9bbd9f
{
  "gatewayId": "gateway-fb9bbd9f",
  "status": "active",                    # active | draining
  "connectionCount": "150",
  "lastHeartbeat": "1735460400000",
  "startedAt": "1735456800000",
  "wsPort": "27100",
  "adminPort": "18081",
  "drainingStartedAt": "1735460300000"   # 仅draining时存在
}
```

### Worker节点

```redis
# Key格式
gw:worker:{workerId}

# 类型
Hash

# TTL
30秒 (active状态)
120秒 (draining状态)

# 字段
HGETALL gw:worker:worker-8cf16092
{
  "workerId": "worker-8cf16092",
  "gameTypes": "[\"test\",\"poker\",\"blackjack\"]",
  "status": "active",                    # active | draining
  "roomCount": "5",
  "playerCount": "23",
  "lastHeartbeat": "1735460400000",
  "startedAt": "1735456800000",
  "drainingStartedAt": "1735460300000"   # 仅draining时存在
}
```

### 节点集合

```redis
# 所有Gateway节点
SMEMBERS gw:gateways:all
["gateway-fb9bbd9f", "gateway-a1b2c3d4"]

# 所有Worker节点
SMEMBERS gw:workers:all
["worker-8cf16092", "worker-abc12345"]

# 特定游戏类型的Worker
SMEMBERS gw:workers:test
["worker-8cf16092", "worker-abc12345"]

SMEMBERS gw:workers:poker
["worker-xyz789"]
```

## 会话管理

### 用户会话

```redis
# Key格式（双key结构）
gw:session:{userId}
gw:session:token:{sessionToken}

# 类型
Hash

# TTL
300秒 (5分钟，每次活动自动续期)

# 字段
HGETALL gw:session:player_123
{
  "userId": "player_123",
  "sessionToken": "session-abc123xyz",  # 重连令牌
  "connectionId": "conn-abc123",
  "gatewayId": "gateway-fb9bbd9f",
  "rooms": "[{\"roomId\":\"room-1\",\"gameType\":\"poker\"},{\"roomId\":\"room-2\",\"gameType\":\"blackjack\"}]",
  "lastActiveAt": "1735460400000",
  "createdAt": "1735456800000"
}

# Token快速查找
HGETALL gw:session:token:session-abc123xyz
{
  "userId": "player_123"  # 仅存储userId，快速反查
}
```

**设计说明**：
- **双key结构**：通过userId或sessionToken都能快速查找
- **rooms数组**：存储 `{roomId, gameType}` 避免查询大型roomState
- **TTL 5分钟**：平衡内存占用和重连窗口期
- **自动续期**：每次活动（消息、重连）自动延长TTL

## 房间管理

### 房间信息

```redis
# Key格式
gw:room:{roomId}

# 类型
Hash

# TTL
7200秒 (2小时)

# 字段
HGETALL gw:room:room-xyz789
{
  "roomId": "room-xyz789",
  "gameType": "poker",
  "workerId": "worker-8cf16092",
  "status": "active",                   # active | paused | closed
  "playerCount": "4",
  "maxPlayers": "8",
  "createdAt": "1735460000000",
  "lastActivity": "1735460400000",
  "migratedAt": "1735460300000",        # 可选
  "previousWorkerId": "worker-old"      # 可选
}
```

### 房间状态快照

```redis
# Key格式
gw:room:{roomId}:snapshot

# 类型
Hash

# TTL
3600秒 (1小时)

# 字段
HGETALL gw:room:room-xyz789:snapshot
{
  "state": "{\"counter\":5,\"players\":[...]}",  # JSON序列化
  "version": "123",
  "timestamp": "1735460400000",
  "workerId": "worker-8cf16092",
  "compressed": "false"                           # 是否压缩
}
```

### 房间增量事件

```redis
# Key格式
gw:room:{roomId}:events

# 类型
List (FIFO)

# TTL
3600秒 (1小时)

# 元素
LRANGE gw:room:room-xyz789:events 0 -1
[
  "{\"type\":\"player_join\",\"version\":124,\"userId\":\"p1\",\"timestamp\":1735460401000}",
  "{\"type\":\"move\",\"version\":125,\"data\":{\"x\":10,\"y\":20},\"timestamp\":1735460402000}",
  "{\"type\":\"player_leave\",\"version\":126,\"userId\":\"p2\",\"timestamp\":1735460403000}"
]
```

## 并发控制

### 房间创建锁

```redis
# Key格式
gw:lock:room:create:{gameType}:{lockKey}

# 类型
String

# TTL
10秒

# 用法
SET gw:lock:room:create:poker:lobby1 "request-uuid" NX EX 10
```

### 分布式计数器

```redis
# Key格式
gw:counter:room:join:{roomId}

# 类型
String (数字)

# TTL
60秒

# 用法
HINCRBY gw:counter:room:join:room-xyz789 1
```

## Pub/Sub通道

### RPC通道

```redis
# Worker RPC通道
gw:rpc:worker:{workerId}

# 消息格式
{
  "type": "auth" | "room_join" | "room_message",
  "requestId": "req-uuid",
  "gatewayId": "gateway-fb9bbd9f",
  "connectionId": "conn-abc123",
  "msgType": "custom:type",
  "payload": {...},
  "timestamp": 1735460400000
}
```

```redis
# Gateway RPC通道
gw:rpc:gateway:{gatewayId}

# 消息格式
{
  "type": "response",
  "requestId": "req-uuid",
  "connectionId": "conn-abc123",
  "success": true,
  "data": {...},
  "error": null
}
```

### 广播通道

```redis
# 广播通道
gw:broadcast

# 消息类型
{
  "type": "room_migrated",
  "roomId": "room-xyz789",
  "oldWorkerId": "worker-old",
  "newWorkerId": "worker-new",
  "timestamp": 1735460400000
}

{
  "type": "worker_shutdown",
  "workerId": "worker-8cf16092",
  "timestamp": 1735460400000
}
```

## 数据清理策略

### 自动过期
- **节点信息**：TTL自动过期（30秒/120秒）
- **会话信息**：1小时不活跃自动过期
- **房间信息**：2小时不活跃自动过期
- **快照/事件**：1小时后自动过期

### 手动清理
```redis
# 清理特定房间数据
DEL gw:room:room-xyz789
DEL gw:room:room-xyz789:snapshot
DEL gw:room:room-xyz789:events

# 清理用户会话
DEL gw:session:player_123

# 强制清理节点（调试用）
DEL gw:worker:worker-8cf16092
SREM gw:workers:all worker-8cf16092
```

## Redis配置建议

### 持久化

```conf
# AOF模式（推荐）
appendonly yes
appendfsync everysec

# 或RDB模式
save 900 1
save 300 10
save 60 10000
```

### 内存管理

```conf
# 最大内存（根据实际情况调整）
maxmemory 2gb

# 淘汰策略（优先淘汰TTL短的key）
maxmemory-policy volatile-ttl
```

### 高可用

```conf
# 使用Redis Sentinel或Redis Cluster
# Sentinel模式
sentinel monitor mymaster 127.0.0.1 6379 2
sentinel down-after-milliseconds mymaster 5000
sentinel failover-timeout mymaster 10000
```

## 监控命令

```bash
# 查看所有Gateway节点
redis-cli SMEMBERS gw:gateways:all

# 查看所有Worker节点
redis-cli SMEMBERS gw:workers:all

# 查看特定节点详情
redis-cli HGETALL gw:worker:worker-8cf16092

# 查看节点TTL
redis-cli TTL gw:worker:worker-8cf16092

# 统计各类key数量
redis-cli --scan --pattern "gw:worker:*" | wc -l
redis-cli --scan --pattern "gw:room:*" | wc -l

# 查看Pub/Sub订阅情况
redis-cli PUBSUB CHANNELS
redis-cli PUBSUB NUMSUB gw:rpc:worker:worker-8cf16092
```

## 下一步

- [消息协议](./07_message_protocol.md)
- [部署配置](./08_deployment.md)

# 节点生命周期管理（Phase 1）

## 概述

节点生命周期管理是框架可靠性的基石。通过**心跳+TTL+状态机**的组合，实现自动故障检测和优雅关闭。

## 设计理念

### 借鉴ZooKeeper临时节点

ZooKeeper的临时节点（Ephemeral Nodes）特性：
- 客户端创建节点 → 保持会话 → 连接断开 → 节点自动删除
- 无需手动清理，不会有残留节点

### Redis实现方案

使用Redis的**Key TTL**功能实现类似效果：
```
节点注册 → 设置TTL=30秒 → 定期心跳续期 → 停止心跳 → 自动过期删除
```

**优势**：
- ✅ Redis自动删除过期key
- ✅ 无需后台清理任务
- ✅ 实时生效（最多30秒延迟）
- ✅ 简化逻辑，提高可靠性

## 节点状态机

### 状态定义

```typescript
type NodeStatus = 'active' | 'draining';
```

**active（活跃）**
- 正常工作状态
- 接受新任务
- TTL = 30秒

**draining（排水中）**
- 准备关闭
- 拒绝新任务
- 完成现有任务
- TTL = 120秒（延长以确保优雅关闭完成）

### 状态转换

```
  启动
   ↓
[active] ←──────┐
   │            │
   │ 心跳续期   │
   │ (每5秒)    │
   │            │
   ↓            │
 SIGTERM/SIGINT │
   ↓            │
[draining]      │
   │            │
   │ 完成任务   │
   │            │
   ↓            │
 清理资源       │
   ↓            │
  退出 ─────────┘
```

## 实现细节

### 1. 节点注册

#### Worker注册
```typescript
async registerWorker(gameTypes: string[]): Promise<void> {
  const workerId = this.config.workerId;

  // 注册Worker信息到Redis Hash
  await this.redis.client.hset(`gw:worker:${workerId}`, {
    workerId,
    gameTypes: JSON.stringify(gameTypes),
    status: 'active',  // 初始状态
    roomCount: 0,
    playerCount: 0,
    lastHeartbeat: Date.now(),
    startedAt: Date.now(),
  });
  
  // 设置TTL为30秒
  await this.redis.client.expire(`gw:worker:${workerId}`, 30);

  // 添加到Worker列表
  await this.redis.client.sadd('gw:workers:all', workerId);
  
  // 添加到游戏类型列表
  for (const gameType of gameTypes) {
    await this.redis.client.sadd(`gw:workers:${gameType}`, workerId);
  }
}
```

#### Gateway注册
```typescript
async registerGateway(): Promise<void> {
  const gatewayId = this.config.gatewayId;

  await this.redis.client.hset(`gw:gateway:${gatewayId}`, {
    gatewayId,
    status: 'active',
    connectionCount: 0,
    lastHeartbeat: Date.now(),
    startedAt: Date.now(),
    wsPort: this.config.port,
    adminPort: this.config.adminPort,
  });
  
  await this.redis.client.expire(`gw:gateway:${gatewayId}`, 30);
  await this.redis.client.sadd('gw:gateways:all', gatewayId);
}
```

### 2. 心跳机制

#### 定时心跳
```typescript
private startHeartbeat(): void {
  this.heartbeatTimer = setInterval(async () => {
    await this.sendHeartbeat();
  }, 5000);  // 每5秒
}

async sendHeartbeat(): Promise<void> {
  const workerId = this.config.workerId;
  
  // 更新心跳时间戳
  await this.redis.client.hset(`gw:worker:${workerId}`, {
    lastHeartbeat: Date.now(),
    roomCount: this.roomManager.getRoomCount(),
  });
  
  // 根据状态设置TTL
  const status = await this.redis.client.hget(
    `gw:worker:${workerId}`,
    'status'
  );
  const ttl = status === 'draining' ? 120 : 30;
  await this.redis.client.expire(`gw:worker:${workerId}`, ttl);
}
```

### 3. 健康检查

#### Worker选择时过滤
```typescript
async filterHealthyWorkers(workerIds: string[]): Promise<string[]> {
  const HEARTBEAT_TIMEOUT = 30000; // 30秒
  const now = Date.now();
  const healthyWorkers: string[] = [];

  for (const workerId of workerIds) {
    const workerData = await this.redis.client.hgetall(
      `gw:worker:${workerId}`
    );
    
    // 检查数据是否存在
    if (!workerData || !workerData.lastHeartbeat) {
      continue;
    }
    
    // 跳过draining状态的Worker
    if (workerData.status === 'draining') {
      this.logger.debug(`Worker ${workerId} is draining, skipping`);
      continue;
    }
    
    // 检查心跳是否超时
    const lastHeartbeat = parseInt(workerData.lastHeartbeat);
    if (now - lastHeartbeat <= HEARTBEAT_TIMEOUT) {
      healthyWorkers.push(workerId);
    } else {
      this.logger.debug(
        `Worker ${workerId} heartbeat timeout: ${now - lastHeartbeat}ms`
      );
    }
  }

  return healthyWorkers;
}
```

### 4. 优雅关闭

#### Worker优雅关闭流程

```typescript
@Injectable()
export class GracefulShutdownService {
  async startShutdown(options: {
    timeout?: number;
    saveSnapshots?: boolean;
  }): Promise<void> {
    const workerId = this.config.workerId;
    
    // 1. 标记为draining状态
    await this.redis.client.hset(`gw:worker:${workerId}`, {
      status: 'draining',
      drainingStartedAt: Date.now().toString(),
    });
    await this.redis.client.expire(`gw:worker:${workerId}`, 120);
    
    // 2. 等待现有房间结束（带超时）
    await this.waitForRoomsToFinish(options.timeout || 60000);
    
    // 3. 保存剩余房间快照
    if (options.saveSnapshots) {
      await this.saveAllRoomSnapshots();
    }
    
    // 4. 清理资源
    await this.cleanup();
  }
  
  private async waitForRoomsToFinish(timeout: number): Promise<boolean> {
    const startTime = Date.now();
    
    while (this.roomManager.getRoomCount() > 0) {
      if (Date.now() - startTime >= timeout) {
        return false; // 超时
      }
      
      this.logger.log(
        `Waiting for ${this.roomManager.getRoomCount()} rooms to finish...`
      );
      
      await this.sleep(1000);
    }
    
    return true; // 所有房间已结束
  }
}
```

#### Gateway优雅关闭流程

```typescript
async startShutdown(options: {
  timeout?: number;
}): Promise<void> {
  const gatewayId = this.config.gatewayId;
  
  // 1. 标记为draining状态
  await this.redis.client.hset(`gw:gateway:${gatewayId}`, {
    status: 'draining',
    drainingStartedAt: Date.now().toString(),
  });
  await this.redis.client.expire(`gw:gateway:${gatewayId}`, 120);
  
  // 2. 等待现有连接结束
  await this.waitForConnectionsToFinish(options.timeout || 60000);
  
  // 3. 强制断开剩余连接
  await this.disconnectAllConnections();
  
  // 4. 清理资源
  await this.cleanup();
}
```

### 5. 信号处理集成

#### Worker主程序
```typescript
// packages/worker/src/main.ts
async function bootstrap() {
  const app = await NestFactory.create(WorkerModule.forRoot());
  const shutdownService = app.get(GracefulShutdownService);
  
  await app.listen(adminPort);
  
  // 优雅关闭
  process.on('SIGINT', async () => {
    console.log('Received SIGINT, starting graceful shutdown...');
    await shutdownService.startShutdown({
      timeout: 60000,
      saveSnapshots: true
    });
    await app.close();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    console.log('Received SIGTERM, starting graceful shutdown...');
    await shutdownService.startShutdown({
      timeout: 60000,
      saveSnapshots: true
    });
    await app.close();
    process.exit(0);
  });
}
```

## Redis数据结构

### Worker节点
```
Key: gw:worker:{workerId}
Type: Hash
TTL: 30秒 (active) / 120秒 (draining)

Fields:
{
  "workerId": "worker-8cf16092",
  "gameTypes": "[\"test\",\"poker\"]",
  "status": "active",
  "roomCount": "5",
  "playerCount": "23",
  "lastHeartbeat": "1735460400000",
  "startedAt": "1735456800000",
  "drainingStartedAt": "1735460300000"  // 仅draining时存在
}
```

### Gateway节点
```
Key: gw:gateway:{gatewayId}
Type: Hash
TTL: 30秒 (active) / 120秒 (draining)

Fields:
{
  "gatewayId": "gateway-fb9bbd9f",
  "status": "active",
  "connectionCount": "150",
  "lastHeartbeat": "1735460400000",
  "startedAt": "1735456800000",
  "wsPort": "27100",
  "adminPort": "18081"
}
```

### 节点列表
```
Key: gw:workers:all
Type: Set
TTL: 无 (永久)
Members: [workerId1, workerId2, ...]

Key: gw:gateways:all
Type: Set
TTL: 无 (永久)
Members: [gatewayId1, gatewayId2, ...]
```

## 运维场景

### 1. 滚动更新Worker

```bash
# 1. 发送SIGTERM触发优雅关闭
kill -TERM <worker-pid>

# Worker进入draining状态
# - 停止接受新房间
# - 等待现有房间结束
# - 保存房间快照
# - 退出

# 2. 启动新版本Worker
GW_WORKER_ID=worker-new node worker/dist/main.js

# 新Worker立即注册为active，开始接受请求
```

### 2. 滚动更新Gateway

```bash
# 1. 发送SIGTERM触发优雅关闭
kill -TERM <gateway-pid>

# Gateway进入draining状态
# - 停止接受新连接
# - 等待现有连接断开
# - 退出

# 2. 启动新版本Gateway
GW_GATEWAY_PORT=27100 node gateway/dist/main.js
```

### 3. 强制关闭

```bash
# 直接杀进程
kill -9 <pid>

# 节点心跳停止 → 30秒后TTL过期 → Redis自动删除节点
# Gateway会自动避开这个节点
```

## 监控告警

### 关键指标

**节点健康**
- 心跳延迟
- TTL剩余时间
- draining节点数量

**异常情况**
- 心跳超时节点
- 长时间draining的节点
- 频繁注册/注销的节点

### 日志示例

```log
[Gateway] Worker worker-8cf16092 is draining, skipping
[Gateway] Worker worker-abc123 heartbeat timeout: 45000ms
[Worker] Starting graceful shutdown...
[Worker] Waiting for 3 rooms to finish... (5s elapsed)
[Worker] Saving snapshots for 3 rooms...
[Worker] Graceful shutdown completed
```

## 下一步

- [状态持久化](./04_state_persistence.md)
- [Redis数据结构详解](./06_redis_data_structure.md)
- [部署配置](./08_deployment.md)

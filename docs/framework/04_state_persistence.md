# 状态持久化（Phase 2）

## 概述

状态持久化确保游戏进度不会因Worker故障而丢失。采用**定期快照+增量事件**的混合模式，平衡性能和可靠性。

## 设计理念

### 借鉴Orleans事件溯源

Orleans的Actor持久化模式：
- 每个操作生成事件
- 事件持久化到存储
- Actor恢复时重放事件

### 本框架的混合模式

```
┌──────────────────────────────────────────┐
│          混合持久化模式                   │
├──────────────────────────────────────────┤
│ 定期快照 (每10秒)                         │
│   └─ 保存完整状态到Redis                  │
│                                          │
│ 增量事件 (实时)                           │
│   └─ 记录状态变更操作                     │
│                                          │
│ 恢复流程                                  │
│   1. 加载最新快照                         │
│   2. 应用快照后的增量事件                  │
│   3. 重建完整状态                         │
└──────────────────────────────────────────┘
```

**优势**：
- ✅ 快照提供基线，加速恢复
- ✅ 增量事件保证数据完整性
- ✅ 10秒快照 + 1秒事件批次 = 最多丢失1秒数据

## 架构设计

### 服务结构

```typescript
@Injectable()
export class RoomPersistenceService {
  // 快照间隔
  private snapshotInterval = 10000;  // 10秒
  
  // 事件批量写入间隔
  private eventFlushInterval = 1000;  // 1秒
  
  // 事件缓冲区
  private eventBuffer = new Map<string, any[]>();
  
  // 持久化任务Map
  private persistenceTasks = new Map<string, NodeJS.Timer>();
}
```

### 数据结构

#### 快照存储
```
Key: gw:room:{roomId}:snapshot
Type: Hash
TTL: 3600秒 (1小时)

Fields:
{
  "state": "{...}",              // JSON序列化的状态
  "version": "123",              // 版本号
  "timestamp": "1735460400000",  // 时间戳
  "workerId": "worker-8cf16092"  // 所属Worker
}
```

#### 增量事件存储
```
Key: gw:room:{roomId}:events
Type: List (右进左出)
TTL: 3600秒 (1小时)

Elements:
[
  "{\"type\":\"player_join\",\"version\":124,...}",
  "{\"type\":\"move\",\"version\":125,...}",
  ...
]
```

## 实现细节

### 1. 启动持久化

```typescript
async startPersistence(roomId: string): Promise<void> {
  // 1. 定期快照
  const snapshotTimer = setInterval(async () => {
    await this.saveSnapshot(roomId);
  }, this.snapshotInterval);
  
  // 2. 监听状态变更
  const room = this.roomManager.getRoom(roomId);
  room.onStateChange((event) => {
    this.bufferEvent(roomId, event);
  });
  
  // 3. 定期批量写入事件
  const eventTimer = setInterval(async () => {
    await this.flushEvents(roomId);
  }, this.eventFlushInterval);
  
  // 保存定时器引用
  this.persistenceTasks.set(roomId, { snapshotTimer, eventTimer });
}
```

### 2. 保存快照

```typescript
async saveSnapshot(roomId: string): Promise<void> {
  const room = this.roomManager.getRoom(roomId);
  if (!room) return;
  
  const snapshot = {
    state: JSON.stringify(room.getState()),
    version: room.version.toString(),
    timestamp: Date.now().toString(),
    workerId: this.config.workerId,
  };
  
  await this.redis.client.hset(
    `gw:room:${roomId}:snapshot`,
    snapshot
  );
  
  // 设置TTL
  await this.redis.client.expire(
    `gw:room:${roomId}:snapshot`,
    3600
  );
  
  this.logger.debug(`Saved snapshot for room ${roomId}, version ${room.version}`);
}
```

### 3. 记录增量事件

```typescript
private bufferEvent(roomId: string, event: StateChangeEvent): void {
  if (!this.eventBuffer.has(roomId)) {
    this.eventBuffer.set(roomId, []);
  }
  
  this.eventBuffer.get(roomId)!.push({
    type: event.type,
    version: event.version,
    data: event.data,
    timestamp: Date.now(),
  });
}

async flushEvents(roomId: string): Promise<void> {
  const events = this.eventBuffer.get(roomId);
  if (!events || events.length === 0) return;
  
  // 批量写入Redis List
  const serialized = events.map(e => JSON.stringify(e));
  await this.redis.client.rpush(
    `gw:room:${roomId}:events`,
    ...serialized
  );
  
  // 设置TTL
  await this.redis.client.expire(
    `gw:room:${roomId}:events`,
    3600
  );
  
  // 清空缓冲区
  this.eventBuffer.set(roomId, []);
  
  this.logger.debug(`Flushed ${events.length} events for room ${roomId}`);
}
```

### 4. 恢复房间状态

```typescript
async recoverRoom(roomId: string): Promise<{
  state: any;
  version: number;
} | null> {
  // 1. 加载最新快照
  const snapshot = await this.redis.client.hgetall(
    `gw:room:${roomId}:snapshot`
  );
  
  if (!snapshot || !snapshot.state) {
    this.logger.warn(`No snapshot found for room ${roomId}`);
    return null;
  }
  
  let state = JSON.parse(snapshot.state);
  let version = parseInt(snapshot.version);
  
  this.logger.log(`Loaded snapshot for room ${roomId}, version ${version}`);
  
  // 2. 应用增量事件
  const events = await this.redis.client.lrange(
    `gw:room:${roomId}:events`,
    0,
    -1
  );
  
  for (const eventStr of events) {
    const event = JSON.parse(eventStr);
    
    // 只应用快照之后的事件
    if (event.version > version) {
      state = this.applyEvent(state, event);
      version = event.version;
    }
  }
  
  this.logger.log(`Recovered room ${roomId}, final version ${version}`);
  
  return { state, version };
}

private applyEvent(state: any, event: any): any {
  // 根据事件类型应用状态变更
  switch (event.type) {
    case 'player_join':
      state.players.push(event.data.player);
      break;
    case 'player_leave':
      state.players = state.players.filter(
        p => p.userId !== event.data.userId
      );
      break;
    case 'state_update':
      Object.assign(state, event.data.changes);
      break;
    // ... 其他事件类型
  }
  
  return state;
}
```

### 5. 停止持久化

```typescript
async stopPersistence(roomId: string): Promise<void> {
  const tasks = this.persistenceTasks.get(roomId);
  if (!tasks) return;
  
  // 停止定时器
  clearInterval(tasks.snapshotTimer);
  clearInterval(tasks.eventTimer);
  
  // 最后一次保存
  await this.flushEvents(roomId);
  await this.saveSnapshot(roomId);
  
  this.persistenceTasks.delete(roomId);
  
  this.logger.log(`Stopped persistence for room ${roomId}`);
}
```

## 集成到RoomManager

### 房间创建时启动持久化

```typescript
async createRoom(roomType: string, options: any): Promise<string> {
  const roomId = uuid();
  const room = new RoomClass(roomId, roomType, options);
  
  this.rooms.set(roomId, room);
  
  // 启动持久化
  await this.persistence.startPersistence(roomId);
  
  return roomId;
}
```

### 房间销毁时停止持久化

```typescript
async destroyRoom(roomId: string): Promise<void> {
  // 停止持久化
  await this.persistence.stopPersistence(roomId);
  
  // 删除房间实例
  this.rooms.delete(roomId);
  
  // 清理Redis数据（可选，取决于是否需要保留快照）
  // await this.redis.client.del(`gw:room:${roomId}:snapshot`);
  // await this.redis.client.del(`gw:room:${roomId}:events`);
}
```

### Worker启动时恢复房间

```typescript
async onModuleInit() {
  // 查找需要恢复的房间
  const roomKeys = await this.redis.client.keys('gw:room:*:snapshot');
  
  for (const key of roomKeys) {
    const roomId = key.match(/gw:room:(.*):snapshot/)?.[1];
    if (!roomId) continue;
    
    // 检查房间是否还活跃
    const roomInfo = await this.redis.client.hgetall(`gw:room:${roomId}`);
    if (roomInfo.status === 'active') {
      // 房间还活跃，可能在其他Worker上
      continue;
    }
    
    // 尝试恢复房间
    try {
      await this.recoverAndTakeoverRoom(roomId);
    } catch (error) {
      this.logger.error(`Failed to recover room ${roomId}: ${error.message}`);
    }
  }
}
```

## 性能优化

### 1. 条件快照

只有状态发生变化时才保存快照：

```typescript
async saveSnapshot(roomId: string): Promise<void> {
  const room = this.roomManager.getRoom(roomId);
  if (!room || !room.isDirty) return;
  
  // ... 保存快照
  
  room.markClean();
}
```

### 2. 压缩存储

对大状态进行压缩：

```typescript
import { gzip, gunzip } from 'zlib';
import { promisify } from 'util';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

async saveSnapshot(roomId: string): Promise<void> {
  const state = room.getState();
  const json = JSON.stringify(state);
  
  // 压缩
  const compressed = await gzipAsync(Buffer.from(json));
  
  await this.redis.client.hset(
    `gw:room:${roomId}:snapshot`,
    'state',
    compressed.toString('base64')
  );
}
```

### 3. 事件裁剪

定期清理过期事件：

```typescript
async trimEvents(roomId: string, maxLength: number = 1000): Promise<void> {
  await this.redis.client.ltrim(
    `gw:room:${roomId}:events`,
    -maxLength,  // 只保留最近N条
    -1
  );
}
```

## 监控告警

### 关键指标

- 快照保存频率
- 事件缓冲区大小
- 恢复成功率
- 恢复耗时

### 日志示例

```log
[Persistence] Started persistence for room room-abc123
[Persistence] Saved snapshot for room room-abc123, version 42
[Persistence] Flushed 15 events for room room-abc123
[Persistence] Loaded snapshot for room room-abc123, version 42
[Persistence] Applied 3 incremental events, final version 45
[Persistence] Recovered room room-abc123 successfully
```

## 下一步

- [房间迁移](./05_migration.md)
- [运维手册](./08_deployment.md)

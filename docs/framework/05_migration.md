# 房间迁移（Phase 3）

## 概述

房间迁移允许将运行中的房间从一个Worker转移到另一个Worker，实现真正的零停机更新和动态负载均衡。

## 应用场景

### 1. 滚动更新
```
Worker-Old (draining) → 迁移房间 → Worker-New (active)
```

### 2. 负载均衡
```
Worker-A (高负载) → 迁移部分房间 → Worker-B (低负载)
```

### 3. 故障恢复
```
Worker-Crashed → 自动恢复房间 → Worker-Standby
```

## 架构设计

### 迁移流程

```
源Worker (Source)              目标Worker (Target)
     │                              │
     ├─ 1. 暂停房间消息处理         │
     │                              │
     ├─ 2. 保存完整快照 ───────────→├─ 3. 接收迁移请求
     │                              │
     │                              ├─ 4. 加载快照
     │                              │
     │                              ├─ 5. 创建房间实例
     │                              │
     ├─ 6. 更新路由表 ←─────────────┤
     │                              │
     ├─ 7. 通知Gateway更新路由      │
     │                              │
     ├─ 8. 关闭本地房间              ├─ 9. 房间Ready
     │                              │
     └─ 迁移完成                    └─ 开始处理消息
```

## 实现细节

### 1. 迁移服务

```typescript
@Injectable()
export class RoomMigrationService {
  constructor(
    private readonly redis: RedisService,
    private readonly roomManager: RoomManagerService,
    private readonly persistence: RoomPersistenceService,
    private readonly config: ConfigService,
  ) {}
  
  /**
   * 主动迁移房间到指定Worker
   */
  async migrateRoom(
    roomId: string,
    targetWorkerId: string,
  ): Promise<void> {
    const room = this.roomManager.getRoom(roomId);
    if (!room) {
      throw new Error(`Room ${roomId} not found`);
    }
    
    this.logger.log(`Starting migration: ${roomId} → ${targetWorkerId}`);
    
    // 1. 暂停房间消息处理
    this.roomManager.pauseRoom(roomId);
    
    try {
      // 2. 保存完整快照（确保最新状态）
      await this.persistence.saveSnapshot(roomId);
      
      // 3. 通知目标Worker接管
      await this.redis.publish(
        `gw:worker:${targetWorkerId}:rpc`,
        {
          type: 'takeover_room',
          roomId,
          sourceWorkerId: this.config.workerId,
          snapshotKey: `gw:room:${roomId}:snapshot`,
          timestamp: Date.now(),
        }
      );
      
      // 4. 等待目标Worker确认（带超时）
      const confirmed = await this.waitForTakeoverConfirmation(
        roomId,
        targetWorkerId,
        5000
      );
      
      if (!confirmed) {
        throw new Error('Takeover confirmation timeout');
      }
      
      // 5. 更新路由表
      await this.redis.client.hset(`gw:room:${roomId}`, {
        workerId: targetWorkerId,
        migratedAt: Date.now().toString(),
        previousWorkerId: this.config.workerId,
      });
      
      // 6. 通知所有Gateway更新路由
      await this.redis.publish('gw:gateway:broadcast', {
        type: 'room_migrated',
        roomId,
        oldWorkerId: this.config.workerId,
        newWorkerId: targetWorkerId,
        timestamp: Date.now(),
      });
      
      // 7. 关闭本地房间
      await this.roomManager.closeRoom(roomId);
      
      this.logger.log(`Migration completed: ${roomId} → ${targetWorkerId}`);
    } catch (error) {
      // 迁移失败，恢复房间
      this.roomManager.resumeRoom(roomId);
      throw error;
    }
  }
  
  /**
   * 被动接管房间
   */
  async takeoverRoom(
    roomId: string,
    sourceWorkerId: string,
    snapshotKey: string,
  ): Promise<void> {
    this.logger.log(`Receiving room takeover: ${roomId} from ${sourceWorkerId}`);
    
    try {
      // 1. 加载快照
      const recovered = await this.persistence.recoverRoom(roomId);
      if (!recovered) {
        throw new Error(`Failed to load snapshot for ${roomId}`);
      }
      
      // 2. 创建房间实例
      const room = await this.roomManager.createRoomFromState(
        roomId,
        recovered.state,
        recovered.version,
      );
      
      // 3. 启动持久化
      await this.persistence.startPersistence(roomId);
      
      // 4. 确认接管成功
      await this.redis.publish(
        `gw:worker:${sourceWorkerId}:rpc`,
        {
          type: 'takeover_confirmed',
          roomId,
          targetWorkerId: this.config.workerId,
          timestamp: Date.now(),
        }
      );
      
      this.logger.log(`Room takeover completed: ${roomId}`);
    } catch (error) {
      this.logger.error(`Failed to takeover room ${roomId}: ${error.message}`);
      throw error;
    }
  }
  
  /**
   * 等待接管确认
   */
  private async waitForTakeoverConfirmation(
    roomId: string,
    targetWorkerId: string,
    timeout: number,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.redis.removeListener(handler);
        resolve(false);
      }, timeout);
      
      const handler = (message: any) => {
        if (
          message.type === 'takeover_confirmed' &&
          message.roomId === roomId &&
          message.targetWorkerId === targetWorkerId
        ) {
          clearTimeout(timer);
          this.redis.removeListener(handler);
          resolve(true);
        }
      };
      
      this.redis.onMessage(
        `gw:worker:${this.config.workerId}:rpc`,
        handler
      );
    });
  }
}
```

### 2. RoomManager扩展

```typescript
@Injectable()
export class RoomManagerService {
  private pausedRooms = new Set<string>();
  
  /**
   * 暂停房间消息处理
   */
  pauseRoom(roomId: string): void {
    this.pausedRooms.add(roomId);
    this.logger.debug(`Room ${roomId} paused`);
  }
  
  /**
   * 恢复房间消息处理
   */
  resumeRoom(roomId: string): void {
    this.pausedRooms.delete(roomId);
    this.logger.debug(`Room ${roomId} resumed`);
  }
  
  /**
   * 检查房间是否暂停
   */
  isPaused(roomId: string): boolean {
    return this.pausedRooms.has(roomId);
  }
  
  /**
   * 从已有状态创建房间
   */
  async createRoomFromState(
    roomId: string,
    state: any,
    version: number,
  ): Promise<GameRoom> {
    // 1. 创建房间实例
    const room = this.createRoomInstance(roomId, state.gameType);
    
    // 2. 恢复状态
    room.restoreState(state, version);
    
    // 3. 注册到管理器
    this.rooms.set(roomId, room);
    
    return room;
  }
}
```

### 3. Gateway路由更新

```typescript
@Injectable()
export class MessageRouterService implements OnModuleInit {
  private roomRouteCache = new Map<string, string>(); // roomId -> workerId
  
  async onModuleInit() {
    // 订阅广播频道
    await this.redis.subscribe('gw:gateway:broadcast', (message) => {
      if (message.type === 'room_migrated') {
        this.handleRoomMigrated(message);
      }
    });
  }
  
  /**
   * 处理房间迁移通知
   */
  private handleRoomMigrated(message: {
    roomId: string;
    oldWorkerId: string;
    newWorkerId: string;
  }): void {
    // 更新本地缓存
    this.roomRouteCache.set(message.roomId, message.newWorkerId);
    
    this.logger.log(
      `Room route updated: ${message.roomId} → ${message.newWorkerId}`
    );
  }
  
  /**
   * 获取房间所在Worker
   */
  async getRoomWorker(roomId: string): Promise<string | null> {
    // 先查本地缓存
    if (this.roomRouteCache.has(roomId)) {
      return this.roomRouteCache.get(roomId)!;
    }
    
    // 查询Redis
    const roomInfo = await this.redis.client.hgetall(`gw:room:${roomId}`);
    if (roomInfo && roomInfo.workerId) {
      this.roomRouteCache.set(roomId, roomInfo.workerId);
      return roomInfo.workerId;
    }
    
    return null;
  }
}
```

## 客户端透明性

### SDK自动重连

框架提供基于 sessionToken 的自动重连机制，客户端无需感知迁移或断线原因。

```typescript
export class Client {
  private sessionToken?: string;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  
  /**
   * 认证成功后保存 sessionToken
   */
  async auth(token: string): Promise<AuthResponse> {
    const response = await this.sendRequest('gw:auth', { token });
    
    if (response.success) {
      // 保存用于重连
      this.sessionToken = response.sessionToken;
    }
    
    return response;
  }
  
  /**
   * 监听连接断开并自动重连
   */
  private setupAutoReconnect(): void {
    this.socket.on('close', () => {
      if (!this.sessionToken || this.reconnectAttempts >= this.maxReconnectAttempts) {
        this.emit('reconnect_failed');
        return;
      }
      
      // 指数退避
      const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 10000);
      
      setTimeout(async () => {
        this.reconnectAttempts++;
        await this.autoReconnect();
      }, delay);
    });
  }
  
  /**
   * 自动重连
   */
  private async autoReconnect(): Promise<void> {
    try {
      // 1. 重新建立WebSocket连接
      await this.connect();
      
      // 2. 使用 sessionToken 恢复会话
      const response = await this.sendRequest('gw:reconnect', {
        sessionToken: this.sessionToken
      });
      
      if (response.success) {
        this.reconnectAttempts = 0;
        
        // 3. 重新绑定房间事件（连接已恢复，无需重新加入）
        for (const roomInfo of response.rooms) {
          const room = this.rooms.get(roomInfo.roomId);
          if (room) {
            room.reconnected();
          }
        }
        
        this.emit('reconnected', response.rooms);
      } else {
        throw new Error(response.error);
      }
    } catch (error) {
      this.emit('reconnect_error', error);
      // 继续尝试
      this.setupAutoReconnect();
    }
  }
}
```

**关键特性**：
- ✅ 客户端只需保存 `sessionToken`，无需记住房间列表
- ✅ 断线后自动重连，指数退避策略
- ✅ 服务端恢复所有房间连接，返回房间列表
- ✅ 无需重新加入房间，状态无缝延续
- ✅ 对业务代码透明，Room实例继续有效

**适用场景**：
- 客户端网络断线
- Gateway重启或崩溃
- 房间迁移导致的临时断线
- 负载均衡切换连接

### 迁移过程中的消息处理

```typescript
// Worker侧：暂停期间缓存消息
if (this.isPaused(roomId)) {
  this.messageQueue.push({ roomId, message });
  return;
}

// 迁移完成后，目标Worker从队列重放
```

## 批量迁移

### 自动平衡

```typescript
@Injectable()
export class LoadBalancerService {
  /**
   * 自动平衡Worker负载
   */
  async autoBalance(): Promise<void> {
    // 1. 获取所有Worker负载
    const workers = await this.getWorkerLoads();
    
    // 2. 找出高负载和低负载Worker
    const sorted = workers.sort((a, b) => b.load - a.load);
    const overloaded = sorted.slice(0, Math.ceil(workers.length / 3));
    const underloaded = sorted.slice(-Math.ceil(workers.length / 3));
    
    // 3. 计算迁移计划
    const migrations = this.planMigrations(overloaded, underloaded);
    
    // 4. 执行迁移
    for (const { roomId, targetWorkerId } of migrations) {
      await this.migration.migrateRoom(roomId, targetWorkerId);
      await this.sleep(1000); // 避免并发过高
    }
  }
}
```

## 监控告警

### 关键指标

- 迁移成功率
- 迁移耗时
- 迁移期间消息丢失
- 客户端断线重连率

### 日志示例

```log
[Migration] Starting migration: room-abc123 → worker-new
[Migration] Paused room room-abc123
[Migration] Saved snapshot for room-abc123
[Migration] Sent takeover request to worker-new
[Migration] Received takeover confirmation
[Migration] Updated room route: room-abc123 → worker-new
[Migration] Broadcasted migration to gateways
[Migration] Closed local room room-abc123
[Migration] Migration completed: room-abc123 → worker-new (1.2s)
```

## 下一步

- [部署配置](./08_deployment.md)
- [监控运维](./08_deployment.md#监控)

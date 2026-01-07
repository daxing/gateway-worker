# 热更新方案

## 概述

本文档描述基于**主动迁移+快速切换**的热更新方案，实现 Gateway 和 Worker 的零停机更新。

## 设计目标

- ✅ **零停机**：服务持续可用，无感知更新
- ✅ **快速切换**：1-5分钟完成更新
- ✅ **状态保留**：房间状态和玩家连接完整保留
- ✅ **自动化**：最小化人工介入
- ✅ **可回滚**：支持快速回滚到旧版本

## 方案选择：主动迁移+快速切换

### 核心思想

在滚动更新的基础上，主动触发房间/连接的迁移，而不是等待自然结束。

### 适用场景

- 部署频率：每天1-3次
- 更新窗口：可接受1-5分钟
- 用户体验：短暂重连（1-2秒）可接受
- 资源：可临时运行双倍实例

## 架构设计

### 系统组件

```
┌─────────────────────────────────────────────────────────┐
│                   Admin API / 运维脚本                    │
│          (协调热更新流程、监控进度、处理回滚)              │
└───────────────────────┬─────────────────────────────────┘
                        │
        ┌───────────────┼───────────────┐
        │               │               │
┌───────▼──────┐ ┌──────▼─────┐ ┌──────▼─────┐
│LoadBalancer  │ │Migration   │ │Monitor     │
│Service       │ │Planner     │ │Service     │
└──────────────┘ └────────────┘ └────────────┘
        │               │               │
        └───────────────┴───────────────┘
                        │
        ┌───────────────┴───────────────┐
        │                               │
┌───────▼──────┐               ┌────────▼──────┐
│Gateway Nodes │               │ Worker Nodes  │
│ - draining   │               │ - draining    │
│ - migration  │               │ - migration   │
└──────────────┘               └───────────────┘
```

### 核心服务

#### 1. LoadBalancer Service

**职责**：智能负载评估和节点选择

```typescript
interface WorkerLoad {
  workerId: string;
  roomCount: number;
  playerCount: number;
  maxRooms: number;
  roomUtilization: number;      // 0-1
  cpuUsage?: number;
  memoryUsage?: number;
  lastHeartbeat: number;
  status: 'active' | 'draining';
  score: number;                 // 综合负载评分
}
```

**功能**：
- 收集节点负载信息
- 计算综合负载评分（0-100，越低越好）
- 选择最佳节点（创建房间、迁移目标）
- 健康检查和节点过滤

#### 2. Migration Planner Service

**职责**：迁移计划生成和执行

```typescript
interface MigrationPlan {
  sourceWorkerId: string;
  totalRooms: number;
  strategy: 'balanced' | 'affinity' | 'manual';
  assignments: Array<{
    targetWorkerId: string;
    roomIds: string[];
    roomCount: number;
  }>;
  estimatedTime: number;
  risks: string[];
}
```

**功能**：
- 生成迁移计划（按负载均衡或游戏类型亲和性）
- 批量迁移执行
- 进度追踪
- 失败重试

#### 3. Monitor Service

**职责**：监控和告警

**功能**：
- 迁移进度实时监控
- 异常检测和告警
- 性能指标收集
- 健康检查

## 更新流程

### Gateway 热更新流程

```
┌────────────────────────────────────────────────────────┐
│ Phase 1: 准备新Gateway                                  │
└────────────────────────────────────────────────────────┘
                        ↓
    部署 Gateway-new（版本2.0）
    状态：active，开始接受新连接
    Redis注册：gw:gateway:gateway-new

┌────────────────────────────────────────────────────────┐
│ Phase 2: 标记旧Gateway为draining                        │
└────────────────────────────────────────────────────────┘
                        ↓
    POST /admin/gateway/gateway-1/drain
    - status: active → draining
    - 停止接受新连接
    - 现有连接保持

┌────────────────────────────────────────────────────────┐
│ Phase 3: 主动通知客户端重连                              │
└────────────────────────────────────────────────────────┘
                        ↓
    POST /admin/gateway/gateway-1/notify-reconnect
    - 发送 MSG_RECONNECT 消息到所有连接
    - 客户端收到后自动重连
    - 新连接路由到 Gateway-new

┌────────────────────────────────────────────────────────┐
│ Phase 4: 等待连接迁移完成                                │
└────────────────────────────────────────────────────────┘
                        ↓
    监控连接数： gateway-1.connectionCount → 0
    - 正常情况：30-60秒内完成
    - 超时设置：120秒
    - 剩余连接：强制断开

┌────────────────────────────────────────────────────────┐
│ Phase 5: 关闭旧Gateway                                  │
└────────────────────────────────────────────────────────┘
                        ↓
    kubectl delete pod gateway-1  # 或 docker stop
    - Redis自动清理（TTL过期）
    - 释放资源

┌────────────────────────────────────────────────────────┐
│ Phase 6: 验证新Gateway                                  │
└────────────────────────────────────────────────────────┘
                        ↓
    GET /admin/gateway/gateway-new/health
    - 检查连接数、错误率
    - 验证功能正常
    完成 ✅
```

**时间预估**：1-3分钟

### Worker 热更新流程

```
┌────────────────────────────────────────────────────────┐
│ Phase 1: 准备新Worker                                   │
└────────────────────────────────────────────────────────┘
                        ↓
    部署 Worker-new（版本2.0）
    状态：active，可接受房间创建
    Redis注册：gw:worker:worker-new

┌────────────────────────────────────────────────────────┐
│ Phase 2: 标记旧Worker为draining                         │
└────────────────────────────────────────────────────────┘
                        ↓
    POST /admin/worker/worker-1/drain
    - status: active → draining
    - 停止接受新房间创建
    - 现有房间继续运行

┌────────────────────────────────────────────────────────┐
│ Phase 3: 生成迁移计划                                   │
└────────────────────────────────────────────────────────┘
                        ↓
    POST /admin/migration/plan
    {
      "sourceWorkerId": "worker-1",
      "strategy": "balanced"  // 或 "affinity"
    }
    
    返回：
    {
      "totalRooms": 50,
      "assignments": [
        {"target": "worker-2", "rooms": 15},
        {"target": "worker-3", "rooms": 15},
        {"target": "worker-new", "rooms": 20}
      ],
      "estimatedTime": 10000  // 10秒
    }

┌────────────────────────────────────────────────────────┐
│ Phase 4: 执行批量迁移                                    │
└────────────────────────────────────────────────────────┘
                        ↓
    POST /admin/migration/execute
    
    并发执行（10个房间/批次）：
    
    对每个房间：
    1. 创建快照（worker-1）
    2. 传输到目标Worker
    3. 恢复房间（worker-new）
    4. 重建玩家连接代理
    5. 通知玩家：MSG_ROOM_MIGRATION_COMPLETE
    6. 清理源房间（worker-1）
    
    进度：0/50 → 10/50 → 20/50 → ... → 50/50

┌────────────────────────────────────────────────────────┐
│ Phase 5: 验证迁移结果                                    │
└────────────────────────────────────────────────────────┘
                        ↓
    检查：
    - worker-1.roomCount == 0
    - 迁移失败房间数 < 5%
    - 目标Worker健康状态正常

┌────────────────────────────────────────────────────────┐
│ Phase 6: 关闭旧Worker                                   │
└────────────────────────────────────────────────────────┘
                        ↓
    kubectl delete pod worker-1
    - Redis自动清理
    - 释放资源
    完成 ✅
```

**时间预估**：2-5分钟（取决于房间数量）

## 负载均衡策略

### Worker选择算法

#### 1. 基础随机选择（现状）
```typescript
selectWorker(workers) {
  return workers[Math.floor(Math.random() * workers.length)];
}
```

#### 2. 最少连接数（实现目标）
```typescript
selectWorker(workers: WorkerLoad[]) {
  // 过滤draining和不健康的
  const healthy = workers.filter(w => 
    w.status === 'active' && 
    Date.now() - w.lastHeartbeat < 30000
  );
  
  // 选择负载最低的
  return healthy.reduce((best, current) => 
    current.score < best.score ? current : best
  );
}
```

#### 3. 综合评分（推荐）
```typescript
calculateScore(worker: WorkerLoad): number {
  let score = 0;
  
  // 房间利用率 (0-40分)
  score += worker.roomUtilization * 40;
  
  // 玩家密度 (0-30分)
  const density = worker.playerCount / (worker.roomCount || 1) / 50;
  score += Math.min(density, 1) * 30;
  
  // 内存使用率 (0-20分)
  if (worker.memoryUsage) {
    score += (worker.memoryUsage / 100) * 20;
  }
  
  // 响应时间 (0-10分)
  if (worker.avgResponseTime) {
    score += Math.min(worker.avgResponseTime / 1000, 1) * 10;
  }
  
  // Draining惩罚
  if (worker.status === 'draining') {
    score += 1000;
  }
  
  return score;
}
```

### 迁移目标分配策略

#### 1. 均衡分配（默认）
```typescript
// 按容量比例分配
const totalCapacity = targets.reduce((sum, w) => 
  sum + (w.maxRooms - w.roomCount), 0
);

for (const target of targets) {
  const ratio = (target.maxRooms - target.roomCount) / totalCapacity;
  target.assignedRooms = Math.ceil(totalRooms * ratio);
}
```

#### 2. 游戏类型亲和性
```typescript
// 按游戏类型分组房间
const roomsByType = groupBy(rooms, r => r.gameType);

// 为每种类型选择最佳Worker
for (const [gameType, typeRooms] of roomsByType) {
  const suitableWorkers = targets.filter(w =>
    w.gameTypes.includes(gameType)
  );
  
  const best = selectBestWorker(suitableWorkers);
  assign(best, typeRooms);
}
```

## API 设计

### 集群管理

#### GET /api/admin/cluster/status
获取集群整体状态

**Response:**
```json
{
  "timestamp": 1704672000000,
  "gateways": [
    {
      "id": "gateway-1",
      "status": "active",
      "connectionCount": 500,
      "uptime": 3600000
    }
  ],
  "workers": [
    {
      "id": "worker-1",
      "status": "draining",
      "roomCount": 20,
      "playerCount": 150,
      "utilization": 0.4,
      "load": {
        "score": 35.5,
        "roomUtilization": 0.4,
        "memoryUsage": 65.2
      }
    }
  ],
  "summary": {
    "totalGateways": 3,
    "totalWorkers": 4,
    "totalConnections": 1500,
    "totalRooms": 80,
    "totalPlayers": 600,
    "healthyNodes": 6,
    "drainingNodes": 1
  }
}
```

#### GET /api/admin/worker/:workerId/load
获取Worker详细负载信息

**Response:**
```json
{
  "workerId": "worker-1",
  "load": {
    "score": 35.5,
    "roomCount": 20,
    "playerCount": 150,
    "maxRooms": 50,
    "roomUtilization": 0.4,
    "playerDensity": 7.5,
    "memoryUsage": 65.2,
    "cpuUsage": 45.0,
    "avgResponseTime": 120
  },
  "rooms": [
    {
      "roomId": "room-1",
      "gameType": "poker",
      "playerCount": 8,
      "age": 120000
    }
  ],
  "recommendations": {
    "shouldScale": false,
    "canAcceptMigration": true,
    "availableCapacity": 30
  }
}
```

### 迁移管理

#### POST /api/admin/migration/plan
生成迁移计划

**Request:**
```json
{
  "sourceWorkerId": "worker-1",
  "strategy": "balanced",
  "targetWorkerIds": ["worker-2", "worker-3"]  // 可选
}
```

**Response:**
```json
{
  "plan": {
    "sourceWorkerId": "worker-1",
    "totalRooms": 50,
    "strategy": "balanced",
    "assignments": [
      {
        "targetWorkerId": "worker-2",
        "roomIds": ["room-1", "room-2", ...],
        "roomCount": 25
      },
      {
        "targetWorkerId": "worker-3",
        "roomIds": ["room-26", "room-27", ...],
        "roomCount": 25
      }
    ],
    "estimatedTime": 10000,
    "risks": []
  }
}
```

#### POST /api/admin/migration/execute
执行迁移计划

**Request:**
```json
{
  "plan": { /* 迁移计划 */ },
  "config": {
    "parallelism": 10,
    "timeout": 300000
  }
}
```

**Response:**
```json
{
  "migrationId": "mig-123",
  "status": "started",
  "startTime": 1704672000000
}
```

#### GET /api/admin/migration/:migrationId/status
查询迁移进度

**Response:**
```json
{
  "migrationId": "mig-123",
  "status": "running",
  "progress": {
    "total": 50,
    "completed": 30,
    "failed": 2,
    "percentage": 60
  },
  "startTime": 1704672000000,
  "estimatedCompletionTime": 1704672050000,
  "errors": [
    {
      "roomId": "room-15",
      "error": "Snapshot creation timeout",
      "timestamp": 1704672030000
    }
  ]
}
```

#### POST /api/admin/migration/:migrationId/rollback
回滚迁移

**Response:**
```json
{
  "success": true,
  "rollbackTime": 5000,
  "restoredRooms": 48
}
```

### Gateway管理

#### POST /api/admin/gateway/:gatewayId/drain
标记Gateway为draining

**Response:**
```json
{
  "success": true,
  "gatewayId": "gateway-1",
  "status": "draining",
  "connectionCount": 500
}
```

#### POST /api/admin/gateway/:gatewayId/notify-reconnect
通知客户端重连

**Request:**
```json
{
  "reason": "server_update",
  "gracePeriod": 5000  // 5秒宽限期
}
```

**Response:**
```json
{
  "success": true,
  "notifiedConnections": 500,
  "failedNotifications": 2
}
```

### 滚动更新

#### POST /api/admin/rolling-update/start
启动滚动更新

**Request:**
```json
{
  "targetType": "worker",
  "targetIds": ["worker-1", "worker-2", "worker-3"],
  "newVersion": "2.0.0",
  "config": {
    "maxConcurrent": 1,
    "waitBetween": 30,
    "healthCheckTimeout": 60,
    "autoRollback": true
  }
}
```

**Response:**
```json
{
  "updateId": "upd-456",
  "affectedNodes": ["worker-1", "worker-2", "worker-3"],
  "estimatedDuration": 300,
  "status": "started"
}
```

#### GET /api/admin/rolling-update/:updateId/status
查询更新状态

**Response:**
```json
{
  "updateId": "upd-456",
  "status": "running",
  "currentNode": "worker-2",
  "progress": {
    "total": 3,
    "completed": 1,
    "failed": 0,
    "percentage": 33
  },
  "nodes": [
    {
      "nodeId": "worker-1",
      "status": "completed",
      "duration": 120000
    },
    {
      "nodeId": "worker-2",
      "status": "migrating",
      "progress": 65
    },
    {
      "nodeId": "worker-3",
      "status": "pending"
    }
  ]
}
```

## 运维脚本

### 单Worker滚动更新

```bash
#!/bin/bash
# scripts/rolling-update-worker.sh

WORKER_ID=$1
NEW_VERSION=$2

echo "🔄 Starting rolling update for $WORKER_ID"

# 1. 标记为draining
curl -X POST http://admin-api/worker/${WORKER_ID}/drain

# 2. 生成迁移计划
PLAN=$(curl -s http://admin-api/migration/plan \
  -d "{\"sourceWorkerId\":\"${WORKER_ID}\",\"strategy\":\"balanced\"}")

# 3. 执行迁移
MIGRATION_ID=$(curl -s -X POST http://admin-api/migration/execute \
  -d "$PLAN" | jq -r '.migrationId')

# 4. 监控进度
while true; do
  STATUS=$(curl -s http://admin-api/migration/${MIGRATION_ID}/status)
  STATE=$(echo $STATUS | jq -r '.status')
  PROGRESS=$(echo $STATUS | jq -r '.progress.percentage')
  
  echo "Progress: ${PROGRESS}%"
  
  [ "$STATE" = "completed" ] && break
  [ "$STATE" = "failed" ] && exit 1
  
  sleep 5
done

# 5. 重启Worker
kubectl delete pod ${WORKER_ID}

echo "✅ Update completed"
```

### 批量Worker更新

```bash
#!/bin/bash
# scripts/rolling-update-all-workers.sh

NEW_VERSION=$1
WORKERS=$(curl -s http://admin-api/workers | jq -r '.workers[].id')

for WORKER in $WORKERS; do
  echo "Updating $WORKER..."
  ./scripts/rolling-update-worker.sh $WORKER $NEW_VERSION
  
  if [ $? -ne 0 ]; then
    echo "❌ Failed, stopping rollout"
    exit 1
  fi
  
  sleep 30
done

echo "✅ All workers updated"
```

### Gateway滚动更新

```bash
#!/bin/bash
# scripts/rolling-update-gateway.sh

GATEWAY_ID=$1

echo "🔄 Starting rolling update for $GATEWAY_ID"

# 1. 标记为draining
curl -X POST http://admin-api/gateway/${GATEWAY_ID}/drain

# 2. 通知重连
curl -X POST http://admin-api/gateway/${GATEWAY_ID}/notify-reconnect

# 3. 等待连接迁移
for i in {1..60}; do
  CONN_COUNT=$(curl -s http://admin-api/gateway/${GATEWAY_ID}/status \
    | jq -r '.connectionCount')
  
  echo "Remaining connections: $CONN_COUNT"
  [ "$CONN_COUNT" -eq 0 ] && break
  
  sleep 2
done

# 4. 重启Gateway
kubectl delete pod ${GATEWAY_ID}

echo "✅ Gateway updated"
```

## 监控与告警

### Prometheus指标

```prometheus
# 迁移相关
roomkit_migration_duration_seconds{source,target}
roomkit_migration_success_total{source,target}
roomkit_migration_failure_total{source,target,reason}
roomkit_migration_rooms_total{status}

# Worker负载
roomkit_worker_load_score{worker_id}
roomkit_worker_room_count{worker_id}
roomkit_worker_room_utilization{worker_id}
roomkit_worker_player_count{worker_id}

# 滚动更新
roomkit_rolling_update_duration_seconds{type}
roomkit_rolling_update_status{update_id,status}
roomkit_rolling_update_nodes_total{status}
```

### 告警规则

```yaml
groups:
  - name: roomkit_hot_update
    rules:
      - alert: MigrationTooSlow
        expr: roomkit_migration_duration_seconds > 300
        annotations:
          summary: "Migration taking longer than 5 minutes"
          
      - alert: MigrationHighFailureRate
        expr: |
          rate(roomkit_migration_failure_total[5m]) 
          / rate(roomkit_migration_success_total[5m]) > 0.1
        annotations:
          summary: "Migration failure rate > 10%"
          
      - alert: WorkerOverloaded
        expr: roomkit_worker_load_score > 90
        for: 5m
        annotations:
          summary: "Worker {{ $labels.worker_id }} overloaded"
          
      - alert: RollingUpdateStuck
        expr: |
          roomkit_rolling_update_status{status="running"} == 1
        for: 30m
        annotations:
          summary: "Rolling update stuck for 30 minutes"
```

## 风险控制

### 容量检查

```typescript
// 迁移前检查目标容量
function validateMigrationCapacity(
  plan: MigrationPlan,
  workers: WorkerLoad[]
): ValidationResult {
  for (const assignment of plan.assignments) {
    const target = workers.find(w => w.workerId === assignment.targetWorkerId);
    
    if (!target) {
      return { valid: false, error: 'Target worker not found' };
    }
    
    const available = target.maxRooms - target.roomCount;
    
    if (available < assignment.roomCount) {
      return {
        valid: false,
        error: `Insufficient capacity: ${available} < ${assignment.roomCount}`
      };
    }
  }
  
  return { valid: true };
}
```

### 失败重试

```typescript
// 迁移失败重试逻辑
async function migrateRoomWithRetry(
  roomId: string,
  targetWorkerId: string,
  maxRetries = 3
): Promise<boolean> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await migrateRoom(roomId, targetWorkerId);
      return true;
    } catch (error) {
      logger.warn(`Migration failed (attempt ${attempt}/${maxRetries})`, error);
      
      if (attempt < maxRetries) {
        await sleep(1000 * attempt); // 指数退避
      }
    }
  }
  
  return false;
}
```

### 自动回滚

```typescript
// 检测到失败时自动回滚
async function executeWithAutoRollback(
  plan: MigrationPlan,
  threshold: number = 0.1  // 10%失败率
): Promise<MigrationResult> {
  const results = await executeMigrationPlan(plan);
  
  const failureRate = results.failed / results.total;
  
  if (failureRate > threshold) {
    logger.error(`Failure rate ${failureRate} exceeds threshold ${threshold}`);
    logger.info('Starting automatic rollback...');
    
    await rollbackMigration(results.migrationId);
    
    return {
      success: false,
      error: 'Auto-rollback triggered due to high failure rate',
      rollbackCompleted: true
    };
  }
  
  return { success: true };
}
```

## 性能优化

### 并发控制

```typescript
// 限制并发迁移数量
async function executeMigrationPlan(
  plan: MigrationPlan,
  parallelism: number = 10
): Promise<void> {
  const queue = [...plan.assignments];
  const running: Promise<void>[] = [];
  
  while (queue.length > 0 || running.length > 0) {
    // 保持并发数
    while (running.length < parallelism && queue.length > 0) {
      const assignment = queue.shift()!;
      const promise = migrateRooms(assignment).finally(() => {
        const index = running.indexOf(promise);
        if (index > -1) running.splice(index, 1);
      });
      running.push(promise);
    }
    
    // 等待任一任务完成
    if (running.length > 0) {
      await Promise.race(running);
    }
  }
}
```

### 快照优化

```typescript
// 增量快照（仅序列化变更）
class IncrementalSnapshot {
  createIncremental(room: Room, lastSnapshot?: RoomSnapshot): RoomSnapshot {
    if (!lastSnapshot) {
      return room.createSnapshot(); // 全量快照
    }
    
    // 仅包含变更部分
    return {
      ...lastSnapshot,
      state: this.diffState(lastSnapshot.state, room.state),
      players: this.diffPlayers(lastSnapshot.players, room.players),
      version: lastSnapshot.version + 1,
      incremental: true,
    };
  }
}
```

## 最佳实践

### 1. 分批更新

- 不要同时更新所有节点
- 建议每次更新1-2个节点
- 观察稳定后再继续

### 2. 错峰更新

- 避开业务高峰期
- 选择凌晨或低谷时段
- 关注用户活跃度曲线

### 3. 灰度发布

- 先更新少量节点（10-20%）
- 观察错误率和性能指标
- 确认无问题后全量更新

### 4. 监控告警

- 配置关键指标告警
- 实时监控迁移进度
- 准备回滚预案

### 5. 演练测试

- 在测试环境充分验证
- 模拟各种故障场景
- 验证回滚流程

## 总结

本方案通过**主动迁移+快速切换**实现了：

- ✅ 1-5分钟完成热更新
- ✅ 零停机，服务持续可用
- ✅ 状态完整保留（房间+玩家）
- ✅ 智能负载均衡
- ✅ 自动化运维
- ✅ 失败自动回滚

适用于需要频繁部署、追求高可用性的生产环境。

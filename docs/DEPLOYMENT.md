# 部署指南

本指南介绍如何在不同环境中部署 Gateway-Worker 分布式游戏服务器框架。

## 目录

- [开发环境部署](#开发环境部署)
- [生产环境部署](#生产环境部署)
- [Kubernetes部署](#kubernetes部署)
- [性能优化](#性能优化)
- [监控和告警](#监控和告警)
- [故障排查](#故障排查)

## 开发环境部署

### 前置要求

- Docker 20+
- Docker Compose 2.0+
- Node.js 18+ (本地开发)
- pnpm 8+

### 快速启动

```bash
# 1. 克隆代码
git clone <repository-url>
cd gateway-worker-lab

# 2. 安装依赖
pnpm install

# 3. 启动开发环境Redis
pnpm dev:redis

# 4. 启动Gateway (终端1)
pnpm dev:gateway

# 5. 启动Worker (终端2)
pnpm dev:worker
```

### Docker开发环境

```bash
# 使用开发环境配置
docker compose -f docker-compose.dev.yml up -d

# 查看日志
docker compose -f docker-compose.dev.yml logs -f

# 停止
docker compose -f docker-compose.dev.yml down
```

## 生产环境部署

### 架构建议

```
                   Internet
                      │
                      ▼
              ┌──────────────┐
              │  Load Balancer│
              │   (Nginx)     │
              └───────┬───────┘
                      │
        ┌─────────────┼─────────────┐
        ▼             ▼             ▼
   ┌─────────┐  ┌─────────┐  ┌─────────┐
   │Gateway 1│  │Gateway 2│  │Gateway 3│
   └────┬────┘  └────┬────┘  └────┬────┘
        │            │            │
        └────────────┼────────────┘
                     │
              ┌──────┴──────┐
              │ Redis Cluster│
              └──────┬──────┘
                     │
        ┌────────────┼────────────┐
        ▼            ▼            ▼
   ┌─────────┐  ┌─────────┐  ┌─────────┐
   │Worker 1 │  │Worker 2 │  │Worker 3 │
   └─────────┘  └─────────┘  └─────────┘
```

### 使用Docker Compose部署

#### 1. 准备配置文件

```bash
# 创建环境变量文件
cp .env.example .env

# 编辑配置
vim .env
```

示例 `.env` 文件：

```env
# Redis配置
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=your-strong-password

# Gateway配置
GATEWAY_MAX_CONNECTIONS=10000
GATEWAY_HEARTBEAT_INTERVAL=30000

# Worker配置
WORKER_MAX_ROOMS=1000

# 监控
GRAFANA_ADMIN_PASSWORD=your-admin-password
```

#### 2. 构建和启动

```bash
# 构建镜像
docker compose -f docker-compose.prod.yml build

# 启动所有服务
docker compose -f docker-compose.prod.yml up -d

# 验证服务状态
docker compose -f docker-compose.prod.yml ps

# 查看日志
docker compose -f docker-compose.prod.yml logs -f gateway1
```

#### 3. 健康检查

```bash
# 检查Gateway健康状态
curl http://localhost/health

# 检查Redis连接
docker compose -f docker-compose.prod.yml exec redis redis-cli ping

# 查看Gateway连接数
curl http://localhost/gateway/admin/stats

# 查看Worker房间数
curl http://localhost/worker/admin/stats
```

### 独立部署

#### Gateway部署

```bash
# 构建
docker build -f Dockerfile.gateway -t gateway:latest .

# 运行
docker run -d \
  --name gateway-1 \
  -p 3001:3000 \
  -e GATEWAY_ID=gateway-1 \
  -e REDIS_HOST=your-redis-host \
  -e REDIS_PORT=6379 \
  -e MAX_CONNECTIONS=10000 \
  --restart unless-stopped \
  gateway:latest
```

#### Worker部署

```bash
# 构建
docker build -f Dockerfile.worker -t worker:latest .

# 运行
docker run -d \
  --name worker-1 \
  -e WORKER_ID=worker-1 \
  -e REDIS_HOST=your-redis-host \
  -e REDIS_PORT=6379 \
  -e GAME_TYPES=poker,chess \
  -e MAX_ROOMS=1000 \
  --restart unless-stopped \
  worker:latest
```

## Kubernetes部署

### 前置条件

- Kubernetes 1.20+
- kubectl 配置完成
- Helm 3+ (可选)

### 部署步骤

#### 1. 创建命名空间

```bash
kubectl create namespace gameframe
```

#### 2. 部署Redis

```yaml
# k8s/redis-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: redis
  namespace: gameframe
spec:
  replicas: 1
  selector:
    matchLabels:
      app: redis
  template:
    metadata:
      labels:
        app: redis
    spec:
      containers:
      - name: redis
        image: redis:7-alpine
        ports:
        - containerPort: 6379
        volumeMounts:
        - name: redis-data
          mountPath: /data
      volumes:
      - name: redis-data
        persistentVolumeClaim:
          claimName: redis-pvc
---
apiVersion: v1
kind: Service
metadata:
  name: redis
  namespace: gameframe
spec:
  selector:
    app: redis
  ports:
  - port: 6379
    targetPort: 6379
```

#### 3. 部署Gateway

```yaml
# k8s/gateway-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: gateway
  namespace: gameframe
spec:
  replicas: 3
  selector:
    matchLabels:
      app: gateway
  template:
    metadata:
      labels:
        app: gateway
    spec:
      containers:
      - name: gateway
        image: your-registry/gateway:latest
        ports:
        - containerPort: 3000
          name: websocket
        - containerPort: 3001
          name: admin
        env:
        - name: NODE_ENV
          value: "production"
        - name: GATEWAY_ID
          valueFrom:
            fieldRef:
              fieldPath: metadata.name
        - name: REDIS_HOST
          value: "redis"
        - name: REDIS_PORT
          value: "6379"
        resources:
          limits:
            cpu: "2"
            memory: "2Gi"
          requests:
            cpu: "1"
            memory: "1Gi"
        livenessProbe:
          httpGet:
            path: /health
            port: 3001
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /health
            port: 3001
          initialDelaySeconds: 5
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: gateway
  namespace: gameframe
spec:
  type: LoadBalancer
  selector:
    app: gateway
  ports:
  - port: 80
    targetPort: 3000
    name: websocket
  - port: 8080
    targetPort: 3001
    name: admin
```

#### 4. 部署Worker

```yaml
# k8s/worker-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: worker
  namespace: gameframe
spec:
  replicas: 3
  selector:
    matchLabels:
      app: worker
  template:
    metadata:
      labels:
        app: worker
    spec:
      containers:
      - name: worker
        image: your-registry/worker:latest
        ports:
        - containerPort: 3002
          name: admin
        env:
        - name: NODE_ENV
          value: "production"
        - name: WORKER_ID
          valueFrom:
            fieldRef:
              fieldPath: metadata.name
        - name: REDIS_HOST
          value: "redis"
        - name: REDIS_PORT
          value: "6379"
        - name: MAX_ROOMS
          value: "1000"
        resources:
          limits:
            cpu: "4"
            memory: "4Gi"
          requests:
            cpu: "2"
            memory: "2Gi"
```

#### 5. 应用配置

```bash
kubectl apply -f k8s/redis-deployment.yaml
kubectl apply -f k8s/gateway-deployment.yaml
kubectl apply -f k8s/worker-deployment.yaml

# 查看状态
kubectl get pods -n gameframe
kubectl get svc -n gameframe
```

### 自动扩缩容

```yaml
# k8s/gateway-hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: gateway-hpa
  namespace: gameframe
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: gateway
  minReplicas: 3
  maxReplicas: 10
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
  - type: Resource
    resource:
      name: memory
      target:
        type: Utilization
        averageUtilization: 80
```

## 性能优化

### Redis优化

```conf
# redis.conf

# 网络优化
tcp-backlog 4096
timeout 0
tcp-keepalive 300

# 内存优化
maxmemory 8gb
maxmemory-policy allkeys-lru
lazyfree-lazy-eviction yes
lazyfree-lazy-expire yes

# 持久化优化
save ""  # 如果不需要持久化，禁用RDB
appendonly yes
appendfsync everysec
no-appendfsync-on-rewrite yes

# 性能参数
hz 100
dynamic-hz yes
```

### Gateway优化

```typescript
// 环境变量配置
MAX_CONNECTIONS=20000
HEARTBEAT_INTERVAL=30000
MESSAGE_RATE_LIMIT=100
CONNECTION_RATE_LIMIT=50
```

### Worker优化

```typescript
// 环境变量配置
MAX_ROOMS=2000
ROOM_CLEANUP_INTERVAL=60000
CIRCUIT_BREAKER_THRESHOLD=5
```

### 系统级优化

```bash
# /etc/sysctl.conf

# 网络参数
net.core.somaxconn = 4096
net.ipv4.tcp_max_syn_backlog = 4096
net.ipv4.ip_local_port_range = 10000 65000
net.ipv4.tcp_tw_reuse = 1

# 文件描述符
fs.file-max = 1000000
```

## 监控和告警

### Prometheus + Grafana

访问 `http://your-host:3000` 查看Grafana仪表板（默认用户名/密码：admin/admin）

关键指标：

- **Gateway指标**
  - `gateway_connections_total` - 总连接数
  - `gateway_messages_total` - 消息总数
  - `gateway_message_latency` - 消息延迟
  
- **Worker指标**
  - `worker_rooms_total` - 房间总数
  - `worker_players_total` - 玩家总数
  - `worker_message_processing_duration` - 消息处理时间

- **Redis指标**
  - `redis_connected_clients` - 连接客户端数
  - `redis_used_memory_bytes` - 内存使用
  - `redis_commands_processed_total` - 命令处理数

### 告警规则

创建 Prometheus 告警规则：

```yaml
# config/alert-rules.yml
groups:
  - name: gateway-worker-alerts
    interval: 30s
    rules:
      - alert: GatewayHighConnectionCount
        expr: gateway_connections_total > 9000
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "Gateway连接数过高"
          
      - alert: WorkerHighMemoryUsage
        expr: worker_memory_usage_bytes > 3.5e9
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "Worker内存使用过高"
          
      - alert: RedisDown
        expr: up{job="redis"} == 0
        for: 1m
        labels:
          severity: critical
        annotations:
          summary: "Redis服务不可用"
```

## 故障排查

### 常见问题

#### 1. Gateway连接失败

```bash
# 检查Gateway日志
docker logs gateway1

# 检查Redis连接
docker exec gateway1 nc -zv redis 6379

# 检查端口
netstat -tlnp | grep 3000
```

#### 2. Worker无法注册

```bash
# 检查Worker日志
docker logs worker1

# 检查Worker在Redis中的注册信息
docker exec redis redis-cli HGETALL gf:worker:worker-1

# 检查Redis订阅
docker exec redis redis-cli PUBSUB CHANNELS "gf:*"
```

#### 3. 消息丢失

```bash
# 检查Redis内存
docker exec redis redis-cli INFO memory

# 检查消息队列积压
docker exec redis redis-cli PUBSUB NUMSUB gf:broadcast

# 检查网络延迟
ping redis-host
```

### 日志收集

使用ELK或Loki收集日志：

```yaml
# docker-compose.prod.yml 添加日志驱动
services:
  gateway1:
    logging:
      driver: "json-file"
      options:
        max-size: "100m"
        max-file: "5"
```

## 备份和恢复

### Redis备份

```bash
# 手动备份
docker exec redis redis-cli BGSAVE

# 定时备份脚本
#!/bin/bash
DATE=$(date +%Y%m%d_%H%M%S)
docker exec redis redis-cli BGSAVE
docker cp redis:/data/dump.rdb /backup/redis-$DATE.rdb
```

### 数据迁移

参考 [房间迁移文档](../docs/FRAMEWORK_DESIGN.md#8-管理与运维)

## 安全建议

1. **Redis安全**
   - 设置强密码：`requirepass your-strong-password`
   - 绑定内网IP：`bind 10.0.0.1`
   - 禁用危险命令：`rename-command FLUSHALL ""`

2. **网络安全**
   - 使用HTTPS/WSS
   - 配置防火墙规则
   - 使用VPC隔离

3. **应用安全**
   - 实现Token验证
   - 添加请求签名
   - 启用速率限制

## 更多资源

- [Framework Design](../docs/FRAMEWORK_DESIGN.md)
- [API文档](../docs/api.md)
- [架构设计](../README.md#系统架构)

---

如有问题，请提交 Issue 或查看文档。

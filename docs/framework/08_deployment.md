# 部署配置

## 概述

本文档描述框架的部署架构、配置和运维实践。

## 部署架构

### 单机开发环境

```
┌─────────────────────────────────┐
│         开发机                   │
│  ┌──────────┐  ┌──────────┐    │
│  │ Gateway  │  │  Worker  │    │
│  │  :27100  │  │  :18083  │    │
│  └──────────┘  └──────────┘    │
│         │           │           │
│  ┌──────────────────┐           │
│  │     Redis        │           │
│  │     :6379        │           │
│  └──────────────────┘           │
└─────────────────────────────────┘
```

### 生产环境（单节点）

```
           ┌─────────────┐
           │  Nginx LB   │
           │   :80/443   │
           └──────┬──────┘
                  │
    ┌─────────────┴─────────────┐
    │                           │
┌───▼────┐                 ┌────▼───┐
│Gateway1│                 │Gateway2│
│ :27100 │                 │ :27101 │
└───┬────┘                 └────┬───┘
    │                           │
    └─────────────┬─────────────┘
                  │
         ┌────────▼────────┐
         │  Redis Sentinel │
         │      :6379      │
         └────────┬────────┘
                  │
    ┌─────────────┴─────────────┐
    │                           │
┌───▼────┐                 ┌────▼───┐
│Worker1 │                 │Worker2 │
│ :18083 │                 │ :18084 │
└────────┘                 └────────┘
```

### 生产环境（多节点）

```
                  ┌─────────────┐
                  │ DNS/ALB     │
                  └──────┬──────┘
                         │
        ┌────────────────┼────────────────┐
        │                │                │
   ┌────▼────┐     ┌─────▼────┐    ┌─────▼────┐
   │ Node 1  │     │  Node 2  │    │  Node 3  │
   ├─────────┤     ├──────────┤    ├──────────┤
   │Gateway  │     │ Gateway  │    │ Gateway  │
   │Worker   │     │ Worker   │    │ Worker   │
   └────┬────┘     └─────┬────┘    └─────┬────┘
        │                │                │
        └────────────────┼────────────────┘
                         │
                  ┌──────▼──────┐
                  │Redis Cluster│
                  │   3 Master  │
                  │   3 Replica │
                  └─────────────┘
```

## 环境变量配置

### Gateway配置

```bash
# .env
# Gateway配置
GW_GATEWAY_ID=gateway-1                # Gateway ID（可选，自动生成）
GW_GATEWAY_PORT=27100                  # WebSocket端口
GW_ADMIN_PORT=18081                    # Admin API端口

# Redis配置
GW_REDIS_HOST=localhost                # Redis主机
GW_REDIS_PORT=6379                     # Redis端口
GW_REDIS_PASSWORD=your_password        # Redis密码
# 或使用URL
GW_REDIS_URL=redis://:password@localhost:6379

# 日志配置
LOG_LEVEL=info                         # debug | info | warn | error
```

### Worker配置

```bash
# .env
# Worker配置
GW_WORKER_ID=worker-1                  # Worker ID（可选，自动生成）
GW_ADMIN_PORT=18083                    # Admin API端口

# Redis配置
GW_REDIS_HOST=localhost
GW_REDIS_PORT=6379
GW_REDIS_PASSWORD=your_password
# 或使用URL
GW_REDIS_URL=redis://:password@localhost:6379

# 日志配置
LOG_LEVEL=info
```

## Redis配置

### 开发环境

```conf
# redis.conf
# 基本配置
bind 0.0.0.0
port 6379
requirepass GatewayWorkerRedis123

# 持久化
appendonly yes
appendfsync everysec

# 内存
maxmemory 512mb
maxmemory-policy volatile-ttl
```

### 生产环境（Sentinel）

#### Master配置
```conf
# redis-master.conf
bind 0.0.0.0
port 6379
requirepass your_strong_password
masterauth your_strong_password

# 持久化
appendonly yes
appendfsync everysec
save 900 1
save 300 10
save 60 10000

# 内存
maxmemory 2gb
maxmemory-policy volatile-ttl

# 安全
rename-command FLUSHDB ""
rename-command FLUSHALL ""
rename-command CONFIG ""
```

#### Sentinel配置
```conf
# sentinel.conf
port 26379
sentinel monitor mymaster 10.0.0.10 6379 2
sentinel auth-pass mymaster your_strong_password
sentinel down-after-milliseconds mymaster 5000
sentinel parallel-syncs mymaster 1
sentinel failover-timeout mymaster 10000
```

### 生产环境（Cluster）

```conf
# redis-cluster.conf
cluster-enabled yes
cluster-config-file nodes.conf
cluster-node-timeout 5000
cluster-require-full-coverage no

bind 0.0.0.0
port 6379
requirepass your_strong_password
masterauth your_strong_password

appendonly yes
appendfsync everysec
```

## 启动脚本

### 开发环境

```bash
#!/bin/bash
# start-dev.sh

# 启动Redis
redis-server config/redis.conf &

# 等待Redis就绪
sleep 2

# 启动Gateway
cd packages/gateway
GW_GATEWAY_PORT=27100 \
GW_REDIS_PASSWORD=GatewayWorkerRedis123 \
pnpm dev &

# 启动Worker
cd ../packages/worker
GW_WORKER_ID=worker-1 \
GW_REDIS_PASSWORD=GatewayWorkerRedis123 \
pnpm dev &

echo "Services started"
```

### 生产环境

#### Gateway启动脚本
```bash
#!/bin/bash
# start-gateway.sh

export GW_GATEWAY_ID=${HOSTNAME}
export GW_GATEWAY_PORT=27100
export GW_ADMIN_PORT=18081
export GW_REDIS_URL=${REDIS_URL}
export LOG_LEVEL=info
export NODE_ENV=production

# 确保构建完成
pnpm build

# 启动Gateway
node dist/main.js
```

#### Worker启动脚本
```bash
#!/bin/bash
# start-worker.sh

export GW_WORKER_ID=${HOSTNAME}
export GW_ADMIN_PORT=18083
export GW_REDIS_URL=${REDIS_URL}
export LOG_LEVEL=info
export NODE_ENV=production

# 确保构建完成
pnpm build

# 启动Worker
node dist/main.js
```

## Docker部署

### Dockerfile

#### Gateway
```dockerfile
# Dockerfile.gateway
FROM node:20-alpine

WORKDIR /app

# 安装pnpm
RUN npm install -g pnpm

# 复制依赖文件
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/gateway/package.json ./packages/gateway/
COPY packages/core/package.json ./packages/core/

# 安装依赖
RUN pnpm install --frozen-lockfile

# 复制源代码
COPY packages/core ./packages/core
COPY packages/gateway ./packages/gateway

# 构建
RUN pnpm --filter @roomkit/core build
RUN pnpm --filter @roomkit/gateway build

WORKDIR /app/packages/gateway

EXPOSE 27100 18081

CMD ["node", "dist/main.js"]
```

#### Worker
```dockerfile
# Dockerfile.worker
FROM node:20-alpine

WORKDIR /app

RUN npm install -g pnpm

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/worker/package.json ./packages/worker/
COPY packages/core/package.json ./packages/core/

RUN pnpm install --frozen-lockfile

COPY packages/core ./packages/core
COPY packages/worker ./packages/worker

RUN pnpm --filter @roomkit/core build
RUN pnpm --filter @roomkit/worker build

WORKDIR /app/packages/worker

EXPOSE 18083

CMD ["node", "dist/main.js"]
```

### docker-compose.yml

```yaml
version: '3.8'

services:
  redis:
    image: redis:7-alpine
    command: redis-server --requirepass ${REDIS_PASSWORD}
    ports:
      - "6379:6379"
    volumes:
      - redis-data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5

  gateway:
    build:
      context: .
      dockerfile: Dockerfile.gateway
    environment:
      - GW_GATEWAY_PORT=27100
      - GW_ADMIN_PORT=18081
      - GW_REDIS_HOST=redis
      - GW_REDIS_PORT=6379
      - GW_REDIS_PASSWORD=${REDIS_PASSWORD}
      - LOG_LEVEL=info
    ports:
      - "27100:27100"
      - "18081:18081"
    depends_on:
      redis:
        condition: service_healthy
    deploy:
      replicas: 2
      restart_policy:
        condition: on-failure

  worker:
    build:
      context: .
      dockerfile: Dockerfile.worker
    environment:
      - GW_ADMIN_PORT=18083
      - GW_REDIS_HOST=redis
      - GW_REDIS_PORT=6379
      - GW_REDIS_PASSWORD=${REDIS_PASSWORD}
      - LOG_LEVEL=info
    ports:
      - "18083-18084:18083"
    depends_on:
      redis:
        condition: service_healthy
    deploy:
      replicas: 2
      restart_policy:
        condition: on-failure

volumes:
  redis-data:
```

## Kubernetes部署

### Gateway Deployment

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: gateway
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
        env:
        - name: GW_GATEWAY_ID
          valueFrom:
            fieldRef:
              fieldPath: metadata.name
        - name: GW_GATEWAY_PORT
          value: "27100"
        - name: GW_REDIS_URL
          valueFrom:
            secretKeyRef:
              name: redis-secret
              key: url
        ports:
        - containerPort: 27100
          name: websocket
        - containerPort: 18081
          name: admin
        livenessProbe:
          httpGet:
            path: /health
            port: 18081
          initialDelaySeconds: 10
          periodSeconds: 10
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"
---
apiVersion: v1
kind: Service
metadata:
  name: gateway
spec:
  type: LoadBalancer
  ports:
  - port: 27100
    targetPort: 27100
    name: websocket
  selector:
    app: gateway
```

### Worker Deployment

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: worker
spec:
  replicas: 5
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
        env:
        - name: GW_WORKER_ID
          valueFrom:
            fieldRef:
              fieldPath: metadata.name
        - name: GW_REDIS_URL
          valueFrom:
            secretKeyRef:
              name: redis-secret
              key: url
        ports:
        - containerPort: 18083
          name: admin
        livenessProbe:
          httpGet:
            path: /health
            port: 18083
          initialDelaySeconds: 10
          periodSeconds: 10
        resources:
          requests:
            memory: "512Mi"
            cpu: "500m"
          limits:
            memory: "1Gi"
            cpu: "1000m"
        lifecycle:
          preStop:
            exec:
              command: ["/bin/sh", "-c", "sleep 60"]
      terminationGracePeriodSeconds: 90
```

## 监控

### Prometheus配置

```yaml
# prometheus.yml
scrape_configs:
  - job_name: 'gateway'
    static_configs:
      - targets: ['gateway-1:18081', 'gateway-2:18081']
  
  - job_name: 'worker'
    static_configs:
      - targets: ['worker-1:18083', 'worker-2:18083']
  
  - job_name: 'redis'
    static_configs:
      - targets: ['redis:9121']
```

### Grafana Dashboard

关键指标：
- Gateway连接数
- Worker房间数
- 消息延迟
- Redis内存使用
- 节点健康状态

## 运维操作

### 滚动更新

```bash
# K8s滚动更新
kubectl set image deployment/gateway gateway=your-registry/gateway:v2
kubectl set image deployment/worker worker=your-registry/worker:v2

# 查看更新状态
kubectl rollout status deployment/gateway
kubectl rollout status deployment/worker
```

### 扩容

```bash
# 手动扩容
kubectl scale deployment/gateway --replicas=5
kubectl scale deployment/worker --replicas=10

# 自动扩容
kubectl autoscale deployment/worker --min=5 --max=20 --cpu-percent=70
```

### 故障排查

```bash
# 查看节点状态
redis-cli SMEMBERS gw:workers:all
redis-cli HGETALL gw:worker:worker-1

# 查看日志
kubectl logs -f gateway-1
kubectl logs -f worker-1

# 清理死节点
redis-cli DEL gw:worker:worker-dead
redis-cli SREM gw:workers:all worker-dead
```

## 安全加固

- 使用TLS/SSL
- Redis密码认证
- 限制网络访问
- 定期更新依赖
- 监控异常行为

## 下一步

- [开发指南](./09_development.md)
- [性能优化](./10_performance.md)

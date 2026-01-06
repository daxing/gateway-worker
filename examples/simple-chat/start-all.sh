#!/bin/bash

# Simple Chat 一键启动脚本
# 使用 @roomkit v1.1.0

set -e

echo "🚀 Starting Simple Chat Example..."
echo ""

# 检查 Redis
if ! redis-cli -a "${REDIS_PASSWORD:-GatewayWorkerRedis123}" ping > /dev/null 2>&1; then
  echo "❌ Redis is not running or password is incorrect"
  echo "   Start Redis with: docker run -d --name redis -p 6379:6379 redis:7-alpine --requirepass GatewayWorkerRedis123"
  exit 1
fi

echo "✅ Redis is running"
echo ""

# 清理旧进程
pkill -f "tsx.*gateway" || true
pkill -f "tsx.*worker" || true
sleep 1

# 清理日志
rm -f /tmp/gateway.log /tmp/worker.log

echo "📡 Starting Gateway on port 27100..."
pnpm dev:gateway > /tmp/gateway.log 2>&1 &
GATEWAY_PID=$!
sleep 3

echo "📦 Starting Worker on port 27300..."
pnpm dev:worker > /tmp/worker.log 2>&1 &
WORKER_PID=$!
sleep 3

# 检查服务是否启动成功
if ! lsof -i:27100 > /dev/null 2>&1; then
  echo "❌ Gateway failed to start"
  cat /tmp/gateway.log
  exit 1
fi

if ! curl -s http://localhost:27300/admin/health > /dev/null 2>&1; then
  echo "⚠️  Worker health check failed (might be starting)"
fi

echo "✅ Gateway running (PID: $GATEWAY_PID)"
echo "✅ Worker running (PID: $WORKER_PID)"
echo ""
echo "📝 Logs:"
echo "   tail -f /tmp/gateway.log"
echo "   tail -f /tmp/worker.log"
echo ""
echo "🧪 Run test: pnpm test"
echo "🛑 Stop: pkill -f tsx"
echo ""
echo "🎉 All services are running!"

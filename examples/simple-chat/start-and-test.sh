#!/bin/bash

# Simple Chat - 启动服务并测试脚本

# 清理函数
cleanup() {
    echo ""
    echo "🧹 Cleaning up..."
    
    # 发送 SIGTERM 并等待优雅退出
    if [ ! -z "$GATEWAY_PID" ]; then
        kill -TERM $GATEWAY_PID 2>/dev/null
    fi
    if [ ! -z "$WORKER_PID" ]; then
        kill -TERM $WORKER_PID 2>/dev/null
    fi
    
    # 等待最多5秒让进程优雅退出
    for i in {1..10}; do
        if ! ps -p $GATEWAY_PID >/dev/null 2>&1 && ! ps -p $WORKER_PID >/dev/null 2>&1; then
            break
        fi
        sleep 0.5
    done
    
    # 如果还在运行，强制终止
    kill -9 $GATEWAY_PID $WORKER_PID 2>/dev/null
    
    wait $GATEWAY_PID $WORKER_PID 2>/dev/null
    
    # 清理可能残留的进程
    pkill -9 -f "node dist/gateway.js" 2>/dev/null
    pkill -9 -f "node dist/worker.js" 2>/dev/null
}

# 捕获退出信号
trap cleanup EXIT INT TERM

echo "🧹 Cleaning up old processes..."
# 清理旧的 worker 和 gateway 进程
pkill -9 -f "node dist/gateway.js" 2>/dev/null
pkill -9 -f "node dist/worker.js" 2>/dev/null
sleep 1

echo "🧹 Cleaning up Redis test data..."
# 清理测试房间的残留数据
redis-cli -a GatewayWorkerRedis123 keys "gw:room:test-room:*" 2>/dev/null | xargs -r redis-cli -a GatewayWorkerRedis123 del 2>/dev/null
redis-cli -a GatewayWorkerRedis123 keys "gw:room-creating:test-room" 2>/dev/null | xargs -r redis-cli -a GatewayWorkerRedis123 del 2>/dev/null

echo "🚀 Starting Gateway and Worker..."

# 启动 Gateway (后台)
pnpm dev:gateway > /tmp/gateway.log 2>&1 &
GATEWAY_PID=$!
echo "Gateway started with PID: $GATEWAY_PID"

# 启动 Worker (后台)
pnpm dev:worker > /tmp/worker.log 2>&1 &
WORKER_PID=$!
echo "Worker started with PID: $WORKER_PID"

# 等待服务启动
echo "⏳ Waiting for services to start..."
sleep 8

# 检查服务是否运行
if ! ps -p $GATEWAY_PID > /dev/null; then
    echo "❌ Gateway failed to start. Check /tmp/gateway.log"
    cat /tmp/gateway.log
    kill $WORKER_PID 2>/dev/null
    exit 1
fi

if ! ps -p $WORKER_PID > /dev/null; then
    echo "❌ Worker failed to start. Check /tmp/worker.log"
    cat /tmp/worker.log
    kill $GATEWAY_PID 2>/dev/null
    exit 1
fi

echo "✅ Services started successfully"
echo ""
echo "📋 Service Info:"
echo "  Gateway PID: $GATEWAY_PID"
echo "  Worker PID: $WORKER_PID"
echo "  Gateway log: /tmp/gateway.log"
echo "  Worker log: /tmp/worker.log"
echo ""

# 运行测试
echo "🧪 Running Chat Room test..."
pnpm test

TEST_EXIT_CODE=$?

if [ $TEST_EXIT_CODE -eq 0 ]; then
    echo ""
    echo "🎮 Running Game Room test (with @roomkit/state)..."
    pnpm test:game
    GAME_TEST_EXIT_CODE=$?
else
    echo "❌ Chat test failed, skipping game test"
    GAME_TEST_EXIT_CODE=1
fi

# cleanup 函数会在 EXIT 时自动调用

if [ $TEST_EXIT_CODE -eq 0 ] && [ $GAME_TEST_EXIT_CODE -eq 0 ]; then
    echo "✅ All tests passed!"
    exit 0
else
    echo "❌ Some tests failed"
    exit 1
fi

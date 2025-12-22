#!/bin/bash

# 多Gateway简单启动脚本
# 使用不同端口和进程隔离

set -e  # 出现错误时立即退出

echo "🚀 启动多Gateway集群..."

# 清理函数
cleanup() {
    echo "🧹 清理进程..."
    pkill -f "gateway.ts" 2>/dev/null || true
    pkill -f "worker.ts" 2>/dev/null || true
    rm -f .gateway*.pid .worker.pid 2>/dev/null || true
}

# 信号处理
trap cleanup EXIT INT TERM

# 检查端口是否已被占用
check_port() {
    local port=$1
    local service=$2
    if lsof -i:$port >/dev/null 2>&1; then
        echo "❌ 端口 $port 已被占用，无法启动 $service"
        echo "使用 'lsof -i:$port' 查看占用进程"
        return 1
    fi
}

echo "📋 检查端口可用性..."
check_port 18080 "Gateway-1 WebSocket"
check_port 18081 "Gateway-1 Admin" 
check_port 18082 "Worker Admin"
check_port 18083 "Gateway-2 WebSocket"
check_port 18084 "Gateway-2 Admin"

# 停止现有进程
pkill -f "gateway.ts" 2>/dev/null || true
pkill -f "worker.ts" 2>/dev/null || true
echo "已清理现有进程"

# 等待进程完全关闭
sleep 2

# 启动Redis（如果没有运行）
if ! pgrep redis-server > /dev/null; then
    echo "启动Redis..."
    redis-server --daemonize yes
    sleep 2
fi

# 启动第一个Gateway
echo "启动Gateway-1 (端口 18080/18081)..."
GATEWAY_PORT=18080 GATEWAY_ADMIN_PORT=18081 GATEWAY_ID=gateway-1 npx ts-node ../../packages/gateway/src/main.ts &
GATEWAY1_PID=$!
echo "Gateway-1 PID: $GATEWAY1_PID"

# 等待第一个Gateway启动并验证
echo "等待Gateway-1启动..."
for i in {1..30}; do
    if curl -s http://localhost:18081/admin/status >/dev/null 2>&1; then
        echo "✓ Gateway-1 启动成功"
        break
    fi
    if [ $i -eq 30 ]; then
        echo "❌ Gateway-1 启动超时"
        exit 1
    fi
    sleep 1
done

# 启动第二个Gateway
echo "启动Gateway-2 (端口 18083/18084)..."
GATEWAY_PORT=18083 GATEWAY_ADMIN_PORT=18084 GATEWAY_ID=gateway-2 npx ts-node ../../packages/gateway/src/main.ts &
GATEWAY2_PID=$!
echo "Gateway-2 PID: $GATEWAY2_PID"

# 等待第二个Gateway启动并验证
echo "等待Gateway-2启动..."
for i in {1..30}; do
    if curl -s http://localhost:18084/admin/status >/dev/null 2>&1; then
        echo "✓ Gateway-2 启动成功"
        break
    fi
    if [ $i -eq 30 ]; then
        echo "❌ Gateway-2 启动超时"
        exit 1
    fi
    sleep 1
done

# 启动Worker
echo "启动Worker (端口 18082)..."
WORKER_ADMIN_PORT=18082 WORKER_ID=worker-1 npx ts-node ../../packages/worker/src/main.ts &
WORKER_PID=$!
echo "Worker PID: $WORKER_PID"

# 等待Worker启动并验证
echo "等待Worker启动..."
for i in {1..30}; do
    if curl -s http://localhost:18082/admin/status >/dev/null 2>&1; then
        echo "✓ Worker 启动成功"
        break
    fi
    if [ $i -eq 30 ]; then
        echo "❌ Worker 启动超时"
        exit 1
    fi
    sleep 1
done

echo ""
echo "🎯 服务启动完成:"
echo "Gateway-1: ws://localhost:18080 (Admin: http://localhost:18081) PID: $GATEWAY1_PID"
echo "Gateway-2: ws://localhost:18083 (Admin: http://localhost:18084) PID: $GATEWAY2_PID"
echo "Worker:    Admin: http://localhost:18082 PID: $WORKER_PID"
echo ""

# 最终健康检查
echo "📋 服务健康检查:"

check_service() {
    local name=$1
    local url=$2
    local max_attempts=5
    
    for attempt in $(seq 1 $max_attempts); do
        if curl -s "$url" >/dev/null 2>&1; then
            local status=$(curl -s "$url" | jq -r '.status // "unknown"' 2>/dev/null || echo "running")
            echo "✓ $name 运行正常 (状态: $status)"
            return 0
        fi
        
        if [ $attempt -lt $max_attempts ]; then
            sleep 1
        fi
    done
    
    echo "✗ $name 未响应 (检查了 $max_attempts 次)"
    return 1
}

# 检查所有服务
services_ok=true
check_service "Gateway-1" "http://localhost:18081/admin/status" || services_ok=false
check_service "Gateway-2" "http://localhost:18084/admin/status" || services_ok=false  
check_service "Worker" "http://localhost:18082/admin/status" || services_ok=false

if [ "$services_ok" = true ]; then
    echo ""
    echo "🎉 所有服务启动成功!"
else
    echo ""
    echo "⚠️  部分服务启动失败，请检查日志"
fi

echo ""
echo "💡 使用以下命令:"
echo "查看状态: curl http://localhost:18081/admin/status"
echo "停止所有: pkill -f 'gateway.ts|worker.ts'"
echo "查看进程: ps aux | grep -E 'gateway.ts|worker.ts'"
echo "运行测试: npx ts-node multi-gateway-test.ts"
echo "查看日志: tail -f /tmp/gateway-*.log (如果启用日志记录)"

# 保存PID到文件
echo "$GATEWAY1_PID" > .gateway1.pid
echo "$GATEWAY2_PID" > .gateway2.pid  
echo "$WORKER_PID" > .worker.pid

echo ""
echo "PID已保存到 .gateway1.pid, .gateway2.pid, .worker.pid"
echo "使用 Ctrl+C 停止所有服务"
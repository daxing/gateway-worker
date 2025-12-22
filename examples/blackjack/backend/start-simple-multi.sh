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

# 定义端口配置
GATEWAY1_PORT=27100
GATEWAY1_ADMIN_PORT=27200
GATEWAY2_PORT=27101
GATEWAY2_ADMIN_PORT=27201
WORKER_ADMIN_PORT=28200

# 主动清理可能占用端口的进程
cleanup_ports() {
    local ports=("$@")
    for port in "${ports[@]}"; do
        local pids=$(lsof -ti:$port 2>/dev/null || true)
        if [ -n "$pids" ]; then
            echo "🧹 清理端口 $port 上的进程: $pids"
            kill -9 $pids 2>/dev/null || true
        fi
    done
}

echo "🧹 主动清理相关端口..."
cleanup_ports $GATEWAY1_PORT $GATEWAY1_ADMIN_PORT $GATEWAY2_PORT $GATEWAY2_ADMIN_PORT $WORKER_ADMIN_PORT

# 等待进程完全清理
sleep 2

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
check_port $GATEWAY1_PORT "Gateway-1 WebSocket"
check_port $GATEWAY1_ADMIN_PORT "Gateway-1 Admin" 
check_port $WORKER_ADMIN_PORT "Worker Admin"
check_port $GATEWAY2_PORT "Gateway-2 WebSocket"
check_port $GATEWAY2_ADMIN_PORT "Gateway-2 Admin"

echo "✓ 所有端口检查通过"

# 启动Redis（如果没有运行）
if ! pgrep redis-server > /dev/null; then
    echo "启动Redis..."
    redis-server --daemonize yes
    sleep 2
fi

# 启动第一个Gateway
echo "启动Gateway-1 (端口 $GATEWAY1_PORT/$GATEWAY1_ADMIN_PORT)..."
GW_GATEWAY_PORT=$GATEWAY1_PORT GW_GATEWAY_ADMIN_PORT=$GATEWAY1_ADMIN_PORT GW_GATEWAY_ID=gateway-1 npx ts-node ../../packages/gateway/src/main.ts &
GATEWAY1_PID=$!
echo "Gateway-1 PID: $GATEWAY1_PID"

# 等待第一个Gateway启动并验证
echo "等待Gateway-1启动..."
for i in {1..30}; do
    if curl -s http://localhost:$GATEWAY1_ADMIN_PORT/admin/status >/dev/null 2>&1; then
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
echo "启动Gateway-2 (端口 $GATEWAY2_PORT/$GATEWAY2_ADMIN_PORT)..."
GW_GATEWAY_PORT=$GATEWAY2_PORT GW_GATEWAY_ADMIN_PORT=$GATEWAY2_ADMIN_PORT GW_GATEWAY_ID=gateway-2 npx ts-node ../../packages/gateway/src/main.ts &
GATEWAY2_PID=$!
echo "Gateway-2 PID: $GATEWAY2_PID"

# 等待第二个Gateway启动并验证
echo "等待Gateway-2启动..."
for i in {1..30}; do
    if curl -s http://localhost:$GATEWAY2_ADMIN_PORT/admin/status >/dev/null 2>&1; then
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
echo "启动Worker (端口 $WORKER_ADMIN_PORT)..."
GW_WORKER_ADMIN_PORT=$WORKER_ADMIN_PORT npx ts-node ../../packages/worker/src/main.ts &
WORKER_PID=$!
echo "Worker PID: $WORKER_PID"

# 等待Worker启动并验证
echo "等待Worker启动..."
for i in {1..30}; do
    if curl -s http://localhost:$WORKER_ADMIN_PORT/admin/status >/dev/null 2>&1; then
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
echo "Gateway-1: ws://localhost:$GATEWAY1_PORT (Admin: http://localhost:$GATEWAY1_ADMIN_PORT) PID: $GATEWAY1_PID"
echo "Gateway-2: ws://localhost:$GATEWAY2_PORT (Admin: http://localhost:$GATEWAY2_ADMIN_PORT) PID: $GATEWAY2_PID"
echo "Worker:    Admin: http://localhost:$WORKER_ADMIN_PORT PID: $WORKER_PID"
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
check_service "Gateway-1" "http://localhost:$GATEWAY1_ADMIN_PORT/admin/status" || services_ok=false
check_service "Gateway-2" "http://localhost:$GATEWAY2_ADMIN_PORT/admin/status" || services_ok=false  
check_service "Worker" "http://localhost:$WORKER_ADMIN_PORT/admin/status" || services_ok=false

if [ "$services_ok" = true ]; then
    echo ""
    echo "🎉 所有服务启动成功!"
    echo ""
    echo "📊 服务信息:"
    echo "Gateway-1: WebSocket端口=$GATEWAY1_PORT, Admin端口=$GATEWAY1_ADMIN_PORT"
    echo "Gateway-2: WebSocket端口=$GATEWAY2_PORT, Admin端口=$GATEWAY2_ADMIN_PORT"
    echo "Worker:    Admin端口=$WORKER_ADMIN_PORT"
else
    echo ""
    echo "⚠️  部分服务启动失败，请检查日志"
fi

echo ""
echo "💡 使用以下命令:"
echo "查看Gateway-1状态: curl http://localhost:$GATEWAY1_ADMIN_PORT/admin/status"
echo "查看Gateway-2状态: curl http://localhost:$GATEWAY2_ADMIN_PORT/admin/status"
echo "查看Worker状态:    curl http://localhost:$WORKER_ADMIN_PORT/admin/status"
echo "停止所有: pkill -f 'gateway.ts|worker.ts'"
echo "查看进程: ps aux | grep -E 'gateway.ts|worker.ts'"
echo "运行测试: npx ts-node multi-gateway-test.ts"
echo ""
echo "💡 启动管理后台:"
echo "cd ../../../packages/admin-dashboard && pnpm dev"

# 保存PID到文件
echo "$GATEWAY1_PID" > .gateway1.pid
echo "$GATEWAY2_PID" > .gateway2.pid  
echo "$WORKER_PID" > .worker.pid

echo ""
echo "PID已保存到 .gateway1.pid, .gateway2.pid, .worker.pid"
echo "使用 Ctrl+C 停止所有服务"
#!/bin/bash

# 多Gateway启动脚本
# 演示如何用环境变量启动多个Gateway实例

echo "🚀 启动多Gateway集群..."

# 清理之前的进程
pkill -f "ts-node.*gateway" 2>/dev/null
pkill -f "ts-node.*worker" 2>/dev/null
sleep 2

cd "$(dirname "$0")"

# 启动Worker
echo "📦 启动 Worker..."
nohup bash -c 'npx ts-node src/worker.ts' > /tmp/worker.log 2>&1 &
WORKER_PID=$!
echo "   Worker PID: $WORKER_PID"

sleep 3

# 由于当前架构限制，我们先启动一个高性能Gateway
echo "🌐 启动 High-Performance Gateway..."
nohup bash -c 'GATEWAY_ID=blackjack-gateway-hp GATEWAY_NAME="High-Performance Gateway" WS_PORT=18080 ADMIN_PORT=18081 CONNECTION_RATE_LIMIT=500 MESSAGE_RATE_LIMIT=200 npx ts-node src/gateway.ts' > /tmp/gateway-hp.log 2>&1 &
GATEWAY_PID=$!
echo "   Gateway PID: $GATEWAY_PID"

sleep 5

echo "✅ 服务启动完成！"
echo ""
echo "📋 服务状态:"
echo "   Gateway: http://localhost:18081/admin/health"
echo "   Worker:  http://localhost:18082/admin/health"
echo ""
echo "🔗 WebSocket连接:"
echo "   ws://localhost:18080/ws"
echo ""
echo "📊 建议测试命令:"
echo "   CONNECTIONS=500 MESSAGES=30 INTERVAL=2 npx ts-node stress-test.ts"
echo ""

# 健康检查
echo "🏥 健康检查..."
sleep 2

if curl -s http://localhost:18081/admin/health | jq -c '{gateway:.gatewayId, connections:.connections.total}' 2>/dev/null; then
    echo "✅ Gateway 健康"
else
    echo "❌ Gateway 未就绪"
fi

if curl -s http://localhost:18082/admin/health | jq -c '{worker:.workerId, rooms:.rooms.count}' 2>/dev/null; then
    echo "✅ Worker 健康"  
else
    echo "❌ Worker 未就绪"
fi

echo ""
echo "📝 要查看日志:"
echo "   tail -f /tmp/gateway-hp.log"
echo "   tail -f /tmp/worker.log"
echo ""
echo "🛑 要停止服务:"
echo "   pkill -f 'ts-node.*gateway'"
echo "   pkill -f 'ts-node.*worker'"